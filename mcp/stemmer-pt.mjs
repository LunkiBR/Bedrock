// Normalização e stemming leve em português do Brasil (sem dependências externas, sem dicionários hardcoded por domínio)
// + parser do Formato Canônico de Nota Bedrock (compatível com notas legadas).

export const norm = s =>
  String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

export const PARADAS_PT = new Set([
  'a', 'o', 'as', 'os', 'um', 'uma', 'uns', 'umas', 'de', 'do', 'da', 'dos', 'das',
  'em', 'no', 'na', 'nos', 'nas', 'por', 'pelo', 'pela', 'pelos', 'pelas', 'para', 'pra',
  'com', 'sem', 'sob', 'sobre', 'entre', 'ate', 'desde', 'apos', 'antes', 'durante',
  'que', 'qual', 'quais', 'quem', 'onde', 'quando', 'como', 'quanto', 'quanta', 'porque',
  'e', 'ou', 'mas', 'nem', 'se', 'ja', 'ainda', 'tambem', 'mais', 'menos', 'muito', 'muita',
  'foi', 'sao', 'era', 'ser', 'estar', 'esta', 'estao', 'tem', 'ter', 'tinha', 'pode', 'podem',
  'esse', 'essa', 'esses', 'essas', 'este', 'esta', 'estes', 'estas', 'isso', 'isto', 'aquilo',
  'ele', 'ela', 'eles', 'elas', 'nos', 'seu', 'sua', 'seus', 'suas', 'meu', 'minha',
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'are', 'was', 'were',
  'hoje', 'atualmente', 'agora', 'aqui', 'ali', 'la', 'nao', 'sim', 'todo', 'toda', 'todos', 'todas',
  'cada', 'outro', 'outra', 'outros', 'outras', 'mesmo', 'mesma', 'sobre', 'fazer', 'faz',
]);

// Stemmer RSLP simplificado: cobre plurais, diminutivos e derivações nominais/verbais comuns do PT-BR.
const SUFIXOS = [
  'amentos', 'imentos', 'amento', 'imento', 'adoras', 'adores', 'acoes', 'icoes',
  'idades', 'ismos', 'istas', 'inhas', 'inhos', 'mente', 'ancia', 'encia',
  'adora', 'ador', 'acao', 'icao', 'idade', 'ismo', 'ista', 'inha', 'inho',
  'aveis', 'iveis', 'oes', 'aes', 'ais', 'eis', 'ois',
  'ando', 'endo', 'indo', 'aram', 'eram', 'iram', 'ados', 'idos', 'adas', 'idas',
  'oria', 'orio', 'eiro', 'eira', 'eiras', 'eiros', 'ivo', 'iva', 'ivos', 'ivas',
  'ado', 'ido', 'ada', 'ida', 'ar', 'er', 'ir', 'es', 's',
];

export function stemPt(palavra) {
  const w = norm(palavra).replace(/[^a-z0-9]/g, '');
  if (w.length <= 4 || /^\d+$/.test(w)) return w;
  for (const suf of SUFIXOS) {
    if (w.endsWith(suf) && w.length - suf.length >= 4) {
      return w.slice(0, w.length - suf.length);
    }
  }
  return w;
}

// Tokeniza texto em palavras úteis (preserva números como 180, 12/12/2026, 2026-2 e versões).
export function extrairTermos(texto) {
  const raw = norm(texto).match(/[a-z0-9]+(?:[/-][a-z0-9]+)*/g) || [];
  const out = [];
  for (const w of raw) {
    if (/^\d/.test(w)) {
      out.push(w);
      continue;
    }
    if (w.length < 3 || PARADAS_PT.has(w)) continue;
    out.push(w);
  }
  return [...new Set(out)];
}

export function textoParaFts(texto) {
  const n = norm(texto);
  const palavras = n.match(/[a-z0-9]+/g) || [];
  const stems = [];
  for (const w of palavras) {
    const s = stemPt(w);
    if (s !== w && s.length >= 4) stems.push(s);
  }
  return stems.length ? `${n} ${stems.join(' ')}` : n;
}

// Parser leve de frontmatter YAML (suporta strings, listas inline [a, b] e listas multiline - a).
export function parsearNota(conteudoBruto) {
  const fm = {};
  let corpo = conteudoBruto;
  const m = conteudoBruto.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (m) {
    corpo = conteudoBruto.slice(m[0].length);
    const linhas = m[1].split(/\r?\n/);
    let chaveLista = null;
    for (const linha of linhas) {
      const itemLista = linha.match(/^\s*-\s+(.+)$/);
      if (itemLista && chaveLista) {
        if (!Array.isArray(fm[chaveLista])) fm[chaveLista] = [];
        fm[chaveLista].push(limparValor(itemLista[1]));
        continue;
      }
      chaveLista = null;
      const kv = linha.match(/^([a-zA-Z0-9_-]+)\s*:\s*(.*)$/);
      if (!kv) continue;
      const k = kv[1].trim().toLowerCase();
      const v = kv[2].trim();
      if (!v) {
        chaveLista = k;
        fm[k] = [];
      } else if (v.startsWith('[') && v.endsWith(']')) {
        fm[k] = v.slice(1, -1).split(',').map(limparValor).filter(Boolean);
      } else {
        fm[k] = limparValor(v);
      }
    }
  }
  return { fm, corpo };
}

function limparValor(v) {
  return String(v ?? '').trim().replace(/^["']|["']$/g, '').trim();
}

export function serializarFrontmatter(obj) {
  const linhas = ['---'];
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v)) {
      if (!v.length) continue;
      linhas.push(`${k}: [${v.map(x => (/[,\[\]:]/.test(String(x)) ? JSON.stringify(String(x)) : String(x))).join(', ')}]`);
    } else if (/[:#\n"']/.test(String(v))) {
      linhas.push(`${k}: ${JSON.stringify(String(v))}`);
    } else {
      linhas.push(`${k}: ${v}`);
    }
  }
  linhas.push('---', '');
  return linhas.join('\n');
}

export const estimarTokens = s => Math.ceil(String(s ?? '').length / 4);
