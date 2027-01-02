#!/usr/bin/env node
// Instalador plug-and-play do Bedrock (MCP + base inicial + app desktop opcional).
// Pensado para rodar com 1 comando por humanos ou agentes (Claude Code, Antigravity, Codex).
//
// Uso:
//   node scripts/instalar.mjs
//   node scripts/instalar.mjs --com-app
//   node scripts/instalar.mjs --pasta "~/Bedrock" --clientes todos --modo hibrido
//   node scripts/instalar.mjs --pacote
//   node scripts/instalar.mjs --hooks
//
// Flags:
//   --pasta <dir>       Pasta da base Bedrock (padrão: ~/Bedrock; nunca sobrescreve base existente)
//   --modo <modo>       Modo do MCP: hibrido (padrão) ou fts
//   --clientes <lista>  todos (padrão: os detectados; num terminal, pergunta quais), claude-code, claude-desktop, antigravity, codex, nenhum
//   --com-app           Instala dependências e compila o app desktop (app/)
//   --pacote            Instala, compila e gera o instalador do app desktop em app/dist/
//   --hooks             Registra os hooks do Bedrock no Claude Code (~/.claude/settings.json)
//   --sem-teste         Pula o teste E2E universal no final
//   --ajuda             Exibe esta ajuda

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, platform } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const __dir = dirname(fileURLToPath(import.meta.url));
const raizRepo = resolve(__dir, '..');
const dirMcp = join(raizRepo, 'mcp');
const dirApp = join(raizRepo, 'app');

const args = process.argv.slice(2);
if (args.includes('--ajuda') || args.includes('-h') || args.includes('--help')) {
  console.log(`Bedrock - Instalador universal

Uso:
  node scripts/instalar.mjs [opções]

Opções:
  --pasta <dir>       Pasta da sua base Bedrock (padrão: ~/Bedrock)
  --modo <modo>       Modo do MCP: hibrido (padrão) ou fts
  --clientes <lista>  todos (padrão: os detectados; num terminal, pergunta quais),
                      claude-code, claude-desktop, antigravity, codex, nenhum.
                      Cada cliente registrado dá ao agente dele acesso à base inteira.
  --com-app           Instala e compila também o app desktop Electron (app/)
  --pacote            Gera também o instalador do app desktop em app/dist/
  --hooks             Registra os hooks do Bedrock: estado do projeto no início da sessão e
                      ponteiro da transcrição no fim, no Claude Code (~/.claude/settings.json)
                      e, se instalado, no Codex (~/.codex/hooks.json)
  --sem-teste         Pula o teste E2E universal ao final`);
  process.exit(0);
}

const valorArg = (flag, def = null) => {
  const i = args.indexOf(flag);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : def;
};

const expandirHome = p => (p.startsWith('~/') || p.startsWith('~\\') ? join(homedir(), p.slice(2)) : p);
const pastaBedrock = resolve(expandirHome(valorArg('--pasta', join(homedir(), 'Bedrock'))));
const modoMcp = valorArg('--modo', 'hibrido');
const clientesRaw = valorArg('--clientes', 'todos');
const comApp = args.includes('--com-app') || args.includes('--pacote');
// O pacote é o instalador do Windows ou o .dmg do Mac; no Linux o app é compilado e abre com "npm run dev" em app/.
const scriptPacote = { win32: 'pacote', darwin: 'pacote:mac' }[platform()];
const gerarPacote = args.includes('--pacote') && !!scriptPacote;
if (args.includes('--pacote') && !gerarPacote) console.log('\n[aviso] --pacote gera o instalador do Windows e do Mac; neste sistema o app é só compilado (abra com "cd app && npm run dev").');
const semTeste = args.includes('--sem-teste');
const comHooks = args.includes('--hooks');

const passo = msg => console.log(`\n==> ${msg}`);
const erroFatal = msg => { console.error(`\n[erro] ${msg}`); process.exit(1); };

// 1. Verifica Node >= 24 (exigido pelo node:sqlite nativo)
const majorNode = Number(process.versions.node.split('.')[0]);
if (Number.isNaN(majorNode) || majorNode < 24) {
  erroFatal(`Node.js 24+ é obrigatório (detectado: v${process.versions.node}). Atualize o Node.js antes de instalar o Bedrock.`);
}

const npmCmd = platform() === 'win32' ? 'npm.cmd' : 'npm';
const npxCmd = platform() === 'win32' ? 'npx.cmd' : 'npx';

function executar(cmd, cmdArgs, cwd) {
  const precisaShell = platform() === 'win32' && /\.(cmd|bat)$/i.test(cmd);
  const r = precisaShell
    ? spawnSync('cmd.exe', ['/d', '/s', '/c', [cmd, ...cmdArgs].join(' ')], { cwd, stdio: 'inherit' })
    : spawnSync(cmd, cmdArgs, { cwd, stdio: 'inherit' });
  if (r.status !== 0) console.error(`\n[erro] Comando falhou (código ${r.status}): ${cmd} ${cmdArgs.join(' ')} em ${cwd}`);
  return r.status === 0;
}
const rodar = (...comando) => { if (!executar(...comando)) process.exit(1); };

// 2. Instala dependências do MCP e compila os widgets MCP App
passo('Instalando dependências do Bedrock MCP (mcp/)');
rodar(npmCmd, ['install'], dirMcp);

passo('Compilando widgets MCP App (ui/dist/*.html)');
rodar(npmCmd, ['run', 'build:ui'], dirMcp);

// 3. Inicializa pasta ~/Bedrock se ainda não tiver .bedrock/entidades.json (nunca sobrescreve base existente)
const arqReg = join(pastaBedrock, '.bedrock', 'entidades.json');
if (!existsSync(arqReg)) {
  passo(`Inicializando nova base Bedrock em ${pastaBedrock}`);
  const agora = new Date().toISOString();
  mkdirSync(join(pastaBedrock, '.bedrock', 'estado'), { recursive: true });
  mkdirSync(join(pastaBedrock, '.bedrock', 'linha'), { recursive: true });
  mkdirSync(join(pastaBedrock, 'Entrada'), { recursive: true });

  // Só a Entrada: sem frentes, a primeira abertura do app mostra os três caminhos (criar frente, trazer vault, abrir o exemplo).
  const regInicial = {
    versao: 1,
    raizFrentes: [],
    raizProjetos: [],
    entidades: {
      entrada: {
        id: 'entrada',
        tipo: 'frente',
        titulo: 'Entrada',
        frase: 'O que chegou sem lugar. O agente propõe onde cada coisa mora, e você confirma.',
        icone: 'entrada',
        cor: 'azul',
        filhos: [],
        itens: [],
        criadaEm: agora,
        mudouEm: agora,
        caminho: 'Entrada',
      },
    },
  };
  writeFileSync(arqReg, JSON.stringify(regInicial, null, 2), 'utf8');
} else {
  passo(`Base Bedrock existente preservada em ${pastaBedrock}`);
}

// 4. Registra o servidor MCP `bedrock` nos clientes detectados/solicitados (sem sobrescrever outros MCPs)
const servidorMjs = join(dirMcp, 'servidor.mjs');
const entradaMcpStdio = {
  command: 'node',
  args: [servidorMjs],
  env: {
    BEDROCK_PASTA: pastaBedrock,
    BEDROCK_MODO: modoMcp,
  },
};

function caminhoClaudeDesktop() {
  if (platform() === 'win32') return join(process.env.APPDATA || join(homedir(), 'AppData', 'Roaming'), 'Claude', 'claude_desktop_config.json');
  if (platform() === 'darwin') return join(homedir(), 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json');
  return join(homedir(), '.config', 'Claude', 'claude_desktop_config.json');
}

function mesclarConfigMcp(caminhoJson, incluirType = false) {
  mkdirSync(dirname(caminhoJson), { recursive: true });
  let atual = {};
  if (existsSync(caminhoJson)) {
    const bruto = readFileSync(caminhoJson, 'utf8').trim();
    if (bruto) {
      try { atual = JSON.parse(bruto); } catch {
        erroFatal(`Arquivo JSON inválido em ${caminhoJson}. Corrija-o antes de registrar o Bedrock MCP.`);
      }
    }
  }
  if (!atual.mcpServers || typeof atual.mcpServers !== 'object') atual.mcpServers = {};
  atual.mcpServers.bedrock = incluirType ? { type: 'stdio', ...entradaMcpStdio } : entradaMcpStdio;
  writeFileSync(caminhoJson, JSON.stringify(atual, null, 2) + '\n', 'utf8');
}

// Codex lê TOML: troca só a tabela [mcp_servers.bedrock] (e subtabelas), preservando o resto. Strings JSON valem como strings básicas TOML.
function mesclarConfigCodex(caminhoToml) {
  mkdirSync(dirname(caminhoToml), { recursive: true });
  const atual = existsSync(caminhoToml) ? readFileSync(caminhoToml, 'utf8') : '';
  const linhas = atual.split(/\r?\n/);
  const fora = [];
  let nossa = false;
  for (const l of linhas) {
    const cab = /^\s*\[+\s*([^\]]+?)\s*\]+/.exec(l);
    if (cab) nossa = /^mcp_servers\.(bedrock|"bedrock")(\.|$)/.test(cab[1]);
    if (!nossa) fora.push(l);
  }
  const env = Object.entries(entradaMcpStdio.env).map(([k, v]) => `${k} = ${JSON.stringify(v)}`).join(', ');
  const bloco = [
    '[mcp_servers.bedrock]',
    `command = ${JSON.stringify(entradaMcpStdio.command)}`,
    `args = [${entradaMcpStdio.args.map(a => JSON.stringify(a)).join(', ')}]`,
    `env = { ${env} }`,
    // A primeira partida sobe o daemon e o índice; a importação de um vault grande passa de 1 minuto.
    'startup_timeout_sec = 60',
    'tool_timeout_sec = 600',
  ].join('\n');
  const resto = fora.join('\n').replace(/\s+$/, '');
  writeFileSync(caminhoToml, (resto ? resto + '\n\n' : '') + bloco + '\n', 'utf8');
}

const CLIENTES = [
  { id: 'claude-code', nome: 'Claude Code', arq: join(homedir(), '.claude.json'), sinais: [join(homedir(), '.claude.json'), join(homedir(), '.claude')], gravar: p => mesclarConfigMcp(p, true) },
  { id: 'antigravity', nome: 'Antigravity', arq: join(homedir(), '.gemini', 'config', 'mcp_config.json'), sinais: [join(homedir(), '.gemini')], gravar: p => mesclarConfigMcp(p, false) },
  { id: 'claude-desktop', nome: 'Claude Desktop', arq: caminhoClaudeDesktop(), sinais: [dirname(caminhoClaudeDesktop())], gravar: p => mesclarConfigMcp(p, false) },
  { id: 'codex', nome: 'Codex', arq: join(homedir(), '.codex', 'config.toml'), sinais: [join(homedir(), '.codex')], gravar: mesclarConfigCodex },
];

// Cada cliente registrado dá ao agente dele a base inteira: quem separa trabalho e pessoal por cliente escolhe aqui.
// Com uma pessoa no terminal e sem --clientes, o instalador pergunta; um agente rodando o instalador passa --clientes.
let escolhidos;
if (clientesRaw === 'nenhum') {
  escolhidos = [];
} else if (clientesRaw !== 'todos') {
  const ids = clientesRaw.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  escolhidos = CLIENTES.filter(c => ids.includes(c.id));
} else {
  escolhidos = CLIENTES.filter(c => c.sinais.some(s => existsSync(s)));
  if (!args.includes('--clientes') && process.stdin.isTTY && escolhidos.length > 1) {
    const detectados = escolhidos;
    console.log(`\nCada cliente em que o Bedrock for registrado dá ao agente dele acesso à base inteira em ${pastaBedrock}.`);
    detectados.forEach((c, i) => console.log(`  ${i + 1}. ${c.nome}`));
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const resp = (await rl.question('Registrar em quais? Enter para todos, números separados por vírgula, 0 para nenhum: ')).trim();
    rl.close();
    if (resp === '0') escolhidos = [];
    else if (resp) escolhidos = [...new Set(resp.split(/[\s,]+/).map(n => detectados[Number(n) - 1]).filter(Boolean))];
  }
}

const configurados = [];
if (escolhidos.length) {
  passo('Registrando servidor MCP `bedrock` nos clientes');
  for (const c of escolhidos) {
    c.gravar(c.arq);
    configurados.push(`${c.nome} -> ${c.arq}`);
  }
  for (const ln of configurados) console.log(`  ok: ${ln}`);
  console.log(`  Cada um desses clientes lê e escreve na base. Para tirar de um deles, apague a entrada "bedrock" do arquivo dele.`);
} else if (clientesRaw === 'todos') {
  console.log('\n  nenhum cliente registrado; use --clientes claude-code,antigravity,claude-desktop,codex para escolher.');
}

// 5. App Desktop opcional
let faltaElectron = false;
if (comApp) {
  passo('Instalando dependências do app desktop (app/)');
  rodar(npmCmd, ['install'], dirApp);
  if (gerarPacote) {
    passo('Gerando instalador do app desktop (app/dist/)');
    rodar(npmCmd, ['run', scriptPacote], dirApp);
  } else {
    // Desde a versão 42 o pacote electron não tem postinstall: o npm install não traz o executável, e o "npm run dev" falharia com "Electron uninstall".
    passo('Baixando o Electron (só na primeira vez ou quando a versão muda)');
    // Os hooks e o MCP não dependem dele: sem o download, a instalação vai até o fim e só lá diz o que faltou.
    faltaElectron = !executar(npxCmd, ['install-electron'], dirApp);
    passo('Compilando app desktop (electron-vite build)');
    rodar(npxCmd, ['electron-vite', 'build'], dirApp);
  }
  // O hook SessionStart lê o estado por este bundle; sem ele, cai na leitura direta do JSON.
  rodar(npmCmd, ['run', 'build:estado'], dirApp);
}

// 5b. Hooks do Bedrock no Claude Code e no Codex: os dois leem o mesmo formato ({hooks: {Evento: [grupos]}}), o mesmo
// evento no stdin e o mesmo additionalContext na saída. Troca só as entradas do próprio hook, sem tocar nos outros.
const hookMjs = join(dirMcp, 'hooks', 'bedrock.mjs');
const arqSettings = join(homedir(), '.claude', 'settings.json');
const dirCodex = process.env.CODEX_HOME || join(homedir(), '.codex');
const arqHooksCodex = join(dirCodex, 'hooks.json');
function registrarHooks(arq, nome, { fimMax }) {
  passo(`Registrando hooks do Bedrock no ${nome} (${arq})`);
  let cfg = {};
  if (existsSync(arq)) {
    try { cfg = JSON.parse(readFileSync(arq, 'utf8').trim() || '{}'); } catch {
      erroFatal(`Arquivo JSON inválido em ${arq}. Corrija-o antes de registrar os hooks.`);
    }
  }
  const barra = p => p.replaceAll('\\', '/');
  const comando = `node "${barra(hookMjs)}"${pastaBedrock === resolve(join(homedir(), 'Bedrock')) ? '' : ` --pasta "${barra(pastaBedrock)}"`}`;
  cfg.hooks ??= {};
  // resume fica de fora: a conversa retomada já tem o estado de quando abriu.
  for (const [evento, matcher, timeout] of [['SessionStart', 'startup|clear|compact', 5], ['SessionEnd', null, fimMax]]) {
    const grupos = (cfg.hooks[evento] ?? [])
      .map(g => ({ ...g, hooks: (g.hooks ?? []).filter(h => !String(h.command ?? '').includes('hooks/bedrock.mjs')) }))
      .filter(g => g.hooks.length);
    grupos.push({ ...(matcher ? { matcher } : {}), hooks: [{ type: 'command', command: comando, timeout, ...(evento === 'SessionStart' ? { statusMessage: 'Lendo o estado do Bedrock...' } : {}) }] });
    cfg.hooks[evento] = grupos;
  }
  mkdirSync(dirname(arq), { recursive: true });
  writeFileSync(arq, JSON.stringify(cfg, null, 2) + '\n', 'utf8');
  console.log(`  ok: SessionStart e SessionEnd -> ${comando}`);
}
const codexInstalado = existsSync(dirCodex);
if (comHooks) {
  registrarHooks(arqSettings, 'Claude Code', { fimMax: 5 });
  // O Codex limita o SessionEnd a 3 s e só roda hook revisado: o hash muda a cada alteração e pede revisão de novo.
  if (codexInstalado) registrarHooks(arqHooksCodex, 'Codex', { fimMax: 3 });
}

// 6. Teste E2E universal do MCP
if (!semTeste) {
  passo('Validando servidor MCP ponta a ponta (mcp/test.mjs)');
  rodar(process.execPath, [join(dirMcp, 'test.mjs')], dirMcp);
}

if (faltaElectron) {
  erroFatal(`O resto foi instalado, mas o download do Electron falhou e o app não abre sem ele.
  Ele vem dos Releases do Electron no GitHub. Se a sua rede bloquear, aponte ELECTRON_MIRROR para um espelho e rode "cd app && npx install-electron".`);
}

console.log(`
========================================
Bedrock instalado com sucesso!
========================================
- Pasta da base: ${pastaBedrock}
- Servidor MCP:  ${servidorMjs} (modo: ${modoMcp})
- Clientes:      ${configurados.length ? configurados.join(' | ') : 'nenhum registrado automaticamente'}
- Hooks:         ${comHooks ? `registrados em ${arqSettings}${codexInstalado ? ` e ${arqHooksCodex} (no Codex, aprove em /hooks ou Settings > Hooks)` : ''}` : 'não registrados (rode "node scripts/instalar.mjs --hooks" para o Claude Code receber o estado do projeto ao abrir a sessão)'}
${comApp ? `- App desktop:   pronto em ${dirApp} (rode "cd app && npm run dev"${gerarPacote ? ' ou abra o instalador em app/dist/' : ''})` : '- App desktop:   opcional (rode "node scripts/instalar.mjs --com-app" quando quiser)'}

Próximos passos:
1. Reinicie ou clique em Refresh nos MCP Servers do seu cliente (Claude Code, Claude Desktop, Codex ou Antigravity).
2. Teste chamando a ferramenta "orientar" do servidor MCP "bedrock".
   Para trazer um vault do Obsidian, peça ao agente: "migre meu Obsidian em <caminho do vault> para o Bedrock".
3. Para que seu agente use o Bedrock como memória principal automaticamente, adicione o bloco recomendado de INSTALL.md ao seu CLAUDE.md ou regra global.
`);
