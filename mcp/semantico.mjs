// Camada semântica local do Bedrock MCP:
// - Embedding multilíngue PT-BR (Xenova/multilingual-e5-small, 384 dims, quantizado int8 = 384 B/bloco)
// - Reranker cross-encoder opcional (cross-encoder/mmarco-mMiniLMv2-L12-H384-v1)
// Carregamento sob demanda + descarga automática por ociosidade + fila FIFO ONNX.
import { env, pipeline, AutoTokenizer, AutoModelForSequenceClassification } from '@huggingface/transformers';
import { join } from 'node:path';
import { homedir } from 'node:os';

env.cacheDir = process.env.BEDROCK_MODEL_CACHE || join(homedir(), '.cache', 'bedrock-models');
env.allowLocalModels = true;

export const MODELO_EMB_PADRAO = process.env.BEDROCK_EMB_MODEL || 'Xenova/multilingual-e5-small';
export const MODELO_RERANK_PADRAO = process.env.BEDROCK_RERANK_MODEL || 'cross-encoder/mmarco-mMiniLMv2-L12-H384-v1';
export const EMB_DTYPE = process.env.BEDROCK_EMB_DTYPE || 'q8';
export const RERANK_FILE = process.env.BEDROCK_RERANK_FILE || 'model_quint8_avx2';

// Em CPUs híbridas Intel (P-cores + E-cores + LP-E-cores no Windows 11):
// - consultas curtas em e5-small (1 string de ~20 tokens) rodam em ~11 ms com 1 thread,
//   sem travamento de barreira multi-thread em E-cores;
// - lotes em massa ou cross-encoder usam 4 threads com allow_spinning='0',
//   eliminando os spikes de 3-11 s causados por spin-lock do ONNX.
const OPTS_EMB_CONSULTA = { intraOpNumThreads: 1, interOpNumThreads: 1 };
const OPTS_LOTE = {
  intraOpNumThreads: Number(process.env.BEDROCK_RERANK_THREADS || 4),
  interOpNumThreads: 1,
  extra: { session: { intra_op: { allow_spinning: '0' } } },
};

// Quantiza vetor normalizado L2 (float32 em [-1, 1]) para Int8Array [-127, 127].
// Mantém >99,8% da correlação do cosseno usando 4x menos memória.
export function quantizarInt8(vec) {
  const n = vec.length;
  const out = new Int8Array(n);
  let maxAbs = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.abs(vec[i]);
    if (a > maxAbs) maxAbs = a;
  }
  const escala = maxAbs > 0 ? 127 / maxAbs : 1;
  for (let i = 0; i < n; i++) out[i] = Math.max(-127, Math.min(127, Math.round(vec[i] * escala)));
  return out;
}

// Produto escalar entre consulta float32 (L2-normalizada) e bloco quantizado int8.
export function cossenoInt8(qFloat, bInt8, offset, dim) {
  let dot = 0;
  let normB = 0;
  for (let i = 0; i < dim; i++) {
    const bv = bInt8[offset + i];
    dot += qFloat[i] * bv;
    normB += bv * bv;
  }
  return normB > 0 ? dot / Math.sqrt(normB) : 0;
}

export function criarSemantico({
  modeloEmb = MODELO_EMB_PADRAO,
  modeloRerank = MODELO_RERANK_PADRAO,
  descarregarAposMs = 5 * 60_000,
  usarRerank = false,
} = {}) {
  let embPipe = null;
  let embProm = null;
  let rerankTok = null;
  let rerankMod = null;
  let rerankProm = null;
  let timerDescarga = null;
  let dim = 0;

  // Fila FIFO única para inferências ONNX: impede oversubscription entre sessões paralelas.
  let filaOnnx = Promise.resolve();
  function enfileirarOnnx(fn) {
    const tFila = performance.now();
    const prom = filaOnnx.then(async () => {
      const esperaMs = performance.now() - tFila;
      const valor = await fn();
      return { valor, esperaMs };
    });
    filaOnnx = prom.then(() => undefined, () => undefined);
    return prom;
  }

  const ehE5 = /e5/i.test(modeloEmb);
  const descarregarModelos = () => {
    const ep = embPipe;
    const rm = rerankMod;
    embPipe = null;
    rerankTok = null;
    rerankMod = null;
    try { ep?.dispose?.(); } catch { /* ignora */ }
    try { rm?.dispose?.(); } catch { /* ignora */ }
  };

  const tocar = () => {
    if (descarregarAposMs <= 0) return;
    clearTimeout(timerDescarga);
    timerDescarga = setTimeout(descarregarModelos, descarregarAposMs);
    timerDescarga.unref?.();
  };

  async function garantirEmb() {
    tocar();
    if (embPipe) return embPipe;
    if (!embProm) {
      embProm = pipeline('feature-extraction', modeloEmb, { dtype: EMB_DTYPE, session_options: OPTS_EMB_CONSULTA })
        .then(p => { embPipe = p; embProm = null; return p; })
        .catch(err => { embProm = null; throw err; });
    }
    return embProm;
  }

  async function garantirRerank() {
    tocar();
    if (rerankMod && rerankTok) return { tok: rerankTok, mod: rerankMod };
    if (!rerankProm) {
      rerankProm = (async () => {
        const tok = await AutoTokenizer.from_pretrained(modeloRerank);
        let mod;
        try {
          mod = await AutoModelForSequenceClassification.from_pretrained(modeloRerank, {
            model_file_name: RERANK_FILE,
            session_options: OPTS_LOTE,
          });
        } catch {
          mod = await AutoModelForSequenceClassification.from_pretrained(modeloRerank, {
            dtype: 'q8',
            session_options: OPTS_LOTE,
          });
        }
        rerankTok = tok;
        rerankMod = mod;
        rerankProm = null;
        return { tok, mod };
      })().catch(err => { rerankProm = null; throw err; });
    }
    return rerankProm;
  }

  async function embedConsulta(texto) {
    const { valor } = await enfileirarOnnx(async () => {
      const p = await garantirEmb();
      const entrada = ehE5 ? `query: ${texto}` : texto;
      const out = await p(entrada, { pooling: 'mean', normalize: true });
      const arr = new Float32Array(out.data);
      dim = arr.length;
      return arr;
    });
    return valor;
  }

  // O ONNX ocupa o processo inteiro em cada lote, e uma busca espera por ele. Medido em 160 blocos longos: com 16, a busca leva 750 ms e a
  // memória chega a 1,4 GB; com 4, 190 ms e 1,0 GB, no mesmo tempo total.
  async function embedPassagens(textos, { lote = 4, onLote = null } = {}) {
    if (!textos.length) return { vetores: new Int8Array(0), dim };
    // Em indexação em massa (>24 blocos), usa pipeline temporário 4 threads no-spin e descarta após o lote;
    // em atualizações incrementais (anotar/escrever), reutiliza o pipeline 1-thread já residente.
    const usarLoteRapido = textos.length > 24;
    const p = usarLoteRapido
      ? await pipeline('feature-extraction', modeloEmb, { dtype: EMB_DTYPE, session_options: OPTS_LOTE })
      : await garantirEmb();
    const ordem = textos.map((t, idx) => ({ idx, txt: (ehE5 ? `passage: ${t}` : t).slice(0, 900) }))
      .sort((a, b) => a.txt.length - b.txt.length);
    const partes = new Array(textos.length);
    let feitos = 0;
    for (let i = 0; i < ordem.length; i += lote) {
      const fatia = ordem.slice(i, i + lote);
      const out = await p(fatia.map(x => x.txt), { pooling: 'mean', normalize: true, truncation: true, max_length: 256 });
      const d = out.dims[out.dims.length - 1];
      dim = d;
      for (let j = 0; j < fatia.length; j++) {
        const sub = out.data.subarray(j * d, (j + 1) * d);
        partes[fatia[j].idx] = quantizarInt8(sub);
      }
      feitos += fatia.length;
      if (onLote) onLote({ feitos, total: ordem.length, dim, fatia: fatia.map(x => ({ idx: x.idx, vec: partes[x.idx] })) });
    }
    const total = new Int8Array(partes.length * dim);
    partes.forEach((v, idx) => total.set(v, idx * dim));
    if (usarLoteRapido) {
      try { await p.dispose?.(); } catch { /* ignora */ }
    }
    return { vetores: total, dim };
  }

  async function reranquear(consulta, textos, lote = 6, maxLength = 224) {
    if (!usarRerank || !textos.length) return textos.map(() => 0.5);
    const { valor } = await enfileirarOnnx(async () => {
      const { tok, mod } = await garantirRerank();
      const scores = [];
      for (let i = 0; i < textos.length; i += lote) {
        const fatia = textos.slice(i, i + lote);
        const inputs = tok(new Array(fatia.length).fill(consulta), {
          text_pair: fatia,
          padding: true,
          truncation: true,
          max_length: maxLength,
        });
        const { logits } = await mod(inputs);
        const data = logits.data;
        const cols = logits.dims.length > 1 ? logits.dims[logits.dims.length - 1] : 1;
        for (let j = 0; j < fatia.length; j++) {
          const raw = cols === 1 ? data[j] : data[j * cols + (cols - 1)];
          scores.push(1 / (1 + Math.exp(-raw)));
        }
      }
      return scores;
    });
    return valor;
  }

  return {
    embedConsulta,
    embedPassagens,
    reranquear,
    modeloEmb,
    modeloRerank,
    dimAtual: () => dim,
    modeloCarregado: () => Boolean(embPipe || rerankMod),
    fechar: () => { clearTimeout(timerDescarga); descarregarModelos(); },
  };
}
