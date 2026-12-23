// O Bedrock na nuvem, em um processo só: o site dos agentes, o MCP para o Claude de qualquer lugar e a sincronia com o PC.
// Um motor e uma fila de gravação para os três; o que o MCP grava entra no mesmo diário do site e tem desfazer.
// Uso: node nuvem/servidor.mjs [servir]
//      node nuvem/servidor.mjs token criar "Claude do celular" --escopo leitura|escrita|dono --arquivo F | token lista | token revogar "Claude do celular"
//      node nuvem/servidor.mjs conta criar Instinct --arquivo F [--dono] | conta revogar Instinct
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ESCRITAS, registrarAtividade } from '../mcp/atividade.mjs';
import { lerDono } from '../mcp/dono.mjs';
import { escreverAtomico } from '../mcp/escrita-atomica.mjs';
import { criarServidorMcp, noMotor } from '../mcp/ferramentas.mjs';
import { abrirContas } from '../site/contas.mjs';
import { criarSite } from '../site/servidor.mjs';
import { caminhoValido, criarLeitor, ENTIDADES, gravarLote, lerArquivo, Mudou, sha } from './arquivos.mjs';
import { abrirTokens } from './tokens.mjs';

const exigir = createRequire(new URL('../mcp/x.js', import.meta.url));
const { StreamableHTTPServerTransport } = await import(pathToFileURL(exigir.resolve('@modelcontextprotocol/sdk/server/streamableHttp.js')));

const MAX_MCP = 2_000_000, MAX_LOTE = 64_000_000, MAX_LEITURA = 8_000_000;
// Errar o token ou a senha 20 vezes em 10 minutos fecha a porta para aquele endereço até o fim da janela.
const ERROS = 20, JANELA_MS = 10 * 60_000;

class Recusa extends Error { constructor(status, mensagem, dados) { super(mensagem); Object.assign(this, { status, dados }); } }

async function lerCorpo(req, max) {
  const pedacos = [];
  let n = 0;
  for await (const p of req) { n += p.length; if (n > max) throw new Recusa(413, 'Pedido grande demais.'); pedacos.push(p); }
  try { return JSON.parse(Buffer.concat(pedacos).toString('utf8') || '{}'); } catch { throw new Recusa(400, 'O corpo não é um JSON.'); }
}

// O que o site precisa para abrir antes da primeira sincronia.
function prepararPasta(pasta) {
  mkdirSync(join(pasta, '.bedrock'), { recursive: true });
  if (!existsSync(join(pasta, ENTIDADES))) escreverAtomico(join(pasta, ENTIDADES), JSON.stringify({ versao: 1, raizFrentes: [], raizProjetos: [], entidades: {} }, null, 1));
}

// endereco: o nome público (bedrock.exemplo.com), sem porta. ia: como em criarSite. seguro: false só no teste local, sem HTTPS.
export async function criarNuvem({ pasta, dados, endereco, ia = null, modo = 'fts', seguro = true }) {
  prepararPasta(pasta);
  mkdirSync(dados, { recursive: true });
  const dono = lerDono().nome, enderecos = [endereco];
  const site = await criarSite({ pasta, dados, dono, ia, seguro, enderecos, motorOpcoes: { usarVetores: modo !== 'fts', dirCache: join(dados, 'indice'), vetoresEmSegundoPlano: true } });
  const tokens = abrirTokens(dados), manifesto = criarLeitor(pasta), erros = new Map();

  // ---------- MCP ----------

  async function mcp(req, res, token) {
    if (req.method !== 'POST') throw new Recusa(405, 'O MCP daqui atende só POST.');
    const corpo = await lerCorpo(req, MAX_MCP), escreve = token.escopo !== 'leitura';
    const chamar = async (rota, args) => {
      if (!ESCRITAS[rota]) return noMotor(site.motor(), rota, args, modo);
      if (!escreve) throw new Error('Este token só lê.');
      let r;
      await site.gravar({ id: `token:${token.id}`, nome: token.nome }, ESCRITAS[rota], async () => {
        r = await noMotor(site.motor(), rota, args, modo);
        registrarAtividade(pasta, rota, args, r, token.nome);
        return { titulo: r.dados?.titulo ?? args.titulo ?? args.novoTitulo ?? args.alvo ?? args.nota ?? 'revisão', depois: String(args.texto ?? args.conteudo ?? args.para ?? '').slice(0, 400) };
      });
      return r;
    };
    const servidor = await criarServidorMcp({ chamar, pasta, modoPadrao: modo, escreve, migrar: false });
    const transporte = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => { transporte.close(); servidor.close(); });
    await servidor.connect(transporte);
    await transporte.handleRequest(req, res, corpo);
  }

  // ---------- Sincronia ----------

  const caminhos = l => { if (!Array.isArray(l) || !l.every(caminhoValido)) throw new Recusa(400, 'Há um caminho que a sincronia não aceita.'); return l; };
  // Cada vez que o servidor liga é uma vida, com a conta das versões que ele mostrou ou recebeu. O PC devolve a última que viu: se a conta
  // daquela vida parou antes, ou a vida não existe, o servidor voltou de um backup ou foi refeito.
  const arqVidas = join(dados, 'vidas.json'), vida = randomBytes(8).toString('hex'), vidas = existsSync(arqVidas) ? JSON.parse(readFileSync(arqVidas, 'utf8')).slice(-200) : [];
  let vista = null;
  vidas.push([vida, 0]);
  const marcar = versao => { vista = versao; vidas.at(-1)[1]++; escreverAtomico(arqVidas, JSON.stringify(vidas)); return { vida, n: vidas.at(-1)[1] }; };
  const sincronia = {
    lista({ versao, epoca }) {
      const arquivos = Object.fromEntries([...manifesto()].sort(([a], [b]) => (a < b ? -1 : 1))), atual = sha(JSON.stringify(arquivos));
      const voltou = !!epoca && !vidas.some(([id, n]) => id === epoca.vida && epoca.n <= n);
      return { versao: atual, epoca: vista === atual ? { vida, n: vidas.at(-1)[1] } : marcar(atual), ...(voltou && { voltou }), ...(versao === atual ? { igual: true } : { arquivos }) };
    },
    // Manda o que couber; o cliente pede o resto.
    ler({ caminhos: pedidos }) {
      const arquivos = {};
      let n = 0;
      for (const c of caminhos(pedidos)) { const b = lerArquivo(pasta, c); if (n && n + (b?.length ?? 0) > MAX_LEITURA) break; n += b?.length ?? 0; arquivos[c] = b?.toString('base64') ?? null; }
      return { arquivos };
    },
    async gravar({ mudancas }) {
      caminhos(mudancas?.map(m => m.caminho));
      return site.exclusivo(async () => {
        const lote = mudancas.map(m => ({ caminho: m.caminho, era: m.era ?? null, conteudo: typeof m.acrescenta === 'string' ? Buffer.concat([lerArquivo(pasta, m.caminho) ?? Buffer.alloc(0), Buffer.from(m.acrescenta, 'base64')]) : m.conteudo === null ? null : Buffer.from(String(m.conteudo), 'base64') }));
        try { gravarLote(pasta, lote); } catch (e) { if (e instanceof Mudou) throw new Recusa(409, e.message, { mudaram: e.caminhos }); throw e; }
        await site.motor().reler(lote.map(m => m.caminho));
        return { gravados: lote.length, epoca: marcar(null) };
      });
    },
  };

  // ---------- Administrar, para a tela do app ----------

  const contaDono = { id: 'dono', nome: dono, dono: true };
  const painel = {
    ver: () => ({
      dono, endereco, modo, iaLigada: Boolean(ia), notas: site.motor().info().notas,
      tokens: tokens.lista(), contas: site.contas.lista(),
      gravacoes: site.diario.lista.slice(-50).reverse().map(({ arquivos, ...g }) => ({ ...g, arquivos: arquivos.length })),
      entregas: site.entregas.lista().slice(-30).reverse().map(({ texto, ...e }) => ({ ...e, texto: texto.slice(0, 400) })),
    }),
    'token-criar': v => ({ token: tokens.criar(v.nome, v.escopo) }),
    'token-revogar': v => { tokens.revogar(v.nome); return {}; },
    'conta-criar': v => { const senha = randomBytes(18).toString('base64url'); site.contas.criar({ nome: v.nome, senha, dono: v.dono === true }); return { senha }; },
    'conta-revogar': v => { site.contas.revogar(v.nome); return {}; },
    desfazer: async v => ({ gravacao: await site.desfazerGravacao(contaDono, Number(v.gravacao)) }),
  };

  // ---------- A porta ----------

  async function atender(req, res) {
    const caminho = req.url.split('?')[0], ip = req.headers['cf-connecting-ip'] ?? req.socket.remoteAddress;
    const json = (status, dados, extra = {}) => { if (!res.headersSent) res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra }); res.end(JSON.stringify(dados)); };
    try {
      // O teste de vida do contêiner vem de dentro, por outro nome, e não diz nada da base.
      if (caminho === '/saude') return json(200, { ok: true });
      if (!enderecos.includes(req.headers.host)) return json(403, { erro: 'Endereço não reconhecido.' });
      const e = erros.get(ip);
      if (e && e.ate < Date.now()) erros.delete(ip); else if (e?.n >= ERROS) return json(429, { erro: 'Muitas tentativas erradas. Espere 10 minutos.' }, { 'Retry-After': '600' });
      const errou = quanto => {
        if (erros.size >= 10_000) for (const [k, v] of erros) if (v.ate < Date.now() || erros.size >= 20_000) erros.delete(k);
        erros.set(ip, { n: (erros.get(ip)?.n ?? 0) + quanto, ate: erros.get(ip)?.ate ?? Date.now() + JANELA_MS });
      };
      // A tentativa de senha conta quando chega, e é devolvida se a resposta saiu e não era erro: nem centenas abertas de
      // uma vez, nem desistir no meio, passam do limite.
      if (caminho === '/entrar' && req.method === 'POST') { errou(1); res.on('close', () => { if (res.writableFinished && res.statusCode !== 401) errou(-1); }); }
      const [, area, acao = ''] = caminho.match(/^\/(mcp|sincronia|painel)(?:\/([\w-]+))?$/) ?? [];
      if (!area) return await site.atender(req, res);
      const token = tokens.achar(req.headers.authorization);
      if (!token) errou(1);
      if (!token) return json(401, { erro: 'Token ausente ou inválido.' }, { 'WWW-Authenticate': 'Bearer' });
      if (area === 'mcp') return await mcp(req, res, token);
      if (token.escopo !== 'dono') throw new Recusa(403, 'Este token não sincroniza nem administra.');
      const fazer = area === 'sincronia' ? sincronia : painel;
      if (req.method !== 'POST' || !Object.hasOwn(fazer, acao)) throw new Recusa(404, 'Não existe esse endereço.');
      const v = await lerCorpo(req, area === 'sincronia' ? MAX_LOTE : MAX_MCP);
      try { return json(200, await fazer[acao](v)); } catch (erro) { if (area === 'painel' && !(erro instanceof Recusa)) throw new Recusa(erro.status ?? 422, erro.message); throw erro; }
    } catch (erro) {
      if (!(erro instanceof Recusa)) console.error('[nuvem]', erro);
      json(erro.status ?? 500, { erro: erro instanceof Recusa ? erro.message : 'O servidor falhou neste pedido.', ...erro.dados });
    }
  }

  const http1 = http.createServer({ requestTimeout: 120_000 }, atender);
  return {
    site, tokens,
    async abrir(porta = 0, interface_ = '127.0.0.1') {
      await new Promise((ok, falha) => http1.once('error', falha).listen(porta, interface_, ok));
      const p = http1.address().port;
      if (!seguro) enderecos.push(`127.0.0.1:${p}`);
      return `http://127.0.0.1:${p}`;
    },
    async fechar() { http1.closeAllConnections(); await new Promise(ok => http1.close(ok)); await site.fechar(); },
  };
}

// ---------- Linha de comando ----------

async function principal([area = 'servir', acao, nome, ...resto]) {
  const env = process.env, pasta = env.BEDROCK_PASTA ?? '/dados/base', dados = env.BEDROCK_DADOS ?? '/dados/nuvem';
  const opcao = o => { const i = resto.indexOf(`--${o}`); return i >= 0 ? resto[i + 1] : null; };
  // Um segredo nunca sai na tela: vai para um arquivo que só o usuário do serviço lê.
  const guardar = segredo => {
    const arq = opcao('arquivo');
    if (!arq) throw new Error('Diga onde guardar com --arquivo: o segredo não aparece na tela.');
    writeFileSync(arq, `${segredo}\n`, { mode: 0o600, flag: 'wx' });
    console.log(`Gravado em ${arq}. Leve para onde vai usar e apague o arquivo.`);
  };
  const arqLivre = () => { if (!opcao('arquivo') || existsSync(opcao('arquivo'))) throw new Error('Diga com --arquivo um arquivo que ainda não existe: o segredo não aparece na tela.'); };
  if (area === 'token') {
    const t = abrirTokens(dados);
    if (acao === 'criar') { arqLivre(); return guardar(t.criar(nome, opcao('escopo'))); }
    if (acao === 'revogar') { t.revogar(nome); return console.log(`Token ${nome} revogado.`); }
    return console.table(t.lista());
  }
  if (area === 'conta') {
    const c = abrirContas(dados);
    if (acao === 'criar') { arqLivre(); const senha = randomBytes(18).toString('base64url'); c.criar({ nome, senha, dono: resto.includes('--dono') }); return guardar(senha); }
    if (acao === 'revogar') { c.revogar(nome); return console.log(`Conta ${nome} revogada.`); }
    return console.table(c.lista());
  }
  if (area !== 'servir') throw new Error(`Não conheço "${area}". Use servir, token ou conta.`);
  if (!env.BEDROCK_ENDERECO) throw new Error('Falta BEDROCK_ENDERECO, o nome público do servidor.');
  const arqChave = env.BEDROCK_IA_CHAVE_ARQUIVO, chave = arqChave && existsSync(arqChave) ? readFileSync(arqChave, 'utf8').trim() : '';
  const ia = chave ? (await import('./ia-api.mjs')).iaApi({ chave, dados, limiteDia: Number(env.BEDROCK_IA_LIMITE_DIA || 1) }) : null;
  const nuvem = await criarNuvem({ pasta, dados, endereco: env.BEDROCK_ENDERECO, ia, modo: env.BEDROCK_MODO || 'hibrido' });
  await nuvem.abrir(Number(env.PORT || 8080), '0.0.0.0');
  console.log(`[nuvem] no ar para ${env.BEDROCK_ENDERECO}; IA de dentro ${ia ? 'ligada' : 'desligada, as entregas esperam na fila'}`);
  for (const s of ['SIGTERM', 'SIGINT']) process.once(s, () => { nuvem.fechar().finally(() => process.exit(0)); });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) principal(process.argv.slice(2)).catch(e => { console.error(e.message); process.exit(1); });
