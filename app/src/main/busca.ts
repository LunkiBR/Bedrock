// A busca pelo motor do agente: as decisões e pendências dos estados de projeto e o daemon do MCP (127.0.0.1:4391),
// que o app liga sozinho como o servidor do MCP faz. Sem daemon, a tela fica com o ranking local.
import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import type { AchadoAgente, AfirmacaoBusca } from '@contrato/busca';
import { EstadoProjeto } from '@contrato/estado';

// As decisões, pendências e fatos de um estado; a substituída leva o texto da que a trocou.
export function afirmacoesDoEstado(e: EstadoProjeto): AfirmacaoBusca[] {
  const todas = [...e.decisoes, ...e.emAberto, ...e.agora];
  const nova = new Map(todas.flatMap(a => (a.substitui ? [[a.substitui, a.texto] as const] : [])));
  const listas = [['decisao', e.decisoes], ['em_aberto', e.emAberto], ['fato', e.agora]] as const;
  return listas.flatMap(([tipo, l]) => l.map((a): AfirmacaoBusca => {
    const trocadaPor = nova.get(a.id);
    return { id: a.id, entidade: e.projeto, tipo, texto: a.texto, data: a.data, quemDisse: a.quemDisse, substituida: a.validaAte !== null, ...(trocadaPor ? { trocadaPor } : {}) };
  }));
}

// Todos os estados da pasta; um arquivo que não casa com o contrato fica de fora.
export async function afirmacoes(interna: string): Promise<AfirmacaoBusca[]> {
  const dir = join(interna, 'estado');
  const nomes = await readdir(dir, { recursive: true }).catch(() => [] as string[]);
  const lidos = await Promise.all(nomes.filter(n => n.endsWith('.json')).map(async n => {
    try { return EstadoProjeto.safeParse(JSON.parse(await readFile(join(dir, n), 'utf8'))).data; } catch { return undefined; }
  }));
  return lidos.flatMap(e => (e ? afirmacoesDoEstado(e) : []));
}

// ---------- o daemon do MCP ----------

const PORTA = Number(process.env.BEDROCK_PORTA || 4391);
const normPasta = (p: string): string => resolve(p).toLowerCase().replace(/[\\/]+$/, '');
// A mesma conta do servidor do MCP: outra pasta na porta padrão, cada pasta na sua porta.
const portaDa = (pasta: string): number => 4392 + (createHash('sha256').update(normPasta(pasta)).digest().readUInt16BE(0) % 40);
const urls = new Map<string, string>(), ligadoEm = new Map<string, number>();

async function saude(url: string, ms = 800): Promise<{ ok?: boolean; pasta?: string } | null> {
  try {
    const r = await fetch(url + '/saude', { signal: AbortSignal.timeout(ms) });
    return r.ok ? (await r.json()) as { ok?: boolean; pasta?: string } : null;
  } catch { return null; }
}

// O daemon mora ao lado do servidor do MCP que o instalador registrou nos clientes (Claude Code, Claude Desktop).
async function scriptDoDaemon(): Promise<string | null> {
  if (process.env.BEDROCK_MCP) return join(process.env.BEDROCK_MCP, 'daemon.mjs');
  const appData = process.platform === 'darwin' ? join(homedir(), 'Library', 'Application Support') : process.env.APPDATA || join(homedir(), 'AppData', 'Roaming');
  for (const arq of [join(homedir(), '.claude.json'), join(appData, 'Claude', 'claude_desktop_config.json')]) {
    try {
      const a: unknown = (JSON.parse(await readFile(arq, 'utf8')) as { mcpServers?: { bedrock?: { args?: unknown[] } } }).mcpServers?.bedrock?.args?.[0];
      if (typeof a === 'string' && a.endsWith('servidor.mjs')) return join(dirname(a), 'daemon.mjs');
    } catch { /* sem esse cliente */ }
  }
  return null;
}

// Aberto pelo Finder, o app do Mac recebe só as pastas do sistema no PATH, e o node do Homebrew ou do nvm não está nelas.
// Quem sabe onde ele mora é o terminal da pessoa: pergunta ao shell dela, com os arquivos de início dele, e guarda a resposta.
let doTerminal: Promise<string | undefined> | null = null;
const caminhoDoTerminal = (): Promise<string | undefined> => doTerminal ??= new Promise(ok => {
  const filho = execFile(process.env.SHELL || '/bin/zsh', ['-ilc', '/usr/bin/env'], { timeout: 5000, killSignal: 'SIGKILL' }, (_e, saida) => { ok(/^PATH=(.+)$/m.exec(saida)?.[1] ?? process.env.PATH); });
  filho.stdin?.end();
});

// A URL do daemon desta pasta, se ele responde. Se não, liga um (no máximo uma vez por minuto) e devolve null:
// ele demora a carregar o índice, e a busca seguinte já o encontra.
export async function ligarDaemon(pasta: string): Promise<string | null> {
  if (process.env.BEDROCK_SEM_DAEMON === '1') return null;
  const alvo = normPasta(pasta);
  const serve = async (url: string): Promise<boolean> => { const s = await saude(url); return !!s?.ok && (!s.pasta || normPasta(s.pasta) === alvo); };
  const conhecida = urls.get(alvo);
  if (conhecida && await serve(conhecida)) return conhecida;
  for (const porta of [PORTA, portaDa(pasta)]) {
    const url = 'http://127.0.0.1:' + porta;
    if (await serve(url)) { urls.set(alvo, url); return url; }
  }
  if (Date.now() - (ligadoEm.get(alvo) ?? 0) < 60_000) return null;
  ligadoEm.set(alvo, Date.now());
  const script = await scriptDoDaemon();
  if (!script) return null;
  // A porta padrão já ocupada por outra pasta: esta vai para a sua.
  const porta = (await saude('http://127.0.0.1:' + PORTA))?.ok ? portaDa(pasta) : PORTA;
  const modo = process.env.BEDROCK_MODO || 'hibrido';
  const PATH = process.platform === 'darwin' ? await caminhoDoTerminal() : process.env.PATH;
  const filho = spawn('node', [script, '--pasta', pasta, '--porta', String(porta), '--modo', modo], {
    detached: true, windowsHide: true, stdio: 'ignore', env: { ...process.env, ...(PATH ? { PATH } : {}), BEDROCK_PASTA: pasta, BEDROCK_PORTA: String(porta), BEDROCK_MODO: modo }
  });
  filho.on('error', (e: unknown) => console.error('Bedrock: não consegui ligar o daemon do MCP', e));
  filho.unref();
  return null;
}

interface ItemMotor { caminho?: unknown; secao?: unknown; trecho?: unknown }

// O que o motor do agente achou para a pergunta, com o id de cada nota no app. null: sem daemon, ou sem confiança;
// a tela fica com o ranking local.
export async function buscarNoAgente(pasta: string, pergunta: string, idDoCaminho: (rel: string) => string | undefined): Promise<AchadoAgente[] | null> {
  if (!pergunta.trim()) return null;
  const url = await ligarDaemon(pasta);
  if (!url) return null;
  try {
    const r = await fetch(url + '/buscar', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-bedrock-sessao': 'app' },
      body: JSON.stringify({ pergunta, orcamento: 1050, _sessao: 'app' }), signal: AbortSignal.timeout(3000)
    });
    if (!r.ok) return null;
    const dados = ((await r.json()) as { dados?: { confianca?: unknown; resultados?: ItemMotor[] } }).dados;
    if (!dados || dados.confianca === 'baixa' || !Array.isArray(dados.resultados)) return null;
    const vistos = new Set<string>();
    return dados.resultados.flatMap(x => {
      const id = typeof x.caminho === 'string' ? idDoCaminho(x.caminho) : undefined;
      if (!id || vistos.has(id)) return [];
      vistos.add(id);
      return [{ entidade: id, secao: typeof x.secao === 'string' ? x.secao : '', trecho: typeof x.trecho === 'string' ? x.trecho : '' }];
    });
  } catch { return null; }
}
