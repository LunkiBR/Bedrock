// Servidor MCP stdio oficial do Bedrock (com suporte a MCP Apps - SEP-1865):
// - Auto-inicia o daemon residente em 127.0.0.1:<porta> se não estiver rodando (zero setup manual).
// - Se o daemon encerrar por ociosidade enquanto o cliente MCP ficou aberto, religa automaticamente na próxima chamada.
// - Expõe ui://bedrock/app.html (text/html;profile=mcp-app) para renderização visual rica no Claude e no Antigravity.
// - Nunca imprime nada em stdout (exclusivo para frames JSON-RPC MCP).
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESCRITAS, registrarAtividade } from './atividade.mjs';
import { criarServidorMcp, noMotor } from './ferramentas.mjs';
import { versaoCodigo } from './versao.mjs';

const __dir = dirname(fileURLToPath(import.meta.url));
const pasta = resolve(process.env.BEDROCK_PASTA || join(homedir(), 'Bedrock'));
const modoPadrao = process.env.BEDROCK_MODO || 'hibrido';
const portaPreferida = Number(process.env.BEDROCK_PORTA || 4391);
const sessaoId = process.env.BEDROCK_SESSAO || `pid-${process.pid}`;
const autoDaemon = process.env.BEDROCK_SEM_DAEMON !== '1';
const dirDistUi = process.env.BEDROCK_UI_DIR || join(__dir, 'ui', 'dist');

// Cartão a cada escrita no chat: desligado por padrão, porque uma sequência de escritas enchia o chat de cartões e quebrava
// a atenção. Configurações > Conexões > Cartões no chat liga, em ~/.config/bedrock/chat.json (BEDROCK_CONFIG só nos testes).
// O cliente lê as ferramentas ao conectar, então a troca vale ao reabrir o Claude. Revisão e mapa têm cartão sempre.
const cartoesEscrita = (() => {
  try {
    return JSON.parse(readFileSync(join(process.env.BEDROCK_CONFIG || join(homedir(), '.config', 'bedrock'), 'chat.json'), 'utf8')).cartoesEscrita === true;
  } catch { return false; }
})();

const normPasta = p => resolve(String(p || '')).toLowerCase().replace(/\\+$/, '');
const esperar = ms => new Promise(r => setTimeout(r, ms));

let daemonUrlAtiva = process.env.BEDROCK_DAEMON_URL || '';
let motorLocal = null;
let servidor = null;

async function checarSaude(url, timeoutMs = 800) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(`${url}/saude`, { signal: ctl.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

function escolherPortaAlternativa(pastaAlvo) {
  const h = createHash('sha256').update(normPasta(pastaAlvo)).digest();
  return 4392 + (h.readUInt16BE(0) % 40);
}

// Autoupdate: o daemon fica no ar entre sessões e seguiria com o código de quando subiu. Se o código no disco mudou
// (um commit, um pull, uma atualização), pede para ele sair e sobe outro. Toda ponte lê a versão do disco na hora,
// então pontes antigas e novas concordam e não reiniciam o daemon uma da outra.
async function daemonAtual(url, s) {
  if (s.codigo === versaoCodigo()) return true;
  try { await fetch(`${url}/encerrar`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pid: s.pid }), signal: AbortSignal.timeout(1000) }); } catch { /* já saindo */ }
  for (const limite = Date.now() + 4000; Date.now() < limite && (await checarSaude(url, 300)); ) await esperar(100);
  return false;
}

// Uma busca por vez: o orientar faz duas consultas juntas, e cada uma trocaria o daemon por conta própria.
let garantindo = null;
const garantirDaemon = () => (garantindo ??= acharOuSubirDaemon().finally(() => { garantindo = null; }));

async function acharOuSubirDaemon() {
  if (!autoDaemon) return null;

  if (daemonUrlAtiva) {
    const s = await checarSaude(daemonUrlAtiva);
    if (s?.ok && (!s.pasta || normPasta(s.pasta) === normPasta(pasta)) && (await daemonAtual(daemonUrlAtiva, s))) {
      return daemonUrlAtiva;
    }
  }

  let porta = portaPreferida;
  let url = `http://127.0.0.1:${porta}`;
  const sPref = await checarSaude(url);
  if (sPref?.ok) {
    if (!sPref.pasta || normPasta(sPref.pasta) === normPasta(pasta)) {
      if (await daemonAtual(url, sPref)) {
        daemonUrlAtiva = url;
        return daemonUrlAtiva;
      }
    } else {
      porta = escolherPortaAlternativa(pasta);
      url = `http://127.0.0.1:${porta}`;
      const sAlt = await checarSaude(url);
      if (sAlt?.ok && normPasta(sAlt.pasta) === normPasta(pasta) && (await daemonAtual(url, sAlt))) {
        daemonUrlAtiva = url;
        return daemonUrlAtiva;
      }
    }
  }

  const daemonScript = join(__dir, 'daemon.mjs');
  const argsDaemon = [daemonScript, '--pasta', pasta, '--porta', String(porta), '--modo', modoPadrao];
  if (process.env.BEDROCK_CACHE) argsDaemon.push('--cache', process.env.BEDROCK_CACHE);
  if (process.env.BEDROCK_LOG) argsDaemon.push('--log', process.env.BEDROCK_LOG);

  const filho = spawn(process.execPath, argsDaemon, {
    detached: true,
    windowsHide: true,
    stdio: 'ignore',
    env: { ...process.env, BEDROCK_PASTA: pasta, BEDROCK_PORTA: String(porta), BEDROCK_MODO: modoPadrao },
  });
  filho.unref();

  const limite = Date.now() + 45_000;
  while (Date.now() < limite) {
    await esperar(150);
    const s = await checarSaude(url, 1200);
    if (s?.ok) {
      daemonUrlAtiva = url;
      return daemonUrlAtiva;
    }
  }
  return null;
}

async function chamarDaemon(url, rota, payload) {
  const res = await fetch(`${url}${rota}`, {
    method: payload ? 'POST' : 'GET',
    headers: {
      'content-type': 'application/json',
      'x-bedrock-sessao': sessaoId,
    },
    body: payload ? JSON.stringify({ ...payload, _sessao: sessaoId }) : undefined,
  });
  const j = await res.json();
  if (!res.ok) throw new Error(j.erro || `HTTP ${res.status}`);
  return j;
}

// O despacho único: toda escrita que dá certo, pelo daemon ou pelo motor local, deixa uma linha em .bedrock/atividade.jsonl.
async function chamar(rota, payload = null) {
  const r = await despachar(rota, payload);
  if (ESCRITAS[rota]) registrarAtividade(pasta, rota, payload, r, servidor?.server.getClientVersion()?.name);
  return r;
}

async function despachar(rota, payload) {
  if (autoDaemon) {
    const url = await garantirDaemon();
    if (url) {
      try {
        return await chamarDaemon(url, rota, payload);
      } catch (e) {
        const recusou = e?.cause?.code === 'ECONNREFUSED' || /ECONNREFUSED/.test(String(e?.cause?.message || e?.message || ''));
        const caiu = recusou || /fetch failed/i.test(String(e?.message || ''));
        // Escrita só se repete quando o daemon nem recebeu o pedido: depois de um timeout ela pode já ter sido aplicada.
        if (caiu && (recusou || !ESCRITAS[rota])) {
          daemonUrlAtiva = '';
          const novaUrl = await garantirDaemon();
          if (novaUrl) return await chamarDaemon(novaUrl, rota, payload);
        }
        if (caiu) {
          throw new Error(`o daemon do Bedrock não respondeu a ${rota} (${e?.cause?.code || e?.message}). A operação pode ter sido aplicada: confira com escopo() ou ler() antes de repetir.`);
        }
        throw e;
      }
    }
  }

  if (!motorLocal) {
    const { criarMotor } = await import('./motor.mjs');
    motorLocal = await criarMotor(pasta, {
      usarVetores: modoPadrao !== 'fts',
      usarRerank: modoPadrao === 'hibrido-rerank' || modoPadrao === 'hibrido-gated',
      dirCache: process.env.BEDROCK_CACHE || null,
      vigiar: true,
    });
  }
  return noMotor(motorLocal, rota, payload, modoPadrao);
}

servidor = await criarServidorMcp({ chamar, pasta, modoPadrao, dirDistUi, cartoesEscrita });
await servidor.connect(new StdioServerTransport());
