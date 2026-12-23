// O lado do PC: junta a pasta do Bedrock com a da nuvem, em três vias (juntar.mjs). O app importa `sincronizar`; a linha de comando faz o mesmo sem ele.
// Uso: node nuvem/cliente.mjs ligar --endereco https://bedrock.exemplo.com --token-arquivo F [--pasta P]
//      node nuvem/cliente.mjs desligar [--pasta P]
//      node nuvem/cliente.mjs [rodar] [--ensaio] [--vigiar] [--confirmar-apagar] [--pasta P]
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, unlinkSync, watch, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { dirConfig } from '../mcp/dono.mjs';
import { escreverAtomico } from '../mcp/escrita-atomica.mjs';
import { ENTIDADES, MAX_ARQUIVO, caminhoValido, criarLeitor, gravarLote, lerArquivo, Mudou, sha, tamanho } from './arquivos.mjs';
import { arquivoDoConflito, idDaNota, juntar } from './juntar.mjs';

const LOTE = 12_000_000, TENTATIVAS = 4;
const lerJson = (arq, vazio) => { try { return JSON.parse(readFileSync(arq, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return vazio; throw e; } };

// Fora da pasta do Bedrock, para não sincronizar a si mesmo: a base da última junção, o endereço, o token e a situação que o app mostra.
export const dirDaNuvem = pasta => join(dirConfig(), 'nuvem', sha(resolve(pasta).toLowerCase()).slice(0, 12));

export class Parou extends Error { constructor(codigo, mensagem) { super(mensagem); this.codigo = codigo; } }

const leitores = new Map();
const leitorDe = pasta => { if (!leitores.has(pasta)) leitores.set(pasta, criarLeitor(pasta)); return leitores.get(pasta); };

// Uma rodada por vez para a mesma ligação, seja o app, seja a linha de comando. A trava de um processo que morreu não vale.
function travar(dir) {
  const arq = join(dir, 'rodando');
  for (let vez = 0; vez < 2; vez++) {
    try { writeFileSync(arq, String(process.pid), { flag: 'wx' }); return () => rmSync(arq, { force: true }); } catch (e) { if (e.code !== 'EEXIST') throw e; }
    let vivo = false;
    try { process.kill(Number(readFileSync(arq, 'utf8')), 0); vivo = Date.now() - statSync(arq).mtimeMs < 15 * 60_000; } catch { /* o dono da trava já saiu */ }
    if (vivo) break;
    rmSync(arq, { force: true });
  }
  throw new Parou('ocupado', 'Outra sincronia desta pasta já está rodando.');
}

const jsonQuebrado = (c, b) => { if (!c.endsWith('.json')) return false; try { JSON.parse(b.toString('utf8')); return false; } catch { return true; } };

// Uma rodada. Devolve { subiu, desceu, apagou: { aqui, la }, conflitos, fora, igual }; `fora` são os que não sincronizam, por nome,
// tamanho ou por estarem quebrados. Nada é escrito num `ensaio`.
export async function sincronizar({ pasta, endereco, token, dir = dirDaNuvem(pasta), ensaio = false, confirmarApagar = false, buscar = fetch }) {
  if (!/^https:\/\//.test(endereco) && !/^http:\/\/127\.0\.0\.1:\d+$/.test(endereco)) throw new Parou('endereco', 'O endereço da nuvem tem de começar com https://.');
  if (!existsSync(join(pasta, ENTIDADES))) throw new Parou('pasta', `A pasta ${pasta} não tem uma base do Bedrock.`);
  mkdirSync(join(dir, 'base'), { recursive: true });
  const pedir = async (acao, corpo) => {
    let r;
    try { r = await buscar(`${endereco}/sincronia/${acao}`, { method: 'POST', redirect: 'error', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(120_000) }); } catch (e) { throw new Parou('sem_rede', `A nuvem não respondeu (${e.cause?.code ?? e.message}).`); }
    const dados = await r.json().catch(() => ({}));
    if (r.status === 409) throw new Mudou(dados.mudaram ?? []);
    if (!r.ok) throw new Parou(r.status === 401 || r.status === 403 ? 'token' : 'nuvem', `A nuvem recusou: ${dados.erro ?? r.status}`);
    return dados;
  };
  const soltar = travar(dir);
  try {
    for (let vez = 1; ; vez++) {
      try { return await rodada(); } catch (e) { if (!(e instanceof Mudou) || vez >= TENTATIVAS) throw e; }
    }
  } finally { soltar(); }

  async function rodada() {
    const arqBase = join(dir, 'base.json'), guardada = lerJson(arqBase, { versao: null, arquivos: {} }), hashBase = new Map(Object.entries(guardada.arquivos));
    const ler = leitorDe(pasta), hashAqui = ler(), fora = [...ler.fora, ...ler.atalhos];
    const r = await pedir('lista', { versao: guardada.versao, epoca: guardada.epoca }), hashLa = r.igual ? new Map(hashBase) : new Map(Object.entries(r.arquivos ?? {}));
    // O que vem de fora não manda onde gravar: nem o servidor da pessoa, se alguém o invadir.
    if (![...hashLa].every(([c, h]) => caminhoValido(c) && /^[0-9a-f]{64}$/.test(h))) throw new Parou('nuvem', 'A nuvem mandou um caminho que não é da base. Nada mudou.');
    // Um servidor refeito, ou que voltou de um backup, não apaga nem desfaz o que este computador já tem: sem base, os dois só se somam.
    if (r.voltou && !r.igual) hashBase.clear();
    let { epoca } = r;
    const preso = [...ler.atalhos].find(a => [...hashBase.keys()].some(c => c === a || c.startsWith(`${a}/`)));
    if (preso) throw new Parou('pasta', `"${preso}" virou um atalho para outro lugar, e a sincronia não segue atalhos. Nada mudou.`);
    const trocados = [...new Set([...hashBase.keys(), ...hashAqui.keys(), ...hashLa.keys()])].filter(c => hashAqui.get(c) !== hashLa.get(c) || hashAqui.get(c) !== hashBase.get(c));
    // Grande demais ou JSON quebrado fica onde está, sem parar os outros. O registro da base é outra coisa: sem ele, nada roda.
    const mudados = trocados.filter(c => {
      if (!hashAqui.has(c) || hashAqui.get(c) === hashBase.get(c)) return true;
      if (tamanho(pasta, c) <= MAX_ARQUIVO && !(c.endsWith('.json') && jsonQuebrado(c, lerArquivo(pasta, c) ?? Buffer.from('null')))) return true;
      if (c === ENTIDADES) throw new Parou('pasta', 'O registro da base (.bedrock/entidades.json) não abre. Nada mudou.');
      fora.push(c);
      return false;
    });
    const nada = { subiu: 0, desceu: 0, apagou: { aqui: 0, la: 0 }, conflitos: [], fora, igual: true };
    if (!mudados.length) { if (!ensaio && r.versao !== guardada.versao) salvarBase(fora.length ? null : r.versao); return nada; }

    const base = new Map(), aqui = new Map(), la = new Map();
    for (const c of mudados) {
      if (hashAqui.has(c)) { const b = lerArquivo(pasta, c); if (!b || sha(b) !== hashAqui.get(c)) throw new Mudou([c]); aqui.set(c, b); }
      if (hashBase.has(c)) { const b = lerArquivo(join(dir, 'base'), hashBase.get(c)); if (b && sha(b) === hashBase.get(c)) base.set(c, b); }
    }
    const faltam = mudados.filter(c => { const h = hashLa.get(c); if (!h) return false; const b = [aqui.get(c), base.get(c)].find((x, i) => x && [hashAqui, hashBase][i].get(c) === h); if (b) la.set(c, b); return !b; });
    while (faltam.length) {
      const { arquivos } = await pedir('ler', { caminhos: faltam });
      for (const [c, b64] of Object.entries(arquivos)) { const b = b64 === null ? null : Buffer.from(b64, 'base64'); if (!b || sha(b) !== hashLa.get(c)) throw new Mudou([c]); la.set(c, b); faltam.splice(faltam.indexOf(c), 1); }
    }
    for (const [c, b] of la) if (jsonQuebrado(c, b)) {
      if (c === ENTIDADES) throw new Parou('nuvem', 'O registro da base na nuvem não abre. Nada mudou.');
      fora.push(c); mudados.splice(mudados.indexOf(c), 1);
      for (const m of [base, aqui, la]) m.delete(c);
    }

    const deFora = new Set(mudados), ocupados = [...hashAqui.keys(), ...hashLa.keys()].filter(c => !deFora.has(c));
    const { final, conflitos } = juntar({ base, aqui, la, ocupados });
    for (const c of conflitos) { const [caminho, corpo] = arquivoDoConflito(c); if (!hashAqui.has(caminho) && !hashLa.has(caminho)) final.set(caminho, corpo); }
    const plano = (lado, hashes) => [...new Set([...lado.keys(), ...final.keys()])].filter(c => !(final.get(c) && lado.get(c)?.equals(final.get(c)))).map(c => ({ caminho: c, conteudo: final.get(c) ?? null, era: hashes.get(c) ?? null }));
    const paraLa = plano(la, hashLa), paraAqui = plano(aqui, hashAqui), apagar = l => l.filter(m => m.conteudo === null && !final.has(m.caminho)).length;
    const saida = { subiu: paraLa.length - apagar(paraLa), desceu: paraAqui.length - apagar(paraAqui), apagou: { aqui: apagar(paraAqui), la: apagar(paraLa) }, conflitos: conflitos.map(({ caminho, onde }) => ({ caminho, onde })), fora, igual: false };
    // Uma pasta que sumiu do disco não pode levar a cópia da nuvem junto. Mudar de lugar não conta: o mesmo conteúdo, ou a mesma nota, aparece noutro caminho.
    for (const [onde, hashes, corpos, plano_] of [['na nuvem', hashLa, la, paraLa], ['neste computador', hashAqui, aqui, paraAqui]]) {
      const chegam = new Map();
      for (const m of plano_) if (m.era === null) for (const k of [sha(m.conteudo), idDaNota(m.caminho, m.conteudo)]) if (k) chegam.set(k, [...(chegam.get(k) ?? []), m.caminho]);
      const usados = new Set(), mudou = m => [m.era, idDaNota(m.caminho, corpos.get(m.caminho))].some(k => { const novo = k && chegam.get(k)?.find(c => !usados.has(c)); if (novo) usados.add(novo); return novo; });
      const somem = plano_.filter(m => m.conteudo === null && !mudou(m)).length;
      if (somem > Math.max(20, hashes.size * 0.1) && !confirmarApagar) throw new Parou('apagar_muito', `Esta rodada apagaria ${somem} arquivos ${onde}. Nada mudou. Se é isso mesmo, confirme.`);
    }
    if (ensaio) return saida;

    // A nuvem primeiro: se este computador cair no meio, a próxima rodada encontra lá a junção pronta e chega ao mesmo resultado.
    const vez = c => (c.conteudo === null ? 2 : c.caminho === ENTIDADES ? 1 : 0);
    let lote = [], peso = 0;
    for (const m of paraLa.sort((x, y) => vez(x) - vez(y))) {
      const velho = la.get(m.caminho), soFim = m.conteudo && velho?.length && m.conteudo.length > velho.length && m.conteudo.subarray(0, velho.length).equals(velho);
      const item = { caminho: m.caminho, era: m.era, ...(soFim ? { acrescenta: m.conteudo.subarray(velho.length).toString('base64') } : { conteudo: m.conteudo?.toString('base64') ?? null }) }, n = (item.acrescenta ?? item.conteudo ?? '').length;
      if (lote.length && peso + n > LOTE) { ({ epoca } = await pedir('gravar', { mudancas: lote })); lote = []; peso = 0; }
      lote.push(item); peso += n;
    }
    if (lote.length) ({ epoca } = await pedir('gravar', { mudancas: lote }));
    gravarLote(pasta, paraAqui);
    for (const c of new Set([...mudados, ...final.keys()])) {
      const b = final.get(c);
      if (!b) { hashBase.delete(c); continue; }
      const h = sha(b);
      hashBase.set(c, h);
      if (!existsSync(join(dir, 'base', h))) escreverAtomico(join(dir, 'base', h), b);
    }
    salvarBase(null);
    return saida;

    function salvarBase(versao) {
      escreverAtomico(arqBase, JSON.stringify({ versao, epoca, arquivos: Object.fromEntries(hashBase) }));
      const usados = new Set(hashBase.values());
      for (const h of readdirSync(join(dir, 'base'))) if (!usados.has(h)) unlinkSync(join(dir, 'base', h));
    }
  }
}

// ---------- O token no computador ----------

// No Windows, cifrado com o DPAPI: só este usuário decifra. Nos outros, um arquivo que só ele lê.
// Sem herdar PSModulePath: aberto de dentro do PowerShell 7, o powershell.exe acharia os módulos do 7 e não conseguiria cifrar.
const semModulos = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => k.toUpperCase() !== 'PSMODULEPATH'));
const ps = (comando, entrada) => { const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', comando], { input: entrada, encoding: 'utf8', windowsHide: true, env: semModulos() }); if (r.status !== 0) throw new Error('O Windows não cifrou o token.'); return r.stdout.trim(); };
export const guardarToken = (dir, token) => { mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, 'token'), process.platform === 'win32' ? ps('ConvertTo-SecureString ([Console]::In.ReadToEnd().Trim()) -AsPlainText -Force | ConvertFrom-SecureString', token) : token, { mode: 0o600 }); };
export const lerToken = dir => { const t = readFileSync(join(dir, 'token'), 'utf8').trim(); return process.platform === 'win32' ? ps('[Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR(([Console]::In.ReadToEnd().Trim() | ConvertTo-SecureString)))', t) : t; };

export const desligar = pasta => rmSync(dirDaNuvem(pasta), { recursive: true, force: true });

// Roda sempre: 2 s depois de uma mudança aqui e a cada 20 s para o que mudou na nuvem. Devolve como parar.
export function vigiar(opcoes, aoRodar = () => {}) {
  let espera = null, rodando = false, parado = false, falhas = 0;
  const agendar = ms => { clearTimeout(espera); if (!parado) espera = setTimeout(rodar, ms); };
  async function rodar() {
    if (rodando) return;
    rodando = true;
    let r;
    try { r = { ok: true, ...await sincronizar(opcoes) }; falhas = 0; } catch (e) { r = { ok: false, codigo: e.codigo ?? 'falhou', erro: e.message }; falhas++; }
    rodando = false;
    if (r.codigo === 'ocupado') { falhas = 0; return agendar(5000); }
    aoRodar(r);
    // Sem rede, espera cada vez mais, até 5 minutos.
    agendar(Math.min(20_000 * 2 ** Math.min(falhas, 4), 300_000));
  }
  const olho = watch(opcoes.pasta, { recursive: true }, (_t, nome) => { if (!rodando && nome && !/\.tmp-|[\\/]indice[\\/]/.test(String(nome))) agendar(2000); });
  olho.on('error', () => {});
  rodar();
  return () => { parado = true; clearTimeout(espera); olho.close(); };
}

// ---------- Linha de comando ----------

async function principal(args) {
  const opcao = o => { const i = args.indexOf(`--${o}`); return i >= 0 ? args[i + 1] : null; };
  const pasta = resolve(opcao('pasta') ?? process.env.BEDROCK_PASTA ?? join(homedir(), 'Bedrock')), dir = dirDaNuvem(pasta), arqConfig = join(dir, 'config.json');
  if (args[0] === 'ligar') {
    const endereco = String(opcao('endereco') ?? '').replace(/\/+$/, ''), token = readFileSync(opcao('token-arquivo'), 'utf8').trim();
    await sincronizar({ pasta, endereco, token, dir, ensaio: true });
    guardarToken(dir, token);
    escreverAtomico(arqConfig, JSON.stringify({ endereco, pasta }, null, 2));
    return console.log('Ligado. Apague o arquivo do token e rode "node nuvem/cliente.mjs --ensaio" para ver o que vai subir.');
  }
  // Desligar não apaga nada: a pasta do PC fica como está, e a cópia da nuvem também. Ligar de novo junta as duas.
  if (args[0] === 'desligar') { desligar(pasta); return console.log('Desligado. Nada foi apagado, nem aqui nem na nuvem. Revogue o token deste computador no servidor.'); }
  const config = lerJson(arqConfig, null);
  if (!config) throw new Error('Esta pasta ainda não está ligada à nuvem. Comece por "ligar".');
  const opcoes = { pasta, dir, endereco: config.endereco, token: lerToken(dir), ensaio: args.includes('--ensaio'), confirmarApagar: args.includes('--confirmar-apagar') };
  const anotar = r => escreverAtomico(join(dir, 'situacao.json'), JSON.stringify({ quando: new Date().toISOString(), ...r }, null, 2));
  if (args.includes('--vigiar')) return vigiar(opcoes, r => { anotar(r); if (!r.ok || !r.igual) console.log(new Date().toLocaleTimeString('pt-BR'), JSON.stringify(r)); });
  const r = await sincronizar(opcoes);
  if (!opcoes.ensaio) anotar({ ok: true, ...r });
  console.log(JSON.stringify(r, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) principal(process.argv.slice(2)).catch(e => { console.error(e.message); process.exit(1); });
