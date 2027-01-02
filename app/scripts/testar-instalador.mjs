// Instala o Bedrock como uma pessoa instalaria e abre o app de verdade, para pegar o que o typecheck e o build não veem.
// Uso: node app/scripts/testar-instalador.mjs [--de <ref>] [--pacote] [--so-pacote]
//   --de      a versão que a pessoa já tem (padrão: origin/main): instala ela, passa para o HEAD e instala de novo, como no "Atualizar" do README;
//   --pacote  no Windows e no Mac, gera também o instalador do app e abre o app que sai dele (no Windows, só instala no GitHub Actions; na sua máquina, não mexe no app instalado).
//   --so-pacote  só o pacote, numa instalação limpa: sem a versão anterior e sem o npm run dev, que a CI confere em outra máquina.
// Só testa o que está no commit. Tudo acontece num clone e numa pasta de usuário descartáveis: nem o repositório nem ~/Bedrock mudam.
// No Linux sem tela, rode com xvfb-run -a. SEM_SANDBOX=1 abre o Electron sem sandbox (root ou a CI do Ubuntu).
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const WIN = process.platform === 'win32', MAC = process.platform === 'darwin';
const args = process.argv.slice(2);
const de = args.includes('--de') ? args[args.indexOf('--de') + 1] : 'origin/main';
const soPacote = args.includes('--so-pacote');
if (soPacote && !WIN && !MAC) throw new Error('--so-pacote só existe no Windows e no Mac');
const pacote = (WIN || MAC) && (soPacote || args.includes('--pacote'));

const repo = resolve(import.meta.dirname, '../..');
const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8' }).trim();
const antes = git(repo, 'rev-parse', de + '^{commit}');
const agora = git(repo, 'rev-parse', 'HEAD');

// O native troca o nome curto do Windows (RUNNER~1) pelo inteiro: com o curto, o Vite não acha o index.html dentro da raiz.
// O espaço no nome é de propósito: numa conta como Ana Silva, tudo passa por um caminho assim.
const raiz = mkdtempSync(join(realpathSync.native(tmpdir()), 'bedrock instalador-'));
const clone = join(raiz, 'bedrock');
const app = join(clone, 'app');
const casa = join(raiz, 'casa');
const base = join(casa, 'Bedrock');
// O cache do npm continua o da máquina: o que se testa é a instalação, não o download dos pacotes.
const cacheNpm = execFileSync('npm config get cache', { shell: true, encoding: 'utf8' }).trim();
const env = {
  ...process.env, HOME: casa, USERPROFILE: casa, APPDATA: join(casa, 'AppData', 'Roaming'), LOCALAPPDATA: join(casa, 'AppData', 'Local'),
  XDG_CONFIG_HOME: join(casa, '.config'), XDG_CACHE_HOME: join(casa, '.cache'), CODEX_HOME: join(casa, '.codex'), npm_config_cache: cacheNpm,
  // Num PR o electron-builder pula a assinatura, para não expor um certificado. Aqui ela é a local, sem segredo, e sem ela o Mac não abre o app.
  ...(MAC ? { CSC_FOR_PULL_REQUEST: 'true' } : {})
};
// Só para o app: no instalador, mudariam o teste do MCP que ele roda no fim.
const envApp = { ...env, BEDROCK_PASTA: base, BEDROCK_CONFIG: join(casa, 'config'), BEDROCK_OCULTA: '1', BEDROCK_SEM_DAEMON: '1' };

const passo = m => console.log('\n### ' + m);
const exigir = (certo, m) => { if (!certo) throw new Error('não passou: ' + m); console.log('ok: ' + m); };
const versao = pacoteJson => JSON.parse(readFileSync(pacoteJson, 'utf8')).version;

function instalar(...opcoes) {
  const r = spawnSync(process.execPath, ['scripts/instalar.mjs', '--pasta', base, '--clientes', 'claude-code,codex', '--modo', 'fts', ...opcoes], { cwd: clone, env, stdio: 'inherit' });
  exigir(r.status === 0, `instalar.mjs ${opcoes.join(' ')} terminou sem erro`);
}

const portaLivre = () => new Promise((ok, erro) => {
  const s = createServer().once('error', erro).listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); });
});

function encerrar(p) {
  if (WIN) spawnSync('taskkill', ['/pid', String(p.pid), '/t', '/f']);
  else try { process.kill(-p.pid, 'SIGKILL'); } catch { /* já saiu */ }
}

// Liga o comando e espera a interface aparecer na janela (.app, a mesma espera do ver.mjs).
async function abrir(nome, ligar) {
  passo('Abrindo ' + nome);
  const { chromium } = createRequire(join(app, 'package.json'))('@playwright/test');
  const porta = await portaLivre();
  const p = ligar(porta, '--user-data-dir=' + join(raiz, 'perfil-' + porta));
  let log = '';
  let saiu = null;
  p.stdout.on('data', d => { log += d; });
  p.stderr.on('data', d => { log += d; });
  p.on('error', e => { saiu = String(e); });
  p.on('exit', c => { saiu ??= 'código ' + c; });
  try {
    const limite = Date.now() + 180_000;
    let navegador = null;
    while (!navegador) {
      if (saiu !== null) throw new Error('fechou antes de abrir a janela: ' + saiu);
      if (Date.now() > limite) throw new Error('não abriu em 3 minutos');
      navegador = await chromium.connectOverCDP('http://127.0.0.1:' + porta, { timeout: 5000 }).catch(() => null);
      if (!navegador) await new Promise(r => setTimeout(r, 500));
    }
    const contexto = navegador.contexts()[0];
    const pagina = contexto.pages()[0] ?? await contexto.waitForEvent('page', { timeout: 60_000 });
    await pagina.waitForSelector('.app', { timeout: 60_000 });
    console.log('ok: a janela abriu com a interface');
    await navegador.close();
  } catch (e) {
    throw new Error(`${nome}: ${e.message}\n--- o que ele disse ---\n${log.slice(-6000)}`, { cause: e });
  } finally {
    encerrar(p);
  }
}

console.log(`${process.platform} ${process.arch}, Node ${process.versions.node}, npm ${execFileSync('npm -v', { shell: true, encoding: 'utf8' }).trim()}`);
console.log(`De ${antes.slice(0, 7)} (${de}) para ${agora.slice(0, 7)}, em ${raiz}`);
function comecarDoZero(versaoGit) {
  for (const d of [clone, casa]) rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  mkdirSync(env.APPDATA, { recursive: true });
  mkdirSync(env.LOCALAPPDATA, { recursive: true });
  git(repo, 'clone', '--quiet', '--shared', '--no-checkout', repo, clone);
  git(clone, 'checkout', '--quiet', '--detach', versaoGit);
}

let atualiza = !soPacote;
if (soPacote) comecarDoZero(agora);
else try {
  passo('Instalando a versão que a pessoa já tem');
  comecarDoZero(antes);
  instalar('--com-app', '--sem-teste');
} catch (e) {
  // Se a anterior não instala, ninguém a tem para atualizar, e esta pode ser o conserto dela: vale só a instalação limpa da nova.
  atualiza = false;
  console.log(`${process.env.GITHUB_ACTIONS === 'true' ? '::warning::' : 'AVISO: '}a versão anterior (${antes.slice(0, 7)}) não instala (${e.message}); a atualização não foi testada, só a instalação limpa`);
  comecarDoZero(agora);
}
const nota = join(base, 'Entrada', 'nota-da-pessoa.md');
let registro = null;
if (atualiza) {
  writeFileSync(nota, 'Uma nota que já estava aqui.\n');
  registro = readFileSync(join(base, '.bedrock', 'entidades.json'), 'utf8');
  // Sem --force, como o git pull: se a instalação mexeu num arquivo do repositório, a atualização da pessoa também para aqui.
  exigir(git(clone, 'status', '--porcelain') === '', 'a instalação não mexeu nos arquivos do repositório');
  git(clone, 'checkout', '--quiet', '--detach', agora);
}

passo(atualiza ? 'Atualizando para a versão nova' : 'Instalando a versão nova do zero');
instalar(pacote ? '--pacote' : '--com-app');
if (atualiza) exigir(readFileSync(nota, 'utf8') === 'Uma nota que já estava aqui.\n' && readFileSync(join(base, '.bedrock', 'entidades.json'), 'utf8') === registro, 'a base da pessoa ficou como estava');
exigir(JSON.parse(readFileSync(join(casa, '.claude.json'), 'utf8')).mcpServers.bedrock && readFileSync(join(casa, '.codex', 'config.toml'), 'utf8').includes('[mcp_servers.bedrock]'), 'o MCP está registrado no Claude Code e no Codex');
if (!pacote) {
  const electron = join(app, 'node_modules', 'electron');
  exigir(existsSync(join(electron, 'path.txt')), 'o instalador trouxe o executável do Electron');
  exigir(readFileSync(join(electron, 'dist', 'version'), 'utf8').trim().replace(/^v/, '') === versao(join(electron, 'package.json')), 'o executável é da versão do pacote (' + versao(join(electron, 'package.json')) + ')');
}

const semSandbox = process.env.SEM_SANDBOX === '1' ? ['--noSandbox'] : [];
if (!soPacote) await abrir('o app com npm run dev', (porta, perfil) => {
  const a = ['run', 'dev', '--', '--remoteDebuggingPort', String(porta), ...semSandbox, '--', perfil];
  return WIN ? spawn(['npm', ...a.map(x => (/\s/.test(x) ? `"${x}"` : x))].join(' '), { shell: true, cwd: app, env: envApp }) : spawn('npm', a, { cwd: app, env: envApp, detached: true });
});

if (pacote && MAC) {
  const dist = join(app, 'dist'), v = versao(join(app, 'package.json')), dmg = join(dist, `Bedrock-${v}.dmg`);
  exigir(existsSync(dmg), `o pacote gerou ${dmg}`);
  exigir(existsSync(join(dist, `Bedrock-${v}.zip`)) && readFileSync(join(dist, 'latest-mac.yml'), 'utf8').includes(`Bedrock-${v}.zip`), 'o zip e o latest-mac.yml da atualização estão lá');
  // O que a pessoa faz: abre o dmg e arrasta o app. Aqui vai para uma pasta descartável, não para Aplicativos.
  const volume = join(raiz, 'volume'), instalado = join(raiz, 'instalado', 'Bedrock.app');
  execFileSync('hdiutil', ['attach', dmg, '-nobrowse', '-readonly', '-mountpoint', volume]);
  try { execFileSync('ditto', [join(volume, 'Bedrock.app'), instalado]); } finally { execFileSync('hdiutil', ['detach', volume, '-force']); }
  const exe = join(instalado, 'Contents', 'MacOS', 'Bedrock');
  const processadores = execFileSync('lipo', ['-archs', exe], { encoding: 'utf8' }).trim();
  exigir(processadores.includes('arm64') && processadores.includes('x86_64'), `o app serve para Apple Silicon e Intel (${processadores})`);
  exigir(spawnSync('codesign', ['--verify', '--deep', '--strict', instalado], { stdio: 'inherit' }).status === 0, 'a assinatura do app está inteira');
  await abrir('o app do dmg', (porta, perfil) => spawn(exe, ['--remote-debugging-port=' + porta, perfil], { cwd: raiz, env: envApp, detached: true }));
}

if (pacote && WIN) {
  const v = versao(join(app, 'package.json'));
  const instalador = join(app, 'dist', `Bedrock-Setup-${v}.exe`);
  exigir(existsSync(instalador), `o pacote gerou ${instalador}`);
  let exe = join(app, 'dist', 'win-unpacked', 'Bedrock.exe');
  // Só na máquina descartável do GitHub: CI=1 também aparece em terminais comuns, e aqui o app instalado de verdade seria trocado.
  if (process.env.GITHUB_ACTIONS === 'true') {
    const destino = join(raiz, 'instalado');
    // O /D do NSIS é sempre o último e sem aspas.
    exigir(spawnSync(instalador, ['/S', '/D=' + destino], { env, windowsVerbatimArguments: true }).status === 0, 'o instalador do Windows rodou');
    exe = join(destino, 'Bedrock.exe');
  }
  exigir(existsSync(exe), `o app está em ${exe}`);
  await abrir('o app do instalador', (porta, perfil) => spawn(exe, ['--remote-debugging-port=' + porta, perfil], { cwd: raiz, env: envApp }));
}

// Se algo falhar, a pasta fica para olhar. No Windows, um arquivo ainda preso não reprova o teste.
try { rmSync(raiz, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); } catch { console.log('Sobrou ' + raiz); }
console.log('\nInstalação, atualização e abertura do app: tudo certo.');
