// Daemon HTTP residente do Bedrock MCP (escuta apenas em 127.0.0.1).
// Mantém índice FTS5 + vetores int8 aquecidos entre sessões, descarrega ONNX após 5 min ocioso
// e encerra sozinho após BEDROCK_OCIOSO_MIN minutos sem requisições (padrão: 60 min).
// Uso: node daemon.mjs --pasta <dir> [--porta 4391] [--modo hibrido|hibrido-gated|fts] [--ocioso 60]
import http from 'node:http';
import { appendFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { criarMotor } from './motor.mjs';
import { versaoCodigo } from './versao.mjs';

const args = process.argv.slice(2);
const arg = (flag, def = null) => {
  const i = args.indexOf(flag);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};

const pasta = resolve(arg('--pasta', process.env.BEDROCK_PASTA || join(homedir(), 'Bedrock')));
const porta = Number(arg('--porta', process.env.BEDROCK_PORTA || 4391));
const dirCache = arg('--cache', process.env.BEDROCK_CACHE || null);
const arqLog = arg('--log', process.env.BEDROCK_LOG || null);
const modoPadrao = arg('--modo', process.env.BEDROCK_MODO || 'hibrido');
const ociosoMin = Number(arg('--ocioso', process.env.BEDROCK_OCIOSO_MIN || 60));

const usarVetores = modoPadrao !== 'fts';
const usarRerank = modoPadrao === 'hibrido-rerank' || modoPadrao === 'hibrido-gated';

const iniciadoEm = Date.now();
// A versão do código com que este processo subiu; BEDROCK_CODIGO só existe para o teste simular um daemon antigo.
const codigo = process.env.BEDROCK_CODIGO || versaoCodigo();
const motor = await criarMotor(pasta, {
  usarVetores,
  usarRerank,
  dirCache,
  vigiar: true,
  vetoresEmSegundoPlano: true,
});

let timerOcioso = null;
const tocarAtividade = () => {
  if (ociosoMin <= 0) return;
  clearTimeout(timerOcioso);
  timerOcioso = setTimeout(() => {
    encerrarLimpo();
  }, ociosoMin * 60_000);
  timerOcioso.unref?.();
};

const registrar = (acao, sessao, params, texto, ms, extra = null) => {
  if (!arqLog) return;
  try {
    appendFileSync(arqLog, JSON.stringify({
      t: Date.now(),
      acao,
      sessao: sessao || null,
      params,
      chars: String(texto ?? '').length,
      ms: Math.round(ms * 10) / 10,
      ...(extra || {}),
    }) + '\n');
  } catch { /* ignora erro de log */ }
};

const lerCorpo = req => new Promise((ok, err) => {
  let buf = '';
  req.on('data', d => {
    buf += d;
    if (buf.length > 5_000_000) err(new Error('payload muito grande'));
  });
  req.on('end', () => {
    try { ok(buf ? JSON.parse(buf) : {}); } catch (e) { err(e); }
  });
  req.on('error', err);
});

const responder = (res, status, obj) => {
  const corpo = JSON.stringify(obj);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(corpo);
};

// Só programa local fala com o daemon. Página aberta no navegador manda Origin (até "null"); um domínio apontado para cá (DNS rebinding)
// chega com outro Host; e exigir JSON tira o text/plain, que o navegador manda sem pedir licença.
const HOSTS = [`127.0.0.1:${porta}`, `localhost:${porta}`];
function recusar({ method, headers }) {
  if (headers.origin !== undefined || !HOSTS.includes(headers.host)) return 403;
  const semCorpo = headers['content-length'] === '0';
  return method === 'POST' && !semCorpo && !/^application\/json\b/i.test(headers['content-type'] || '') ? 415 : 0;
}

let encerrando = false;
function encerrarLimpo() {
  if (encerrando) return;
  encerrando = true;
  clearTimeout(timerOcioso);
  motor.fechar();
  srv.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref?.();
}

const srv = http.createServer(async (req, res) => {
  const recusado = recusar(req);
  if (recusado) return responder(res, recusado, { erro: 'o daemon do Bedrock só atende programas deste computador, em JSON' });
  tocarAtividade();
  try {
    const url = new URL(req.url, `http://127.0.0.1:${porta}`);
    if (req.method === 'GET' && url.pathname === '/saude') {
      return responder(res, 200, {
        ok: true,
        versao: '0.4.0',
        codigo,
        pid: process.pid,
        modo: modoPadrao,
        uptimeSeg: Math.round((Date.now() - iniciadoEm) / 1000),
        ...motor.info(),
      });
    }
    if (req.method === 'GET' && url.pathname === '/orientar') {
      const t0 = performance.now();
      const texto = motor.mapaRaiz();
      const dados = { ...motor.mapaRaizEstruturado(), stats: { ...motor.info(), modo: modoPadrao } };
      const ms = performance.now() - t0;
      registrar('orientar', url.searchParams.get('sessao'), {}, texto, ms);
      return responder(res, 200, { texto, dados, ms });
    }
    if (req.method !== 'POST') return responder(res, 405, { erro: 'use POST' });

    const body = await lerCorpo(req);
    const sessao = body._sessao || req.headers['x-bedrock-sessao'] || null;

    if (url.pathname === '/buscar') {
      const r = await motor.buscar(String(body.pergunta || body.consulta || ''), {
        escopo: body.escopo || null,
        incluirArquivadas: body.incluirArquivadas !== false,
        orcamento: Number(body.orcamento) || 8000,
        modo: body.modo || modoPadrao,
      });
      registrar('buscar', sessao, { pergunta: body.pergunta || body.consulta, escopo: body.escopo }, r.texto, r.ms, {
        msFts: r.msFts, msVec: r.msVec, msRerank: r.msRerank, usouRerank: r.usouRerank, motivoGate: r.motivoGate, confianca: r.confianca,
      });
      return responder(res, 200, {
        texto: r.texto,
        dados: r.dados,
        ms: r.ms,
        msFts: r.msFts,
        msVec: r.msVec,
        msRerank: r.msRerank,
        usouRerank: r.usouRerank,
        motivoGate: r.motivoGate,
        confianca: r.confianca,
        topProb: r.topProb,
        tokens: r.tokens,
      });
    }

    if (url.pathname === '/escopo') {
      const r = motor.escopo(String(body.nome || ''), Number(body.orcamento) || 700);
      registrar('escopo', sessao, { nome: body.nome }, r.texto, r.ms);
      return responder(res, 200, { texto: r.texto, dados: r.dados, ms: r.ms, tokens: r.tokens });
    }

    if (url.pathname === '/pendencias') {
      const r = motor.pendencias({ limite: Number(body.limite) || 12 });
      registrar('pendencias', sessao, { limite: body.limite }, r.texto, r.ms);
      return responder(res, 200, { texto: r.texto, dados: r.dados, ms: r.ms });
    }

    if (url.pathname === '/ler') {
      const r = motor.ler(String(body.nota || ''), {
        secao: body.secao || null,
        completo: Boolean(body.completo),
        orcamento: Number(body.orcamento) || 1200,
      });
      registrar('ler', sessao, { nota: body.nota, secao: body.secao, completo: Boolean(body.completo) }, r.texto, r.ms);
      return responder(res, 200, { texto: r.texto, dados: r.dados, ms: r.ms, tokens: r.tokens });
    }

    if (url.pathname === '/anotar') {
      const r = await motor.anotar(body);
      registrar('anotar', sessao, { entidade: body.entidade, tipo: body.tipo, substitui: body.substitui }, r.texto, r.ms);
      return responder(res, 200, { texto: r.texto, dados: r.dados, ms: r.ms });
    }

    if (url.pathname === '/escrever') {
      const r = await motor.escrever(body);
      registrar('escrever', sessao, { entidade: body.entidade, titulo: body.titulo, substitui: body.substitui }, r.texto, r.ms);
      return responder(res, 200, { texto: r.texto, dados: r.dados, ms: r.ms });
    }

    if (url.pathname === '/editar') {
      const r = await motor.editar(body);
      registrar('editar', sessao, { nota: body.nota, modo: body.modo, secao: body.secao }, r.texto, r.ms);
      return responder(res, 200, { texto: r.texto, dados: r.dados, ms: r.ms });
    }

    if (url.pathname === '/organizar') {
      const r = await motor.organizar(body);
      registrar('organizar', sessao, { acao: body.acao, alvo: body.alvo, destino: body.destino, novoTitulo: body.novoTitulo }, r.texto, r.ms);
      return responder(res, 200, { texto: r.texto, dados: r.dados, ms: r.ms });
    }

    if (url.pathname === '/revisar') {
      const r = motor.revisar({ escopo: body.escopo || null, limite: Number(body.limite) || 8, foco: body.foco || 'tudo' });
      registrar('revisar', sessao, { escopo: body.escopo, limite: body.limite, foco: body.foco }, r.texto, r.ms);
      return responder(res, 200, { texto: r.texto, dados: r.dados, ms: r.ms });
    }

    if (url.pathname === '/aplicar-revisao') {
      const r = await motor.aplicarRevisao({ decisoes: body.decisoes || [] });
      registrar('aplicar_revisao', sessao, { total: Array.isArray(body.decisoes) ? body.decisoes.length : 0 }, r.texto, r.ms);
      return responder(res, 200, { texto: r.texto, dados: r.dados, ms: r.ms });
    }

    if (url.pathname === '/encerrar') {
      // O pedido diz qual processo quer trocar: atrasado, ou de outra ponte, ele chegaria ao daemon novo na mesma porta e o derrubaria.
      if (body.pid && body.pid !== process.pid) return responder(res, 409, { erro: 'este daemon não é o que o pedido quer encerrar' });
      responder(res, 200, { ok: true });
      encerrarLimpo();
      return;
    }

    return responder(res, 404, { erro: 'rota desconhecida' });
  } catch (e) {
    return responder(res, 500, { erro: String(e?.message || e) });
  }
});

process.on('SIGINT', encerrarLimpo);
process.on('SIGTERM', encerrarLimpo);

srv.on('error', err => {
  console.error(`[bedrock-daemon] falha ao escutar porta ${porta}: ${err.message}`);
  process.exit(1);
});

srv.listen(porta, '127.0.0.1', () => {
  tocarAtividade();
  console.log(JSON.stringify({ status: 'pronto', url: `http://127.0.0.1:${porta}`, modo: modoPadrao, ...motor.info() }));
  if (usarVetores) {
    // Aquece o embedder e5-small em segundo plano para eliminar latência nas primeiras buscas
    setTimeout(() => { motor.aquecer().catch(() => {}); }, 250).unref?.();
  }
});
