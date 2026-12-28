// Motor do Bedrock MCP:
// - Indexação em blocos contextualizados (200-350 tokens) em SQLite FTS5 PT-BR + matriz de vetores int8 (cache em .bedrock/indice)
// - Leitura nativa de .bedrock/entidades.json (frentes, projetos, núcleos, pessoas, apelidos e caminhos reais) com fallback para pastas comuns
// - Pipeline: L1 Híbrido (FTS5 PT-BR + cosseno exato int8 + boost de escopo) -> L2 Cross-Encoder opcional -> Vigência sem censura -> 1-hop -> Empacotador AXI
// - Escrita atômica com proteção contra segredos: anotar() e escrever() gravam no caminho real da entidade e reindexam na hora.

import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import {
  existsSync, mkdirSync, readFileSync, readdirSync,
  renameSync, statSync, watch, writeFileSync, appendFileSync,
  cpSync, rmSync, rmdirSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import {
  norm, extrairTermos, stemPt, textoParaFts,
  parsearNota, serializarFrontmatter, estimarTokens,
} from './stemmer-pt.mjs';
import { escreverAtomico } from './escrita-atomica.mjs';
import { assinar, lerDono } from './dono.mjs';
import { criarSemantico, cossenoInt8 } from './semantico.mjs';
import { classificarPendencia, idsDoDono, indicePessoas, ORDEM_GRUPO } from './pendencias.mjs';
import { decidirProposta, propostasPendentes } from './porteiro.mjs';
import { registroMarkdown, registroVigentes } from './registro.mjs';

const sha = s => createHash('sha256').update(s).digest('hex').slice(0, 16);
// Data local: em UTC o que se anota à noite no Brasil sai com o dia seguinte.
const hojeIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
const AVISO_VELHO = /(n[aã]o vale mais|substitu[ií]d[oa]s? (pel|por)|rascunho|obsolet|deprecat)/i;

const REGRAS_SEGREDO = [
  { nome: 'token GitHub', rx: /\b(?:ghp|gho|ghu|ghs)_[A-Za-z0-9]{20,}\b|\bgithub_pat_[A-Za-z0-9_]{20,}\b/ },
  { nome: 'chave de API (sk-)', rx: /\bsk-(?:proj-|ant-|live-|test-)?[A-Za-z0-9_-]{20,}\b/ },
  { nome: 'chave Google API', rx: /\bAIza[0-9A-Za-z_-]{30,}\b/ },
  { nome: 'chave AWS', rx: /\bAKIA[0-9A-Z]{16}\b/ },
  { nome: 'chave privada PEM', rx: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { nome: 'URL de banco com senha', rx: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/[^:\s/]+:[^@\s/]{6,}@/i },
  { nome: 'token Bearer', rx: /\bBearer\s+[A-Za-z0-9._-]{28,}\b/ },
];

export function detectarSegredo(texto) {
  const s = String(texto ?? '');
  for (const r of REGRAS_SEGREDO) {
    if (r.rx.test(s)) return r.nome;
  }
  return null;
}

const CORES_VALIDAS = ['azul', 'anil', 'roxo', 'ameixa', 'vinho', 'ferrugem', 'ocre', 'musgo', 'pinho', 'agua'];

// O nome do arquivo de estado e de linha de uma entidade: um por entidade, sem subpastas ("coletivo-de-ia/growth" vira coletivo-de-ia-growth).
// O mesmo de nomeArquivo em app/src/estado e do hook; os nomes antigos se juntam a este na partida (unificarEstados).
export function slugEstado(id) {
  return norm(String(id ?? '')).replace(/[^a-z0-9_-]+/g, '-').replace(/^-|-$/g, '');
}

function slugId(t) {
  return norm(String(t ?? '')).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'sem-nome';
}

// Onde fica o índice (FTS e vetores) sem BEDROCK_CACHE: dentro da base, ou num cache local da máquina quando a base está numa
// pasta sincronizada (iCloud, OneDrive, Dropbox, Google Drive). O índice é reescrito a cada mudança; sincronizado, só gera
// tráfego e cópias em conflito entre máquinas, e cada máquina o refaz sozinha. Um cache por base, pelo caminho.
export function cachePadrao(pasta) {
  const p = resolve(pasta);
  if (!/(Mobile Documents|iCloud ?Drive|OneDrive|Dropbox|Google ?Drive|My Drive)/i.test(p)) return join(p, '.bedrock', 'indice');
  const id = createHash('sha256').update(p.toLowerCase()).digest('hex').slice(0, 12);
  const raiz = process.platform === 'win32'
    ? join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'Bedrock')
    : process.platform === 'darwin'
      ? join(homedir(), 'Library', 'Caches', 'Bedrock')
      : join(process.env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'bedrock');
  return join(raiz, `indice-${id}`);
}

// Une dois estados da mesma entidade: valem os campos do atual, e as afirmações do velho que o atual não tem entram depois.
export function juntarEstados(atual, velho) {
  const r = { ...velho, ...atual };
  for (const k of ['agora', 'decisoes', 'emAberto', 'ligadoA']) {
    const lista = Array.isArray(atual[k]) ? atual[k] : [];
    const chave = x => x?.id ?? JSON.stringify(x);
    const ja = new Set(lista.map(chave));
    r[k] = [...lista, ...(Array.isArray(velho[k]) ? velho[k] : []).filter(x => !ja.has(chave(x)))];
  }
  if (!atual.resumo && velho.resumo) r.resumo = velho.resumo;
  if (!atual.indice?.notas?.length && velho.indice) r.indice = velho.indice;
  r.atualizado = [atual.atualizado, velho.atualizado].filter(Boolean).sort().pop() || r.atualizado;
  return r;
}

// Antes de slugEstado o mesmo estado tinha três nomes: a subpasta do id (app e migração), o id achatado (anotar) e só o
// último pedaço do id (criar e renomear), e cada leitor achava um. Junta os antigos no nome atual: afirmações e passos se unem por id.
export function unificarEstados(pasta, entidades) {
  const juntados = [];
  const slugs = new Set(entidades.map(e => slugEstado(e.id)));
  for (const [parte, ext] of [['estado', '.json'], ['linha', '.jsonl']]) {
    const dir = join(pasta, '.bedrock', parte);
    if (!existsSync(dir)) continue;
    const velhos = new Map(); // arquivo antigo -> id da entidade dona
    for (const rel of readdirSync(dir, { recursive: true })) {
      const r = String(rel).split(sep).join('/');
      if (r.includes('/') && r.endsWith(ext)) velhos.set(join(dir, r), r.slice(0, -ext.length));
    }
    const conteineres = entidades.filter(e => e.tipo !== 'nota' && e.tipo !== 'pessoa');
    for (const e of conteineres) {
      if (!e.id.includes('/')) continue;
      const curto = slugId(e.id.split('/').pop());
      if (curto !== slugEstado(e.id) && !slugs.has(curto) && existsSync(join(dir, curto + ext))) velhos.set(join(dir, curto + ext), e.id);
    }
    // Sem dono pelo id, mas com o nome do apelido ou do título de uma entidade só (um estado com o apelido da frente).
    for (const f of readdirSync(dir)) {
      const nome = f.slice(0, -ext.length);
      if (!f.endsWith(ext) || slugs.has(nome) || velhos.has(join(dir, f))) continue;
      const donos = conteineres.filter(e => [e.titulo, ...(e.apelidos || [])].some(a => slugEstado(a) === nome));
      if (donos.length === 1) velhos.set(join(dir, f), donos[0].id);
    }
    for (const [velho, id] of velhos) {
      const novo = join(dir, slugEstado(id) + ext);
      if (!slugEstado(id) || velho === novo) continue;
      try {
        if (ext === '.json') {
          // O campo projeto passa a ser o id: o app escolhe o arquivo por ele ao gravar e voltaria ao nome antigo.
          const antigo = { ...JSON.parse(lerTextoSeguro(velho)), projeto: id };
          escreverAtomico(novo, JSON.stringify(existsSync(novo) ? { ...juntarEstados(JSON.parse(lerTextoSeguro(novo)), antigo), projeto: id } : antigo, null, 2));
          rmSync(velho);
        } else if (!existsSync(novo)) {
          moverSeguro(velho, novo);
        } else {
          const ja = lerTextoSeguro(novo);
          const idDe = l => l.match(/"id"\s*:\s*"([^"]+)"/)?.[1];
          const novas = lerTextoSeguro(velho).split(/\r?\n/).filter(l => l.trim() && !ja.includes(l) && !(idDe(l) && ja.includes(`"id":"${idDe(l)}"`)));
          if (novas.length) appendFileSync(novo, `${ja && !ja.endsWith('\n') ? '\n' : ''}${novas.join('\n')}\n`, 'utf8');
          rmSync(velho);
        }
        juntados.push({ de: relative(pasta, velho).split(sep).join('/'), para: relative(pasta, novo).split(sep).join('/') });
        for (let d = dirname(velho); d.length > dir.length; d = dirname(d)) {
          try { rmdirSync(d); } catch { break; } // só some a subpasta que ficou vazia
        }
      } catch (err) {
        console.error(`[bedrock-mcp] não juntei ${velho} em ${novo}: ${err?.message || err}`);
      }
    }
  }
  return juntados;
}

function nomeSeguro(t) {
  const n = String(t ?? '').replace(/[<>:"/\\|?*\p{Cc}]/gu, '-').replace(/^[. ]+|[. ]+$/g, '').trim().slice(0, 120) || 'sem-nome';
  return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(n) ? `${n}_` : n;
}

function novoIdSeguro(partes, usadosSet) {
  let id = partes.map(slugId).filter(Boolean).join('/') || 'sem-nome';
  if (id.length > 180) id = `${id.slice(0, 160).replace(/[/-]+$/, '')}-${sha(id).slice(0, 8)}`;
  let final = id;
  for (let n = 2; usadosSet.has(final); n++) final = `${id}-${n}`;
  usadosSet.add(final);
  return final;
}

function moverSeguro(absOrigem, absDestino) {
  mkdirSync(dirname(absDestino), { recursive: true });
  try {
    renameSync(absOrigem, absDestino);
  } catch (e) {
    if (!['EXDEV', 'EPERM', 'EACCES', 'EBUSY'].includes(e?.code)) throw e;
    cpSync(absOrigem, absDestino, { recursive: true });
    rmSync(absOrigem, { recursive: true, force: true, maxRetries: 6, retryDelay: 60 });
  }
}

function normCaminho(p) {
  return norm(String(p ?? '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, ''));
}

function lerTextoSeguro(abs) {
  for (let i = 0; i < 4; i++) {
    try {
      return readFileSync(abs, 'utf8');
    } catch (e) {
      if (!['EBUSY', 'EPERM', 'EACCES'].includes(e?.code) || i === 3) throw e;
      const ate = Date.now() + 30 * (i + 1);
      while (Date.now() < ate) { /* pausa curta para lock transitório no Windows */ }
    }
  }
  return '';
}

function garantirDentroDaPasta(pastaBase, caminhoRel) {
  const raiz = resolve(pastaBase);
  const destino = resolve(raiz, caminhoRel);
  const rel = relative(raiz, destino);
  if (!rel || rel.startsWith('..') || rel.includes(`..${sep}`)) {
    throw new Error(`Caminho inválido fora da pasta Bedrock: ${caminhoRel}`);
  }
  return { abs: destino, rel: rel.split(sep).join('/') };
}

// "Ata geral.md" e "Ata Geral.md" são o mesmo arquivo no Windows e no Mac, e dois no Linux do servidor. Aqui valem como um só, para a
// base caber igual nos três. Devolve o caminho do que já existe com esse nome, ou null.
function mesmoNomeNoDisco(abs) {
  if (!existsSync(dirname(abs))) return null;
  const igual = n => n.normalize('NFC').toLowerCase(), nome = basename(abs), nomes = readdirSync(dirname(abs));
  const achado = nomes.includes(nome) ? nome : nomes.find(n => igual(n) === igual(nome));
  return achado ? join(dirname(abs), achado) : null;
}

function ehArquivoIndice(relPath) {
  const b = basename(relPath).toLowerCase();
  return b === 'index.md' || b === 'indice.md' || / - indice\.md$/i.test(norm(b));
}

export function escopoDe(relPath) {
  const p = relPath.split('/');
  if (p.length >= 3 && ['projetos', 'arquivo', 'infraestrutura', 'conhecimento'].includes(norm(p[0]))) {
    return `${p[0]}/${p[1]}`;
  }
  return p[0];
}

// Os cabeçalhos da nota com a posição: cada seção vai até o próximo cabeçalho de nível igual ou maior, com as subseções dentro.
// Linhas dentro de bloco de código não contam ("# comentário" num script não é seção).
export function secoesDe(corpo) {
  const secoes = [];
  let pos = 0;
  let emCodigo = false;
  for (const linha of corpo.split('\n')) {
    if (/^\s*(```|~~~)/.test(linha)) emCodigo = !emCodigo;
    const h = !emCodigo && linha.match(/^(#{1,4})\s+(.+?)\s*#*\s*$/);
    if (h) secoes.push({ nivel: h[1].length, titulo: h[2].trim(), ini: pos });
    pos += linha.length + 1;
  }
  secoes.forEach((s, i) => {
    s.fim = secoes.slice(i + 1).find(x => x.nivel <= s.nivel)?.ini ?? corpo.length;
  });
  return secoes;
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

// A data no título de uma seção ("Atualização 10/12", "2026-12-10", "3 de dezembro de 2026"), como AAAA-MM-DD; sem ano, vale anoPadrao.
// shortcut: "dd/mm" sem ano assume o ano da nota, então uma nota que atravessa a virada de ano ordena dezembro depois de janeiro;
// e "Parte 1/3" passa por data. Trocar por datas do frontmatter de cada seção se as notas cronológicas passarem a tê-las.
export function dataDoTitulo(titulo, anoPadrao) {
  const t = norm(titulo);
  const montar = (a, m, d) => {
    const mes = Number(m);
    const dia = Number(d);
    if (!a || mes < 1 || mes > 12 || dia < 1 || dia > 31) return '';
    return `${String(a).length === 2 ? `20${a}` : a}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
  };
  let m = t.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (m) return montar(m[1], m[2], m[3]);
  m = t.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?\b/);
  if (m) return montar(m[3] || anoPadrao, m[2], m[1]);
  m = t.match(/\b(\d{1,2}) de (jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*(?: de (\d{4}))?/);
  if (m) return montar(m[3] || anoPadrao, MESES.indexOf(m[2]) + 1, m[1]);
  return '';
}

// Entre seções de mesmo assunto, a mais recente: a de maior data no título; sem data em nenhuma, a última da nota.
export function secaoMaisRecente(secoes, anoPadrao) {
  const datadas = secoes.map(s => ({ s, d: dataDoTitulo(s.titulo, anoPadrao) })).filter(x => x.d);
  if (!datadas.length) return secoes[secoes.length - 1] || null;
  return datadas.reduce((a, b) => (b.d >= a.d ? b : a)).s;
}

export function fatiarEmBlocos(caminho, titulo, entidade, fm, corpo, apelidosExtras = []) {
  const linhas = corpo.split(/\r?\n/);
  const secoes = [];
  let atual = { secao: '', zona: 'corpo', itens: [], datada: '' };
  let datada = null; // a seção com data no título ("Atualização 10/12") que contém a linha atual, com as subseções dela
  let buf = [];

  const descarregarBuf = () => {
    const txt = buf.join('\n').trim();
    if (txt.length >= 12) atual.itens.push(txt);
    buf = [];
  };

  for (const linha of linhas) {
    const h = linha.match(/^(#{1,4})\s+(.+)$/);
    if (h) {
      descarregarBuf();
      if (atual.itens.length) secoes.push(atual);
      const sec = h[2].trim();
      const sn = norm(sec);
      const zona = /^(hoje|resumo|decisoes vigentes|agora|situacao)/.test(sn)
        ? 'hoje'
        : /^(historico|mudancas|alteracoes|arquivo|log)/.test(sn)
          ? 'historico'
          : 'corpo';
      const nivel = h[1].length;
      if (datada && nivel <= datada.nivel) datada = null;
      if (dataDoTitulo(sec, '2000')) datada = { titulo: sec, nivel };
      atual = { secao: sec, zona, itens: [], datada: datada?.titulo || '' };
      continue;
    }
    if (!linha.trim()) {
      descarregarBuf();
      continue;
    }
    if (/^\s*(?:[-*]|\d+\.)\s+/.test(linha)) {
      descarregarBuf();
      buf.push(linha);
      continue;
    }
    buf.push(linha);
  }
  descarregarBuf();
  if (atual.itens.length) secoes.push(atual);

  const MAX_CHARS = 820; // ~205 tokens (+ ~80 chars cabecalho = <=900 chars): zero truncamento no embedder
  const listaAp = [
    ...(Array.isArray(fm.apelidos) ? fm.apelidos : fm.apelidos ? [fm.apelidos] : []),
    ...apelidosExtras,
  ].map(s => String(s).trim()).filter(Boolean);
  const apelidosTxt = [...new Set(listaAp)].join(', ');
  const vigencia = detectarVigencia(caminho, titulo, fm, corpo);
  const data = fm.atualizado || fm.data || '';

  const blocos = [];
  let ord = 0;
  for (const sec of secoes) {
    let grupo = [];
    let tam = 0;
    const emitir = () => {
      if (!grupo.length) return;
      const texto = grupo.join('\n').trim();
      if (texto.length < 15) return;
      const cab = `[${entidade} | ${titulo}${sec.secao ? ' > ' + sec.secao : ''}${apelidosTxt ? ' | ' + apelidosTxt : ''}${vigencia !== 'vigente' ? ' | ' + vigencia : ''}${data ? ' | ' + data : ''}]`;
      const textoIdx = `${cab} ${texto}`;
      blocos.push({
        id: `${caminho}#${ord}`,
        ord: ord++,
        caminho,
        entidade,
        titulo,
        secao: sec.secao,
        secaoData: sec.datada,
        zona: sec.zona,
        vigencia,
        data,
        apelidos: apelidosTxt,
        texto,
        textoIdx,
        hash: sha(textoIdx),
      });
    };

    for (const item of sec.itens) {
      if (item.length > MAX_CHARS) {
        emitir();
        grupo = [];
        tam = 0;
        const frases = item.split(/(?<=[.!?])\s+/);
        let acc = [];
        let accLen = 0;
        for (const f of frases) {
          if (accLen + f.length > MAX_CHARS && acc.length) {
            grupo = [acc.join(' ')];
            emitir();
            const ultima = acc[acc.length - 1];
            acc = ultima.length < 240 ? [ultima, f] : [f];
            accLen = acc.join(' ').length;
          } else {
            acc.push(f);
            accLen += f.length + 1;
          }
        }
        if (acc.length) { grupo = [acc.join(' ')]; emitir(); grupo = []; tam = 0; }
        continue;
      }
      if (tam + item.length > MAX_CHARS && grupo.length) {
        emitir();
        const ultimo = grupo[grupo.length - 1];
        grupo = ultimo.length < 220 ? [ultimo, item] : [item];
        tam = grupo.join('\n').length;
      } else {
        grupo.push(item);
        tam += item.length + 1;
      }
    }
    emitir();
  }

  if (!blocos.length && corpo.trim().length > 0) {
    const texto = corpo.trim().slice(0, MAX_CHARS);
    const cab = `[${entidade} | ${titulo}${apelidosTxt ? ' | ' + apelidosTxt : ''}]`;
    const textoIdx = `${cab} ${texto}`;
    blocos.push({
      id: `${caminho}#0`,
      ord: 0,
      caminho,
      entidade,
      titulo,
      secao: '',
      zona: 'corpo',
      vigencia,
      data,
      apelidos: apelidosTxt,
      texto,
      textoIdx,
      hash: sha(textoIdx),
    });
  }
  return blocos;
}

export function detectarVigencia(caminho, titulo, fm, corpo) {
  const raw = norm(fm.vigencia || fm.status || '');
  if (/substitu|deprec|obsolet/.test(raw)) return 'substituida';
  if (/rascunh|draft/.test(raw)) return 'rascunho';
  if (/\(rascunho\)|\(20\d\d\)|\(vers[aã]o anterior\)/i.test(titulo)) return 'substituida';
  if (/^arquivo\/|\/arquivo\//i.test(norm(caminho))) return 'arquivada';
  if (/arquiv/.test(raw)) return 'arquivada';
  const inicio = corpo.slice(0, 360);
  const inicioNorm = norm(inicio);
  const temAvisoProprio = AVISO_VELHO.test(inicio) && !/vers[a-z]* anterior[a-z]*[^\n]{0,40}(?:deprecat|rascunh|substitu)/.test(inicioNorm);
  if (temAvisoProprio) return 'substituida';
  if (/^(vigente|ativo|ativa|firme)$/.test(raw)) return 'vigente';
  return 'vigente';
}

export function extrairAvisoPreambulo(corpo) {
  const linhas = corpo.split(/\r?\n/);
  const avisos = [];
  let emCallout = false;
  for (let i = 0; i < Math.min(linhas.length, 30); i++) {
    const ln = linhas[i].trim();
    if (/^##\s+/.test(ln)) break;
    const mCall = ln.match(/^>\s*\[!(warning|caution|important|danger|note)\]\s*(.*)$/i);
    if (mCall) {
      const tipo = mCall[1].toLowerCase();
      const titulo = (mCall[2] || '').trim();
      const bloco = titulo ? [titulo] : [];
      let j = i + 1;
      while (j < linhas.length && /^\s*>/.test(linhas[j])) {
        const resto = linhas[j].replace(/^\s*>\s?/, '').trim();
        if (resto) bloco.push(resto);
        j++;
      }
      const juntado = bloco.join(' - ').replace(/\s+/g, ' ').trim();
      if (juntado && (tipo !== 'note' || /superad|substitu|obsolet|deprec|nao vale|vigente/i.test(norm(juntado)))) {
        avisos.push(juntado);
      }
      i = j - 1;
      emCallout = true;
      continue;
    }
    if (!emCallout && ln && !ln.startsWith('#') && /(parcialmente superad|superad[oa] em|substitu[ií]d[oa] por|n[aã]o vale mais)/i.test(ln)) {
      avisos.push(ln.replace(/^>\s*/, '').trim());
    }
  }
  if (!avisos.length) return '';
  const final = avisos.join(' | ').replace(/\s+/g, ' ').trim();
  return final.length > 280 ? final.slice(0, 277) + '...' : final;
}

export function extrairResumo(fm, corpo) {
  if (fm.resumo && String(fm.resumo).trim()) return String(fm.resumo).trim().slice(0, 180);
  const hoje = corpo.split(/^##\s+(?:Hoje|Resumo)\s*$/m)[1] ?? corpo;
  const limpo = hoje
    .replace(/^#{1,4}.*$/gm, '')
    .replace(/\[fonte:[^\]]*\]/g, '')
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, a, b) => b || a)
    .split(/\r?\n/)
    .map(l => l.replace(/^[-*>\s]+/, '').trim())
    .filter(l => l.length > 15 && !/^apelidos:/i.test(l));
  const primeira = (limpo[0] || '').split(/(?<=[.!?])\s+/)[0] || '';
  return primeira.length > 160 ? primeira.slice(0, 157) + '...' : primeira;
}

// Título curto de uma anotação, para o widget: a primeira frase, cortada em palavra inteira.
export function tituloDe(texto, max = 90) {
  // A data do começo ("2026-12-09: ...") já aparece ao lado do título.
  const limpo = String(texto || '').replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, a, b) => b || a).replace(/\s+/g, ' ').trim().replace(/^\d{4}-\d{2}-\d{2}:\s*(\S)/, (_, c) => c.toUpperCase());
  const frase = limpo.split(/(?<=[.!?])\s/)[0];
  if (frase.length <= max) return frase;
  const corte = frase.slice(0, max - 3);
  const fim = corte.lastIndexOf(' ');
  return `${(fim > max / 2 ? corte.slice(0, fim) : corte).replace(/[\s,;:(-]+$/, '')}...`;
}

// O Registro-Decisoes.md de uma entidade é a vista gerada do estado dela.
const ehRegistro = caminho => /(^|\/)Registro-Decisoes\.md$/.test(caminho);

// Linha de um registro na lista só de títulos: ele inteiro se cabe, senão a primeira frase (inteira se cabe, ou cortada em palavra inteira, com reticências).
function tituloLongo(texto, max = 200) {
  const limpo = String(texto || '').replace(/\s+/g, ' ').trim();
  if (limpo.length <= max) return limpo;
  const frase = limpo.split(/(?<=[.!?])\s/)[0];
  if (frase.length <= max) return frase;
  const corte = frase.slice(0, max - 3);
  const fim = corte.lastIndexOf(' ');
  return `${(fim > max / 2 ? corte.slice(0, fim) : corte).replace(/[\s,;:(-]+$/, '')}...`;
}

// Os radicais das palavras de um texto: a base da cobertura lexical (busca) e da semelhança entre registros (anotar).
const stemsDe = t => new Set(extrairTermos(t).map(stemPt));

// Corta em fim de linha ou de frase (ou, sem isso, em palavra inteira); quem corta avisa e aponta o resto.
function cortarLimpo(texto, limite) {
  if (texto.length <= limite) return texto;
  const janela = texto.slice(0, limite);
  const frase = [...janela.matchAll(/[.!?](?=\s)/g)].at(-1);
  const fim = Math.max(janela.lastIndexOf('\n'), frase ? frase.index + 1 : -1);
  return janela.slice(0, fim >= limite / 2 ? fim : Math.max(janela.lastIndexOf(' '), limite / 2)).trimEnd();
}

// Resumo curto que termina em frase inteira; se a primeira frase já passa do limite, corta em palavra inteira.
export function resumoAte(texto, max = 320) {
  const limpo = String(texto || '').replace(/\s+/g, ' ').trim();
  if (limpo.length <= max) return limpo;
  let out = '';
  for (const frase of limpo.split(/(?<=[.!?])\s/)) {
    if ((out ? out.length + 1 : 0) + frase.length > max) break;
    out = out ? `${out} ${frase}` : frase;
  }
  return out || tituloDe(limpo, max);
}

export function extrairLinks(texto) {
  const out = [];
  for (const m of texto.matchAll(/\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]/g)) {
    const alvo = m[1].trim();
    if (alvo) out.push(alvo);
  }
  return [...new Set(out)];
}

export async function criarMotor(pastaEntrada, {
  usarVetores = true,
  usarRerank = false,
  vigiar = true,
  vetoresEmSegundoPlano = false,
  dirCache = null,
  descarregarAposMs = 5 * 60_000,
} = {}) {
  const pasta = resolve(pastaEntrada);
  const cacheDir = dirCache || cachePadrao(pasta);
  mkdirSync(cacheDir, { recursive: true });
  const sem = (usarVetores || usarRerank) ? criarSemantico({ usarRerank, descarregarAposMs }) : null;

  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE VIRTUAL TABLE fts USING fts5(
      bloco_id UNINDEXED,
      caminho UNINDEXED,
      entidade UNINDEXED,
      titulo,
      apelidos,
      secao,
      corpo,
      tokenize = 'unicode61 remove_diacritics 2'
    );
  `);
  const insFts = db.prepare('INSERT INTO fts (bloco_id, caminho, entidade, titulo, apelidos, secao, corpo) VALUES (?, ?, ?, ?, ?, ?, ?)');
  // Pelo rowid: caminho é UNINDEXED, e apagar por ele leria a tabela inteira a cada nota.
  const delFts = db.prepare('DELETE FROM fts WHERE rowid = ?');
  const qFts = db.prepare(`
    SELECT bloco_id, -bm25(fts, 0, 0, 0, 4.0, 3.5, 2.0, 1.0) AS score
    FROM fts WHERE fts MATCH ?
    ORDER BY bm25(fts, 0, 0, 0, 4.0, 3.5, 2.0, 1.0)
    LIMIT ?
  `);

  const notas = new Map();        // caminho -> nota
  const blocosMap = new Map();    // bloco_id -> bloco
  const vetoresCache = new Map(); // hash -> Int8Array
  let dimVec = 0;

  // Carrega cache de vetores em disco (.bedrock/indice/vetores-meta.json + vetores.bin)
  const arqMeta = join(cacheDir, 'vetores-meta.json');
  const arqBin = join(cacheDir, 'vetores.bin');
  if (usarVetores && existsSync(arqMeta) && existsSync(arqBin)) {
    try {
      const meta = JSON.parse(readFileSync(arqMeta, 'utf8'));
      const bin = readFileSync(arqBin);
      if (meta.modelo === sem.modeloEmb && meta.dim > 0) {
        dimVec = meta.dim;
        const arr = new Int8Array(bin.buffer, bin.byteOffset, bin.byteLength);
        meta.hashes.forEach((h, i) => {
          vetoresCache.set(h, arr.slice(i * dimVec, (i + 1) * dimVec));
        });
      }
    } catch { /* cache corrompido: recalcula */ }
  }

  function salvarCacheVetores() {
    if (!usarVetores || !dimVec) return;
    const hashes = [...vetoresCache.keys()];
    const total = new Int8Array(hashes.length * dimVec);
    hashes.forEach((h, i) => total.set(vetoresCache.get(h), i * dimVec));
    escreverAtomico(arqMeta, JSON.stringify({ modelo: sem.modeloEmb, dim: dimVec, hashes }));
    writeFileSync(arqBin, Buffer.from(total.buffer, total.byteOffset, total.byteLength));
  }

  // ---------- Modelo nativo de .bedrock/entidades.json ----------
  let temRegistro = false;
  let raizFrentes = [];
  let raizSet = new Set();
  let entidadesReg = new Map();     // id -> entidade
  let paiDe = new Map();            // filhoId -> paiId canônico (casa)
  let paisDe = new Map();           // filhoId -> Set<paiId> (casa + atalhos)
  let entPorCaminho = new Map();    // normCaminho -> entidade
  let sameAsMap = new Map();        // norm(sameAs) -> entId canônico
  let apelidoUnicoPessoa = new Map(); // norm(apelido) -> entId (só quando inequívoco)
  let nomesAmbiguosPessoa = new Map(); // norm(primeiroNome/apelido) -> { termo, pessoas: Entidade[] }
  let alvosEscopo = new Map();      // normAlias -> { tipo: 'frente'|'escopo', id, key, titulo, caminhoDir }
  let escoposPorId = new Map();     // id -> alvo
  let apelidosExplicitos = new Set(); // norm(título ou apelido) de quem nomeou a entidade: só estes valem com 3 letras na detecção automática (ids e caminhos não)

  function registrarAlvoEscopo(alvo, extras = []) {
    escoposPorId.set(alvo.id, alvo);
    for (const x of [alvo.titulo, ...extras]) apelidosExplicitos.add(norm(x));
    const chaves = [
      alvo.id,
      alvo.key,
      alvo.titulo,
      alvo.caminhoDir,
      alvo.caminhoDir ? basename(alvo.caminhoDir) : '',
      ...extras,
    ].filter(Boolean);
    for (const ch of chaves) {
      const n = norm(ch);
      if (!n) continue;
      // Mantém match mais específico se já houver colisão exata de título; prefere exatos
      if (!alvosEscopo.has(n) || (alvo.tipo === 'escopo' && !alvo.profundo)) {
        alvosEscopo.set(n, alvo);
      }
    }
  }

  function carregarEntidades() {
    temRegistro = false;
    raizFrentes = [];
    raizSet = new Set();
    entidadesReg = new Map();
    paiDe = new Map();
    paisDe = new Map();
    entPorCaminho = new Map();
    sameAsMap = new Map();
    apelidoUnicoPessoa = new Map();
    nomesAmbiguosPessoa = new Map();
    alvosEscopo = new Map();
    escoposPorId = new Map();
    apelidosExplicitos = new Set();

    const pReg = join(pasta, '.bedrock', 'entidades.json');
    if (!existsSync(pReg)) return;

    try {
      const j = JSON.parse(lerTextoSeguro(pReg));
      if (!j || typeof j.entidades !== 'object') return;
      temRegistro = true;
      raizFrentes = Array.isArray(j.raizFrentes) ? j.raizFrentes.filter(id => j.entidades[id]) : [];
      raizSet = new Set(raizFrentes);

      for (const e of Object.values(j.entidades)) {
        if (!e?.id) continue;
        entidadesReg.set(e.id, e);
        if (e.caminho) entPorCaminho.set(normCaminho(e.caminho), e);
        if (e.casa && j.entidades[e.casa]) paiDe.set(e.id, e.casa);
        if (Array.isArray(e.filhos)) {
          for (const fid of e.filhos) {
            if (!paiDe.has(fid)) paiDe.set(fid, e.id);
            if (!paisDe.has(fid)) paisDe.set(fid, new Set());
            paisDe.get(fid).add(e.id);
          }
        }
      }

      // Registra frentes raiz e sub-escopos (projetos e núcleos de 2º nível)
      for (const id of raizFrentes) {
        const f = entidadesReg.get(id);
        if (!f) continue;
        registrarAlvoEscopo({
          tipo: 'frente',
          id: f.id,
          key: f.titulo,
          titulo: f.titulo,
          frenteId: f.id,
          frenteTitulo: f.titulo,
          caminhoDir: f.caminho || f.titulo,
        }, f.apelidos || []);
      }

      for (const e of entidadesReg.values()) {
        if (e.tipo === 'nota' || e.tipo === 'pessoa') continue;
        if (raizSet.has(e.id)) continue;
        const frente = acharFrenteRaiz(e.id);
        const pai = paiDe.get(e.id);
        const ehNucleo = e.tipo === 'frente' && pai && raizSet.has(pai);
        const ehProjeto = e.tipo === 'projeto';
        if (!ehProjeto && !ehNucleo) continue;

        const key = frente ? `${frente.titulo}/${e.titulo}` : e.titulo;
        registrarAlvoEscopo({
          tipo: 'escopo',
          id: e.id,
          key,
          titulo: e.titulo,
          frenteId: frente?.id || e.id,
          frenteTitulo: frente?.titulo || e.titulo,
          caminhoDir: e.caminho || key,
        }, e.apelidos || []);
      }

      // Subfrentes mais fundas (frente dentro de subfrente ou de projeto, comum num vault migrado) também são escopo:
      // sem isso escopo() e anotar() nelas caíam noutra entidade de nome parecido. Não tomam apelido de quem está acima.
      for (const e of entidadesReg.values()) {
        if (e.tipo !== 'frente' || escoposPorId.has(e.id) || !paiDe.has(e.id)) continue;
        const titulos = [];
        for (let cur = e.id, n = 0; cur && n < 20; cur = paiDe.get(cur), n++) titulos.unshift(entidadesReg.get(cur)?.titulo || cur);
        const frente = acharFrenteRaiz(e.id);
        registrarAlvoEscopo({
          tipo: 'escopo',
          profundo: true,
          id: e.id,
          key: titulos.join('/'),
          titulo: e.titulo,
          frenteId: frente?.id || e.id,
          frenteTitulo: frente?.titulo || e.titulo,
          caminhoDir: e.caminho || titulos.join('/'),
        }, e.apelidos || []);
      }

      // Mescla sidecar .bedrock/identidades-meta.json (resiliência de sameAs e papeis mesmo com versões antigas do app)
      const pMetaId = join(pasta, '.bedrock', 'identidades-meta.json');
      if (existsSync(pMetaId)) {
        try {
          const metaId = JSON.parse(lerTextoSeguro(pMetaId));
          for (const [eid, m] of Object.entries(metaId || {})) {
            const e = entidadesReg.get(eid);
            if (!e || !m) continue;
            if ((!Array.isArray(e.sameAs) || !e.sameAs.length) && Array.isArray(m.sameAs)) e.sameAs = m.sameAs;
            if ((!e.papeis || !Object.keys(e.papeis).length) && m.papeis && typeof m.papeis === 'object') e.papeis = m.papeis;
            if (e.papeis && typeof e.papeis === 'object') {
              if (!paisDe.has(eid)) paisDe.set(eid, new Set());
              for (const ctxId of Object.keys(e.papeis)) {
                if (entidadesReg.has(ctxId)) paisDe.get(eid).add(ctxId);
              }
            }
          }
        } catch { /* ignora sidecar inválido */ }
      }

      // Constrói índices de identidade canônica (sameAs + apelidos inequívocos vs ambíguos de pessoas)
      const porTermoPessoa = new Map(); // normTermo -> { termo, pessoas: Map<id, ent> }
      const addTermoPessoa = (raw, ent, minLen = 2) => {
        const limpo = String(raw || '').trim();
        const k = norm(limpo);
        if (!k || k.length < minLen) return;
        if (!porTermoPessoa.has(k)) porTermoPessoa.set(k, { termo: limpo, pessoas: new Map() });
        porTermoPessoa.get(k).pessoas.set(ent.id, ent);
      };
      for (const e of entidadesReg.values()) {
        if (Array.isArray(e.sameAs)) {
          for (const s of e.sameAs) {
            const ns = norm(s);
            if (ns) sameAsMap.set(ns, e.id);
          }
        }
        if (e.tipo === 'pessoa') {
          const partesTit = String(e.titulo || '').replace(/\([^)]*\)/g, '').trim().split(/\s+/).filter(p => !/^(prof\.?|dr\.?|dra\.?|eng\.?)$/i.test(p));
          if (partesTit[0] && partesTit[0].length >= 3) addTermoPessoa(partesTit[0], e, 3);
          for (const ap of e.apelidos || []) addTermoPessoa(ap, e, 2);
        }
      }
      for (const [k, grupo] of porTermoPessoa.entries()) {
        const lista = [...grupo.pessoas.values()];
        if (lista.length === 1) {
          apelidoUnicoPessoa.set(k, lista[0].id);
        } else if (lista.length >= 2) {
          nomesAmbiguosPessoa.set(k, { termo: grupo.termo, pessoas: lista });
        }
      }

      // Garante Entrada sempre disponível
      if (!escoposPorId.has('entrada')) {
        registrarAlvoEscopo({
          tipo: 'frente',
          id: 'entrada',
          key: 'Entrada',
          titulo: 'Entrada',
          frenteId: 'entrada',
          frenteTitulo: 'Entrada',
          caminhoDir: 'Entrada',
        }, ['inbox', 'entrada']);
      }
    } catch { /* ignora erro de parse transitório */ }
  }

  function acharFrenteRaiz(entId) {
    let cur = entId;
    const vistos = new Set();
    while (cur && !vistos.has(cur)) {
      vistos.add(cur);
      if (raizSet.has(cur)) return entidadesReg.get(cur) || null;
      cur = paiDe.get(cur);
    }
    return null;
  }

  function resolverContextoEntidade(relPath, fm) {
    if (!temRegistro) {
      const esc = escopoDe(relPath);
      const frente = esc.split('/')[0];
      return {
        entNota: null,
        escopo: esc,
        escopoId: norm(esc),
        frenteId: norm(frente),
        frenteTitulo: frente,
        caminhoDir: dirname(relPath) === '.' ? '' : dirname(relPath),
      };
    }

    // 1. Tenta localizar a entidade da própria nota/pessoa
    let entNota = (fm.id && entidadesReg.get(fm.id)) || entPorCaminho.get(normCaminho(relPath)) || null;

    // 2. Caso Entrada/ (sempre fora de raizFrentes no Bedrock)
    if (norm(relPath.split('/')[0]) === 'entrada') {
      return {
        entNota,
        escopo: 'Entrada',
        escopoId: 'entrada',
        frenteId: 'entrada',
        frenteTitulo: 'Entrada',
        caminhoDir: 'Entrada',
      };
    }

    // 3. Se não estiver cadastrada diretamente (ex.: nota recém-criada antes do app reconciliar), sobe pelas pastas
    let ancorId = entNota?.id || null;
    if (!ancorId) {
      const partes = relPath.split('/').slice(0, -1);
      for (let i = partes.length; i >= 1; i--) {
        const pref = normCaminho(partes.slice(0, i).join('/'));
        const achada = entPorCaminho.get(pref);
        if (achada) {
          ancorId = achada.id;
          break;
        }
      }
    }

    if (!ancorId) {
      const esc = escopoDe(relPath);
      const frente = esc.split('/')[0];
      return {
        entNota,
        escopo: esc,
        escopoId: norm(esc),
        frenteId: norm(frente),
        frenteTitulo: frente,
        caminhoDir: dirname(relPath) === '.' ? '' : dirname(relPath),
      };
    }

    // 4. Sobe na árvore para achar frente raiz, projeto mais próximo ou núcleo (filho direto da frente raiz)
    let frenteRaiz = null;
    let projetoAnc = null;
    let nucleoAnc = null;
    let cur = ancorId;
    const vistos = new Set();
    while (cur && !vistos.has(cur)) {
      vistos.add(cur);
      const e = entidadesReg.get(cur);
      if (!e) break;
      if (!projetoAnc && e.tipo === 'projeto') projetoAnc = e;
      const pai = paiDe.get(cur);
      if (!nucleoAnc && e.tipo === 'frente' && pai && raizSet.has(pai)) nucleoAnc = e;
      if (raizSet.has(cur)) {
        frenteRaiz = e;
        break;
      }
      cur = pai;
    }

    const escEnt = projetoAnc || nucleoAnc || frenteRaiz || entidadesReg.get(ancorId);
    const frenteTitulo = frenteRaiz?.titulo || escEnt.titulo;
    const frenteId = frenteRaiz?.id || escEnt.id;
    const escopo = (frenteRaiz && escEnt.id !== frenteRaiz.id)
      ? `${frenteRaiz.titulo}/${escEnt.titulo}`
      : escEnt.titulo;

    return {
      entNota,
      escopo,
      escopoId: escEnt.id,
      frenteId,
      frenteTitulo,
      caminhoDir: escEnt.caminho || dirname(relPath),
    };
  }

  let porId = new Map();
  let porTitulo = new Map();
  let backlinks = new Map();
  let listaBlocos = [];
  let matrizVetores = new Int8Array(0);

  function religarERemontarMatriz() {
    porId = new Map();
    porTitulo = new Map();
    backlinks = new Map();
    const apContagem = new Map();
    for (const [c, n] of notas) {
      if (n.id) porId.set(norm(n.id), c);
      porTitulo.set(norm(n.titulo), c);
      if (n.tipoEntidade === 'pessoa') {
        const aps = Array.isArray(n.fm?.apelidos) ? n.fm.apelidos : n.fm?.apelidos ? [n.fm.apelidos] : [];
        for (const ap of aps) {
          const k = norm(ap);
          if (!k || k.length < 2) continue;
          if (!apContagem.has(k)) apContagem.set(k, new Set());
          apContagem.get(k).add(n.id);
        }
      }
      if (!escoposPorId.has(n.escopoId)) {
        registrarAlvoEscopo({
          tipo: n.escopoId === n.frenteId ? 'frente' : 'escopo',
          id: n.escopoId,
          key: n.escopo,
          titulo: n.escopo.split('/').pop(),
          frenteId: n.frenteId,
          frenteTitulo: n.frenteTitulo,
          caminhoDir: n.caminhoDir,
        });
      }
    }
    for (const [k, ids] of apContagem.entries()) {
      if (ids.size === 1 && !nomesAmbiguosPessoa.has(k)) {
        apelidoUnicoPessoa.set(k, [...ids][0]);
      }
    }
    const resolvidos = new Map(); // o mesmo link aparece em muitas notas, e nada muda durante esta passada
    for (const [c, n] of notas) {
      n.linksResolvidos = [];
      for (const raw of n.links) {
        if (!resolvidos.has(raw)) resolvidos.set(raw, resolverAlvo(raw));
        const alvo = resolvidos.get(raw);
        if (alvo && alvo !== c) {
          n.linksResolvidos.push(alvo);
          if (!backlinks.has(alvo)) backlinks.set(alvo, new Set());
          backlinks.get(alvo).add(c);
        }
      }
    }
    listaBlocos = [...blocosMap.values()];
    if (usarVetores && dimVec > 0) {
      matrizVetores = new Int8Array(listaBlocos.length * dimVec);
      for (let i = 0; i < listaBlocos.length; i++) {
        const v = vetoresCache.get(listaBlocos[i].hash);
        if (v) matrizVetores.set(v, i * dimVec);
      }
    }
  }

  // Os caminhos já normalizados, na ordem de notas, refeitos só quando uma nota entra ou sai: normalizar todos a cada link
  // custava links x notas (1,7 s por anotar numa base de 500 notas).
  const normDe = new Map(); // caminho -> { inteiro, nome }
  let caminhosNorm = null;
  function listaCaminhos() {
    if (caminhosNorm) return caminhosNorm;
    const lista = [], porInteiro = new Map();
    for (const c of notas.keys()) {
      let n = normDe.get(c);
      if (!n) normDe.set(c, n = { c, inteiro: norm(c.replace(/\.md$/i, '')), nome: norm(basename(c, '.md')) });
      lista.push(n);
      if (!porInteiro.has(n.inteiro)) porInteiro.set(n.inteiro, c);
    }
    return (caminhosNorm = { lista, porInteiro });
  }

  function resolverAlvo(nome) {
    const limpo = String(nome ?? '').replace(/^[\\/]+/, '').replace(/\\/g, '/').trim();
    if (!limpo) return null;
    if (notas.has(limpo)) return limpo;
    if (notas.has(limpo + '.md')) return limpo + '.md';
    const nLimpo = norm(limpo.replace(/\.md$/i, ''));
    const { lista, porInteiro } = listaCaminhos();
    if (porInteiro.has(nLimpo)) return porInteiro.get(nLimpo);
    const base = norm(basename(limpo, '.md'));
    const nSlug = nLimpo.replace(/\s+/g, '-');
    if (porId.has(nLimpo)) return porId.get(nLimpo);
    if (porId.has(nSlug)) return porId.get(nSlug);
    if (porId.has(base)) return porId.get(base);
    if (porTitulo.has(base)) return porTitulo.get(base);
    const idSameAs = sameAsMap.get(nLimpo) || sameAsMap.get(nSlug) || sameAsMap.get(base) || apelidoUnicoPessoa.get(nLimpo) || apelidoUnicoPessoa.get(base);
    if (idSameAs && porId.has(norm(idSameAs))) return porId.get(norm(idSameAs));
    for (const n of lista) if (n.inteiro.endsWith(nLimpo)) return n.c;
    if (base.length >= 4) for (const n of lista) if (n.nome.includes(base)) return n.c;
    return null;
  }

  function indexarNotaMemoria(relPath) {
    const abs = join(pasta, relPath);
    const antiga = notas.get(relPath);
    if (antiga) {
      for (const r of antiga.linhasFts) delFts.run(r);
      for (const b of antiga.blocos) blocosMap.delete(b.id);
      notas.delete(relPath);
      caminhosNorm = null;
    }
    if (!existsSync(abs) || ehArquivoIndice(relPath)) return [];
    try {
      if (!statSync(abs).isFile()) return [];
    } catch { return []; }

    let texto;
    try {
      texto = lerTextoSeguro(abs);
    } catch { return []; }

    const lida = parsearNota(texto);
    const { fm } = lida;
    let { corpo } = lida;
    // A vista gerada do Registro entra no índice só com as vigentes, lidas do estado: a busca nunca devolve o que deixou de valer.
    if (fm.gerado && fm.entidade) {
      const arqEst = join(pasta, '.bedrock', 'estado', `${slugEstado(fm.entidade)}.json`);
      try { if (existsSync(arqEst)) corpo = registroVigentes(JSON.parse(lerTextoSeguro(arqEst))); } catch { /* fica o corpo do arquivo */ }
    }
    const ctx = resolverContextoEntidade(relPath, fm);
    const entNota = ctx.entNota;
    const titulo = fm.titulo || entNota?.titulo || basename(relPath, '.md');
    const apelidosEnt = [
      ...(entNota?.apelidos || []),
      ...(entNota?.cargo ? [entNota.cargo] : []),
    ];
    const entidade = fm.entidade || fm.projeto || ctx.escopo;
    const vigencia = detectarVigencia(relPath, titulo, fm, corpo);
    const resumo = extrairResumo(fm, corpo) || entNota?.resumo || '';
    const id = fm.id || entNota?.id || norm(relPath.replace(/\.md$/i, '')).replace(/[^a-z0-9/_.-]+/g, '-');
    // Fallback de same_as / apelidos vindos do frontmatter (garante resiliência mesmo se uma versão antiga do app regravar entidades.json)
    const fmSameAs = Array.isArray(fm.same_as) ? fm.same_as : fm.same_as ? [fm.same_as] : [];
    for (const s of fmSameAs) {
      const ns = norm(s);
      if (ns && !sameAsMap.has(ns)) sameAsMap.set(ns, id);
    }
    const links = extrairLinks(corpo);
    const blocos = fatiarEmBlocos(relPath, titulo, entidade, fm, corpo, apelidosEnt);
    // Nota cronológica (duas ou mais seções com data no título): a mais recente pesa mais na busca e vem junto de um trecho antigo.
    const datadas = [...new Set(blocos.map(b => b.secaoData).filter(Boolean))];
    const secaoRecente = datadas.length >= 2
      ? secaoMaisRecente(datadas.map(t => ({ titulo: t })), String(fm.atualizado || fm.data || hojeIso()).slice(0, 4)).titulo
      : '';

    const todosApelidos = [
      ...(Array.isArray(fm.apelidos) ? fm.apelidos : fm.apelidos ? [fm.apelidos] : []),
      ...apelidosEnt,
    ].join(' ');
    const apelidosFts = textoParaFts(todosApelidos);
    const tituloFts = textoParaFts(titulo);
    const linhasFts = [];
    for (const b of blocos) {
      blocosMap.set(b.id, b);
      const apBloco = (b.zona === 'hoje' || b.ord === 0) ? apelidosFts : '';
      linhasFts.push(insFts.run(b.id, relPath, entidade, tituloFts, apBloco, textoParaFts(b.secao), textoParaFts(b.texto)).lastInsertRowid);
    }

    const nota = {
      caminho: relPath,
      id,
      titulo,
      tipoEntidade: entNota?.tipo || fm.tipo || 'nota',
      cargo: entNota?.cargo || '',
      entidade,
      escopo: ctx.escopo,
      escopoId: ctx.escopoId,
      frenteId: ctx.frenteId,
      frenteTitulo: ctx.frenteTitulo,
      caminhoDir: ctx.caminhoDir,
      fm,
      corpo,
      texto,
      resumo,
      avisoPreambulo: extrairAvisoPreambulo(corpo),
      vigencia,
      substituidaPor: fm.substituida_por || '',
      data: fm.atualizado || fm.data || '',
      tokens: estimarTokens(texto),
      links,
      linksResolvidos: [],
      blocos,
      linhasFts,
      secaoRecente,
    };
    notas.set(relPath, nota);
    caminhosNorm = null;
    return blocos;
  }

  const emCurso = new Set(); // hashes sendo calculados: a escrita e o vigia não calculam o mesmo bloco duas vezes
  async function garantirVetores(blocos) {
    if (!usarVetores) return 0;
    const faltam = [];
    const vistos = new Set();
    for (const b of blocos) {
      if (!vetoresCache.has(b.hash) && !vistos.has(b.hash) && !emCurso.has(b.hash)) {
        vistos.add(b.hash);
        faltam.push(b);
      }
    }
    if (!faltam.length) return 0;
    for (const h of vistos) emCurso.add(h);
    try {
      let ultimoSave = 0;
      const { dim } = await sem.embedPassagens(faltam.map(b => b.textoIdx), {
        onLote: ({ feitos, total, dim: d, fatia }) => {
          dimVec = d;
          for (const { idx, vec } of fatia) vetoresCache.set(faltam[idx].hash, vec);
          if (total >= 120 && (feitos - ultimoSave >= 250 || feitos === total)) {
            ultimoSave = feitos;
            salvarCacheVetores();
            console.error(`[bedrock-mcp] embeddings: ${feitos}/${total} blocos`);
          }
        },
      });
      dimVec = dim;
      salvarCacheVetores();
      return faltam.length;
    } finally {
      for (const h of vistos) emCurso.delete(h);
    }
  }

  // Renomear ou mover uma frente muda o cabeçalho de todos os blocos dela, e recalcular milhares de vetores na CPU leva minutos
  // (o cliente desistia com "fetch failed"). No daemon eles saem em segundo plano: a escrita responde na hora e a busca
  // usa o FTS nesses blocos até os vetores ficarem prontos.
  async function vetorizar(blocos) {
    const feito = garantirVetores(blocos).then(n => {
      if (n) religarERemontarMatriz();
      return n;
    });
    if (!vetoresEmSegundoPlano) return feito;
    feito.catch(e => console.error('[bedrock-mcp] erro ao calcular vetores em segundo plano:', e?.message || e));
    return 0;
  }

  function listarArquivosMd() {
    const todos = [];
    (function andar(dir) {
      for (const item of readdirSync(dir)) {
        if (item.startsWith('.') || item === 'node_modules') continue;
        const p = join(dir, item);
        let st;
        try { st = statSync(p); } catch { continue; }
        if (st.isDirectory()) andar(p);
        else if (item.endsWith('.md')) todos.push(relative(pasta, p).split(sep).join('/'));
      }
    })(pasta);
    return todos.sort();
  }

  // Carga inicial
  const t0 = performance.now();
  carregarEntidades();
  for (const j of unificarEstados(pasta, [...entidadesReg.values()])) console.error(`[bedrock-mcp] estado juntado: ${j.de} -> ${j.para}`);
  const todosBlocos = [];
  for (const c of listarArquivosMd()) todosBlocos.push(...indexarNotaMemoria(c));
  let novosEmb = 0;
  let indexandoVetores = false;
  if (vetoresEmSegundoPlano && usarVetores) {
    religarERemontarMatriz();
    const faltam = todosBlocos.filter(b => !vetoresCache.has(b.hash));
    if (faltam.length > 0) {
      indexandoVetores = true;
      garantirVetores(faltam)
        .then(n => {
          novosEmb = n;
          religarERemontarMatriz();
        })
        .catch(e => console.error('[bedrock-mcp] erro ao indexar vetores em segundo plano:', e?.message || e))
        .finally(() => { indexandoVetores = false; });
    }
  } else {
    novosEmb = await garantirVetores(todosBlocos);
    religarERemontarMatriz();
  }
  const msCarga = Math.round(performance.now() - t0);

  // Watcher incremental com debounce (acompanha .md E .bedrock/entidades.json)
  let watcher = null;
  let filaReindex = new Set();
  let recarregarEntidadesPendente = false;
  let timerWatcher = null;

  async function drenarWatcher() {
    timerWatcher = null;
    const mudouReg = recarregarEntidadesPendente;
    const arqs = [...filaReindex];
    recarregarEntidadesPendente = false;
    filaReindex.clear();

    try {
      if (mudouReg) {
        carregarEntidades();
        const atuais = new Set(listarArquivosMd());
        // Remove notas apagadas
        for (const c of [...notas.keys()]) {
          if (!atuais.has(c)) indexarNotaMemoria(c);
        }
        const novos = [];
        for (const c of atuais) novos.push(...indexarNotaMemoria(c));
        await vetorizar(novos);
        religarERemontarMatriz();
        return;
      }
      const novos = [];
      for (const rel of arqs) novos.push(...indexarNotaMemoria(rel));
      if (novos.length) await vetorizar(novos);
      religarERemontarMatriz();
    } catch (e) {
      console.error('[bedrock-mcp] erro no watcher:', e?.message || e);
    }
  }

  if (vigiar) {
    try {
      watcher = watch(pasta, { recursive: true }, (_, arq) => {
        if (!arq) return;
        const rel = String(arq).split(sep).join('/');
        if (rel === '.bedrock/entidades.json') {
          recarregarEntidadesPendente = true;
        } else if (rel.endsWith('.md') && !rel.split('/').some(p => p.startsWith('.'))) {
          filaReindex.add(rel);
        } else {
          return;
        }
        clearTimeout(timerWatcher);
        timerWatcher = setTimeout(drenarWatcher, 200);
        timerWatcher.unref?.();
      });
    } catch { /* sem vigia */ }
  }

  // Quem trocou arquivos por fora do motor (a sincronia da nuvem) pede a releitura na hora, sem esperar o vigia.
  async function reler(arquivos) {
    for (const rel of arquivos) {
      if (rel === '.bedrock/entidades.json') recarregarEntidadesPendente = true;
      else if (rel.endsWith('.md') && !rel.split('/').some(p => p.startsWith('.'))) filaReindex.add(rel);
    }
    clearTimeout(timerWatcher);
    await drenarWatcher();
  }

  // ---------- Helpers de escopo hierárquico (inclui atalhos cross-scope) ----------
  function entidadeAlcancavelNoEscopo(entId, alvo) {
    if (!entId || !alvo) return false;
    const pais = paisDe.get(entId);
    if (!pais || !pais.size) return false;
    const fila = [...pais];
    const vistos = new Set([entId]);
    while (fila.length) {
      const cur = fila.shift();
      if (vistos.has(cur)) continue;
      vistos.add(cur);
      if (cur === alvo.id) return true;
      const pCan = paiDe.get(cur);
      if (pCan && !vistos.has(pCan)) fila.push(pCan);
    }
    return false;
  }

  function notaPertenceAlvo(nota, alvo) {
    if (!nota || !alvo) return true;
    if (alvo.tipo === 'frente') {
      if (nota.frenteId === alvo.id || nota.escopoId === alvo.id || norm(nota.escopo) === norm(alvo.key) || norm(nota.escopo).startsWith(norm(alvo.key) + '/')) {
        return true;
      }
      return entidadeAlcancavelNoEscopo(nota.id, alvo);
    }
    if (nota.escopoId === alvo.id || norm(nota.escopo) === norm(alvo.key)) return true;
    return entidadeAlcancavelNoEscopo(nota.id, alvo);
  }

  function resolverEscopo(nomeOuPergunta, ehFiltroExplicito = false) {
    if (!nomeOuPergunta) return null;
    const nq = norm(nomeOuPergunta).trim();
    if (!nq) return null;

    if (ehFiltroExplicito) {
      if (alvosEscopo.has(nq)) return alvosEscopo.get(nq);
      // Match exato no sufixo após '/'
      for (const alvo of escoposPorId.values()) {
        if (norm(alvo.titulo) === nq || norm(alvo.id) === nq || norm(alvo.key) === nq) return alvo;
      }
      // Substring por apelido/título/caminho (prefere match mais curto/específico)
      const cands = [];
      for (const [alias, alvo] of alvosEscopo.entries()) {
        if (alias.includes(nq) || (nq.length >= 4 && nq.includes(alias) && alias.length >= 4)) {
          cands.push({ alvo, diff: Math.abs(alias.length - nq.length) });
        }
      }
      cands.sort((a, b) => a.diff - b.diff);
      return cands[0]?.alvo || null;
    }

    // Detecção automática na pergunta: apenas apelidos/títulos inequívocos em fronteira de palavra
    let melhor = null;
    let melhorLen = 0;
    for (const [alias, alvo] of alvosEscopo.entries()) {
      if (alvo.profundo || alias.length < 3 || alias === 'nota' || alias === 'dados') continue;
      if (alias.length < 4 && !apelidosExplicitos.has(alias)) continue;
      const rx = new RegExp(`(^|[^a-z0-9])${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`);
      if (rx.test(nq) && alias.length > melhorLen) {
        melhor = alvo;
        melhorLen = alias.length;
      }
    }
    return melhor;
  }

  // Lê o estado da entidade (.bedrock/estado/<slugEstado(id)>.json), se existir. Aceita o id ou o prefixo de uma afirmação.
  function lerEstadoJson(alvoOuId) {
    if (!alvoOuId) return null;
    const slug = slugEstado(typeof alvoOuId === 'string' ? alvoOuId : alvoOuId.id);
    const p = join(pasta, '.bedrock', 'estado', `${slug}.json`);
    if (!slug || !existsSync(p)) return null;
    try { return JSON.parse(lerTextoSeguro(p)); } catch { return null; }
  }

  // Registros vigentes de todos os estados já com os radicais, relidos só quando o arquivo muda (mtime e tamanho): a busca não retokeniza ~800 textos.
  const TIPOS_ESTADO = [['decisoes', 'decisão'], ['emAberto', 'em aberto'], ['agora', 'fato']];
  const registrosCache = new Map();
  function registrosGlobais() {
    const dir = join(pasta, '.bedrock', 'estado');
    let arqs = [];
    try { arqs = readdirSync(dir).filter(f => f.endsWith('.json')); } catch { return []; }
    const out = [];
    for (const f of arqs) {
      let st;
      try { st = statSync(join(dir, f)); } catch { continue; }
      if (!st.isFile()) continue;
      let c = registrosCache.get(f);
      if (!c || c.mt !== st.mtimeMs || c.sz !== st.size) {
        let est = null;
        try { est = JSON.parse(lerTextoSeguro(join(dir, f))); } catch { /* estado ilegível: sem registros */ }
        c = { mt: st.mtimeMs, sz: st.size, slug: f.slice(0, -5), est, itens: [] };
        if (est) for (const [campo, tipo] of TIPOS_ESTADO) for (const d of est[campo] || []) {
          if (d.validaAte || !d.texto) continue;
          c.itens.push({ d, tipo, chave: norm(d.texto).replace(/\s+/g, ' ').slice(0, 50), stems: stemsDe(d.texto) });
        }
        registrosCache.set(f, c);
      }
      out.push(c);
    }
    return out;
  }

  // ---------- Fonte: de onde veio o trecho ----------
  // Cada vault importado deixa um manifesto em .bedrock/migracao/<slug>.json (o antigo, sem prefixo, em .bedrock/migracao.json):
  // origem (pasta do vault), prefixo (pasta da base onde ele entrou) e arquivos (o que a importação gravou). Relido só quando muda.
  const manifestosCache = new Map();
  function vaultsImportados() {
    const dir = join(pasta, '.bedrock', 'migracao');
    const arqs = [join(pasta, '.bedrock', 'migracao.json')];
    try { arqs.push(...readdirSync(dir).filter(f => f.endsWith('.json')).map(f => join(dir, f))); } catch { /* nenhum vault importado */ }
    const vaults = [];
    for (const f of arqs) {
      try {
        const st = statSync(f);
        let c = manifestosCache.get(f);
        if (c?.mtime !== st.mtimeMs || c.tam !== st.size) {
          const j = JSON.parse(lerTextoSeguro(f));
          const nome = String(j.origem || '').split(/[\\/]/).filter(Boolean).pop() || '';
          c = { mtime: st.mtimeMs, tam: st.size, vault: nome, prefixo: j.prefixo ? String(j.prefixo) : '', arquivos: j.arquivos && typeof j.arquivos === 'object' ? j.arquivos : {} };
          manifestosCache.set(f, c);
        }
        if (c.vault) vaults.push(c);
      } catch { /* manifesto ausente ou ilegível: sem link do vault */ }
    }
    return vaults;
  }

  // O caminho da nota no Bedrock com a seção (`caminho#secao`) e, se ela veio de um vault do Obsidian, o arquivo original e o link
  // que o abre na seção. `soNota`: o caminho tem de estar entre os arquivos gravados pela importação (uma nota nativa criada depois
  // na mesma pasta não tem original); as afirmações da migração apontam para o ESTADO-ATUAL.md do vault, que não é nota importada.
  // shortcut: nota movida de pasta depois de importada perde o link; trocar por um mapa id -> arquivo original no manifesto.
  function fonteDe(caminho, { secao = '', bloco = '', soNota = true } = {}) {
    const ancora = secao || bloco;
    const f = { caminho: ancora ? `${caminho}#${ancora}` : caminho, nota: caminho, secao: secao || '' };
    if (bloco) f.bloco = bloco;
    for (const m of vaultsImportados()) {
      const gravado = Object.hasOwn(m.arquivos, caminho);
      let arquivo = null;
      if (m.prefixo) { if (caminho.startsWith(`${m.prefixo}/`) && (gravado || !soNota)) arquivo = caminho.slice(m.prefixo.length + 1); }
      else if (gravado && !caminho.startsWith('Entrada/') && !caminho.startsWith('.bedrock/')) arquivo = caminho; // Entrada/ recebe arquivos da raiz do vault: o caminho original não é este
      if (!arquivo) continue;
      const file = encodeURIComponent(secao ? `${arquivo}#${secao}` : arquivo);
      f.original = { vault: m.vault, arquivo, link: `obsidian://open?vault=${encodeURIComponent(m.vault)}&file=${file}` };
      break;
    }
    return f;
  }
  // Afirmação do estado: a fonte que ela guarda (migração, Porteiro) ou, sem ela, o próprio arquivo de estado onde mora.
  const fonteDeAfirmacao = (a, entId) => a.fonte?.caminho
    ? fonteDe(a.fonte.caminho, { bloco: a.fonte.bloco, soNota: false })
    : { caminho: `.bedrock/estado/${slugEstado(entId)}.json#${a.id}`, nota: `.bedrock/estado/${slugEstado(entId)}.json`, secao: '', bloco: a.id };
  const linhaFonte = f => `fonte: ${f.caminho}${f.original ? ` | obsidian: ${f.original.link}` : ''}`;
  // No texto só entra a fonte que a afirmação registrou: sem ela, o "fonte" é o arquivo de estado, que não ajuda a conferir nada.
  const linhaFonteAfirmacao = (a, entId) => (a.fonte?.caminho ? linhaFonte(fonteDeAfirmacao(a, entId)) : '');

  function corDaEntidade(id) {
    let cur = id;
    const vistos = new Set();
    while (cur && !vistos.has(cur)) {
      vistos.add(cur);
      const e = entidadesReg.get(cur);
      if (e?.cor) return e.cor;
      cur = paiDe.get(cur);
    }
    return 'roxo';
  }

  // ---------- Operação 0: Mapa Raiz (hierárquico e enxuto + dados estruturados) ----------
  function mapaRaizEstruturado() {
    if (!temRegistro) {
      const porEsc = new Map();
      for (const n of notas.values()) {
        const st = porEsc.get(n.escopo) || { total: 0, arquivadas: 0 };
        st.total++;
        if (n.vigencia === 'arquivada') st.arquivadas++;
        porEsc.set(n.escopo, st);
      }
      const frentes = [...porEsc.entries()]
        .sort((a, b) => b[1].total - a[1].total)
        .map(([esc, st]) => ({
          id: norm(esc),
          key: esc,
          titulo: esc,
          cor: 'azul',
          frase: '',
          total: st.total,
          diretas: st.total,
          subs: [],
        }));
      return { vista: 'orientar', frentes };
    }

    const porFrente = new Map();
    for (const n of notas.values()) {
      if (!porFrente.has(n.frenteId)) {
        const entF = entidadesReg.get(n.frenteId);
        porFrente.set(n.frenteId, {
          id: n.frenteId,
          key: n.frenteTitulo,
          titulo: n.frenteTitulo,
          cor: entF?.cor || (n.frenteId === 'entrada' ? 'ocre' : 'roxo'),
          frase: entF?.frase || '',
          total: 0,
          diretas: 0,
          ultima: String(entF?.mudouEm || '').slice(0, 10),
          subMap: new Map(),
        });
      }
      const f = porFrente.get(n.frenteId);
      f.total++;
      if ((n.data || '') > f.ultima) f.ultima = n.data;
      if (n.escopoId === n.frenteId) {
        f.diretas++;
      } else {
        const subTit = n.escopo.includes('/') ? n.escopo.split('/').slice(1).join('/') : n.escopo;
        if (!f.subMap.has(n.escopoId)) {
          const entS = entidadesReg.get(n.escopoId);
          f.subMap.set(n.escopoId, {
            id: n.escopoId,
            key: n.escopo,
            titulo: subTit,
            tipo: entS?.tipo || 'projeto',
            cor: entS?.cor || f.cor,
            total: 0,
            ultima: String(entS?.mudouEm || '').slice(0, 10),
          });
        }
        const sub = f.subMap.get(n.escopoId);
        sub.total++;
        if ((n.data || '') > sub.ultima) sub.ultima = n.data;
      }
    }

    const ordem = [...raizFrentes, 'entrada', ...[...porFrente.keys()].filter(k => !raizSet.has(k) && k !== 'entrada')];
    const frentes = [];
    for (const fid of ordem) {
      const f = porFrente.get(fid);
      if (!f || f.total === 0) continue;
      frentes.push({
        id: f.id,
        key: f.key,
        titulo: f.titulo,
        cor: f.cor,
        frase: f.frase,
        total: f.total,
        diretas: f.diretas,
        ultima: f.ultima,
        subs: [...f.subMap.values()].sort((a, b) => b.total - a.total),
      });
    }
    return { vista: 'orientar', frentes };
  }

  function mapaRaiz() {
    const est = mapaRaizEstruturado();
    if (!temRegistro) {
      const linhas = est.frentes.map(f => `- ${f.titulo} (${f.total} ${f.total === 1 ? 'nota' : 'notas'})`);
      return `Base Bedrock (${notas.size} notas, ${listaBlocos.length} blocos). Domínios:\n${linhas.join('\n')}`;
    }
    const linhas = est.frentes.map(f => {
      const subs = f.subs.map(s => `${s.titulo} (${s.total})`);
      const detalhe = subs.length
        ? `: ${f.diretas ? `${f.diretas} diretas; ` : ''}${subs.join(', ')}`
        : '';
      return `- ${f.titulo} (${f.total} ${f.total === 1 ? 'nota' : 'notas'})${detalhe}`;
    });
    return `Base Bedrock (${notas.size} notas, ${listaBlocos.length} blocos). Frentes e projetos:\n${linhas.join('\n')}`;
  }

  // ---------- Operação 1: buscar() ----------
  async function buscar(pergunta, {
    escopo = null,
    incluirArquivadas = true,
    orcamento = 8000, // só válvula de segurança: 5 selecionados + até 11 extras + registros inteiros cabem com folga
    topK = 5,
    modo = 'hibrido', // 'fts' | 'hibrido' | 'hibrido-gated' | 'hibrido-rerank'
  } = {}) {
    const t0 = performance.now();
    let msFts = 0, msVec = 0, msRerank = 0;
    let usouRerank = false;
    const escopoExplicito = Boolean(escopo);
    const escopoAlvo = escopo ? resolverEscopo(escopo, true) : resolverEscopo(pergunta, false);
    const passaEscopo = caminho => !escopoExplicito || !escopoAlvo || notaPertenceAlvo(notas.get(caminho), escopoAlvo);
    const noEscopoAlvo = caminho => Boolean(escopoAlvo && notaPertenceAlvo(notas.get(caminho), escopoAlvo));

    const rrf = new Map();
    const addRrf = (id, rank, peso = 1) => rrf.set(id, (rrf.get(id) ?? 0) + peso / (50 + rank));

    // 1A. Sinal Lexical (FTS5 em blocos com stemmer PT-BR)
    const tFts = performance.now();
    const termos = extrairTermos(pergunta);
    const ftsHits = [];
    if (termos.length) {
      const montarExpr = op => termos.map(t => {
        const st = stemPt(t);
        const limpo = t.replace(/[^a-z0-9]/g, '');
        if (!limpo) return null;
        if (st !== limpo && st.length >= 4) return `("${limpo}" OR "${st}"*)`;
        return limpo.length >= 5 ? `"${limpo}"*` : `"${limpo}"`;
      }).filter(Boolean).join(` ${op} `);

      const exprAnd = montarExpr('AND');
      const exprOr = montarExpr('OR');
      let rows = [];
      try { if (exprAnd) rows = qFts.all(exprAnd, 40); } catch { /* sintaxe */ }
      if (rows.length < 20 && exprOr && termos.length > 1) {
        try {
          const vistos = new Set(rows.map(r => r.bloco_id));
          for (const r of qFts.all(exprOr, 60)) {
            if (!vistos.has(r.bloco_id)) rows.push(r);
          }
        } catch { /* sintaxe */ }
      }
      rows.forEach((r, i) => {
        const b = blocosMap.get(r.bloco_id);
        if (!b || !passaEscopo(b.caminho)) return;
        if (!incluirArquivadas && b.vigencia === 'arquivada') return;
        ftsHits.push({ id: b.id, score: r.score });
        addRrf(b.id, i, noEscopoAlvo(b.caminho) ? 1.55 : 1.30);
      });
    }
    msFts = performance.now() - tFts;

    // 1B. Sinal Semântico Denso (cosseno exato em vetores int8)
    const tVec = performance.now();
    let qVec = null;
    const densoScores = new Map();
    const ordemDenso = [];
    if (usarVetores && modo !== 'fts' && dimVec > 0 && listaBlocos.length > 0) {
      qVec = await sem.embedConsulta(pergunta);
      const scored = [];
      for (let i = 0; i < listaBlocos.length; i++) {
        const b = listaBlocos[i];
        if (!passaEscopo(b.caminho)) continue;
        if (!incluirArquivadas && b.vigencia === 'arquivada') continue;
        const s = cossenoInt8(qVec, matrizVetores, i * dimVec, dimVec);
        densoScores.set(b.id, s);
        scored.push({ id: b.id, s, noEsc: noEscopoAlvo(b.caminho) });
      }
      scored.sort((a, b) => b.s - a.s);
      for (let i = 0; i < Math.min(45, scored.length); i++) {
        ordemDenso.push(scored[i].id);
        addRrf(scored[i].id, i, scored[i].noEsc ? 1.05 : 0.85);
      }
      if (escopoAlvo) {
        scored.filter(x => x.noEsc).slice(0, 15).forEach((x, i) => addRrf(x.id, i, 0.55));
      }
    }
    msVec = performance.now() - tVec;

    // União estratificada L1 (até 24 candidatos)
    const porNotaCont = new Map();
    const vistosCand = new Set();
    const candidatos = [];
    const tentarAdicionar = (id, limite) => {
      if (candidatos.length >= limite || vistosCand.has(id)) return false;
      const b = blocosMap.get(id);
      if (!b) return false;
      const cnt = porNotaCont.get(b.caminho) ?? 0;
      if (cnt >= 2) return false;
      vistosCand.add(id);
      porNotaCont.set(b.caminho, cnt + 1);
      candidatos.push({ b, scoreRrf: rrf.get(id) ?? 0, denso: densoScores.get(id) ?? 0 });
      return true;
    };

    if (modo === 'fts') {
      for (const h of ftsHits) tentarAdicionar(h.id, 24);
    } else {
      for (const h of ftsHits) {
        if (candidatos.length >= 14) break;
        tentarAdicionar(h.id, 14);
      }
      const ordemRrf = [...rrf.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
      let iR = 0, iD = 0;
      while (candidatos.length < 24 && (iR < ordemRrf.length || iD < ordemDenso.length)) {
        if (iR < ordemRrf.length) tentarAdicionar(ordemRrf[iR++], 24);
        if (iD < ordemDenso.length) tentarAdicionar(ordemDenso[iD++], 24);
      }
    }

    const maxRrf = Math.max(1e-6, ...candidatos.map(c => c.scoreRrf));
    const maxFts = Math.max(1e-6, ...ftsHits.map(h => h.score));
    const ftsScoreMap = new Map(ftsHits.map(h => [h.id, h.score / maxFts]));
    const ftsRankIdx = new Map(ftsHits.map((h, i) => [h.id, i]));
    const densoRankIdx = new Map(ordemDenso.map((id, i) => [id, i]));
    const termosStems = termos.map(t => ({ t, st: stemPt(t) }));

    const preRank = candidatos.map(c => {
      const dNorm = Math.max(0, Math.min(1, (c.denso - 0.72) / 0.20));
      const rNorm = c.scoreRrf / maxRrf;
      const fNorm = ftsScoreMap.get(c.b.id) ?? 0;
      const alvoNorm = norm(`${c.b.titulo} ${c.b.secao} ${c.b.apelidos} ${c.b.texto}`);
      let batidos = 0;
      for (const { t, st } of termosStems) {
        if (alvoNorm.includes(t) || (st.length >= 4 && alvoNorm.includes(st))) batidos++;
      }
      const termCov = termosStems.length ? batidos / termosStems.length : 0;
      const l1 = modo === 'fts' ? fNorm : (rNorm * 0.36 + fNorm * 0.34 + termCov * 0.18 + dNorm * 0.12);
      const recente = notas.get(c.b.caminho)?.secaoRecente;
      const adj = (c.b.zona === 'hoje' ? 0.02 : c.b.zona === 'historico' ? -0.02 : 0)
        + ((c.b.vigencia === 'substituida' || c.b.vigencia === 'rascunho') ? -0.15 : c.b.vigencia === 'arquivada' ? -0.10 : 0)
        // Numa nota cronológica, a atualização mais recente ganha da antiga que fala do mesmo assunto.
        + (recente && c.b.secaoData ? (c.b.secaoData === recente ? 0.04 : -0.03) : 0);
      const dCal = Math.max(0, Math.min(1, (c.denso - 0.77) / 0.14));
      const probL1 = Math.max(0, Math.min(1, dCal * 0.55 + termCov * 0.45 + adj));
      return { ...c, dNorm, rNorm, fNorm, termCov, probL1, l1: Math.max(0, Math.min(1, l1 + adj)) };
    }).sort((a, b) => b.l1 - a.l1);

    const domContPre = new Map();
    for (const r of preRank.slice(0, 8)) {
      const e = notas.get(r.b.caminho)?.escopo;
      if (e) domContPre.set(e, (domContPre.get(e) ?? 0) + 1);
    }
    const domOrdPre = [...domContPre.entries()].sort((a, b) => b[1] - a[1]);
    const dispersoPre = !escopoAlvo && domOrdPre.length >= 4 && (domOrdPre[0]?.[1] ?? 0) <= 2;

    const top1 = preRank[0];
    const concordanciaForte = Boolean(top1
      && (ftsRankIdx.get(top1.b.id) ?? 99) <= 2
      && (densoRankIdx.get(top1.b.id) ?? 99) <= 2
      && top1.denso >= 0.85
      && top1.termCov >= 0.42);
    const dispersoFraco = Boolean(top1 && (
      (dispersoPre && top1.termCov < 0.50)
      || (top1.denso < 0.805 && top1.termCov < 0.35)
    ));

    const deveReranquear = usarRerank && preRank.length > 0 && (
      modo === 'hibrido-rerank' || (modo === 'hibrido-gated' && !concordanciaForte && !dispersoFraco)
    );
    const motivoGate = deveReranquear
      ? 'rerank'
      : concordanciaForte ? 'gate-alto' : dispersoFraco ? 'gate-baixo' : 'sem-rerank';

    let rankeados;
    if (deveReranquear) {
      usouRerank = true;
      const tRer = performance.now();
      const limiteRer = modo === 'hibrido-gated' ? 6 : 10;
      const fatiaRer = preRank.slice(0, limiteRer);
      const resto = preRank.slice(limiteRer);
      const probs = await sem.reranquear(pergunta, fatiaRer.map(c => c.b.textoIdx), 6, 224);
      msRerank = performance.now() - tRer;

      const rerRankeados = fatiaRer.map((c, i) => {
        const p = probs[i];
        const comb = p * 0.56 + c.l1 * 0.44;
        let ajuste = 0;
        if (c.b.zona === 'hoje') ajuste += 0.03;
        if (c.b.zona === 'historico') ajuste -= 0.03;
        if (c.b.vigencia === 'substituida' || c.b.vigencia === 'rascunho') ajuste -= 0.14;
        return { ...c, prob: p, final: Math.max(0, Math.min(1, comb + ajuste)) };
      });
      const temVigenteForte = rerRankeados.some(r => r.b.vigencia === 'vigente' && r.prob >= 0.45);
      if (temVigenteForte) {
        for (const r of rerRankeados) if (r.b.vigencia === 'arquivada') r.final = Math.max(0, r.final - 0.08);
      }
      rerRankeados.sort((a, b) => b.final - a.final);
      rankeados = [...rerRankeados, ...resto.map(c => ({ ...c, prob: c.probL1 * 0.5, final: c.l1 * 0.5 }))];
    } else {
      rankeados = preRank.map(c => ({
        ...c,
        prob: modo === 'fts' ? c.termCov : (concordanciaForte ? Math.max(0.68, c.probL1) : dispersoFraco ? Math.min(0.22, c.probL1 * 0.5) : c.probL1),
        final: c.l1,
      }));
    }

    // 2b. Escopo dominante e estado dos escopos envolvidos
    const domCont = new Map();
    for (const r of rankeados.slice(0, 8)) {
      const n = notas.get(r.b.caminho);
      if (n?.escopoId) domCont.set(n.escopoId, (domCont.get(n.escopoId) ?? 0) + 1);
    }
    const domOrd = [...domCont.entries()].sort((a, b) => b[1] - a[1]);
    const disperso = !escopoAlvo && domOrd.length >= 4 && (domOrd[0]?.[1] ?? 0) <= 2;
    const domAlvo = escopoAlvo || (disperso ? null : (domOrd[0] ? escoposPorId.get(domOrd[0][0]) : null));
    const notasDom = domAlvo ? [...notas.values()].filter(n => notaPertenceAlvo(n, domAlvo)) : [];
    const estadoDom = domAlvo ? lerEstadoJson(domAlvo) : null;

    // A base inteira nunca cabe no contexto: sai inteiro só o registro do assunto, o resto vem contado por escopo, para o modelo saber que viu uma parte.
    const stemsPergunta = [...new Set(termos.map(stemPt))];
    const cobertura = t => { const s = stemsDe(t); return stemsPergunta.filter(x => s.has(x)).length; };
    const minimo = Math.max(1, Math.ceil(stemsPergunta.length / 2)); // um termo solto ("chegada") não faz o assunto
    const relevante = c => c > 0 && c >= Math.ceil(stemsPergunta.length / 2);
    const plano = t => norm(t).replace(/\s+/g, ' ');
    // A família é o dominante e seus descendentes; com escopo pedido, só ela é consultada (o resto é distrator).
    const desceDoDom = id => { let cur = paiDe.get(id); for (let n = 0; cur && n < 20; cur = paiDe.get(cur), n++) if (cur === domAlvo?.id) return true; return false; };
    const naFamilia = id => !!domAlvo && (id === domAlvo.id || desceDoDom(id));
    // Registro-Decisoes.md é a vista gerada do estado: um bloco dele bem ranqueado só desempata entre registros que já têm os termos da pergunta.
    // Vem da ordem do RRF (rankeados guarda só 2 blocos por nota); sem proximidade real (cosseno alto, ou acerto do FTS no modo fts) não conta.
    const blocosReg = [...rrf.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20).flatMap(([id], i) => {
      const b = blocosMap.get(id);
      const perto = (densoScores.get(id) ?? 0) >= 0.83 || (modo === 'fts' && ftsRankIdx.has(id));
      return b && ehRegistro(b.caminho) && perto ? [{ i, t: plano(b.texto) }] : [];
    });
    // Relevância lexical e global: os registros vigentes de todos os estados (só do escopo e descendentes quando o escopo é pedido).
    const porSlug = new Map([...escoposPorId.values()].map(a => [slugEstado(a.id), a]));
    const itensEstado = [];
    for (const arq of registrosGlobais()) {
      const alvo = porSlug.get(arq.slug);
      if (!alvo || (escopoExplicito && !naFamilia(alvo.id))) continue;
      for (const it of arq.itens) itensEstado.push({ ...it, alvo, est: arq.est, c: stemsPergunta.filter(t => it.stems.has(t)).length, pos: it.chave.length >= 12 ? blocosReg.find(x => x.t.includes(it.chave))?.i : undefined });
    }
    // Cobertura ponderada pela raridade do termo na base inteira: "remotion" diz mais que "time" quando todos falam do reel do time.
    const idf = new Map(stemsPergunta.map(t => [t, Math.log(1 + itensEstado.length / (1 + itensEstado.filter(x => x.stems.has(t)).length))]));
    const massa = [...idf.values()].reduce((a, b) => a + b, 0) || 1;
    for (const x of itensEstado) x.peso = stemsPergunta.reduce((a, t) => a + (x.stems.has(t) ? idf.get(t) : 0), 0) / massa;
    // Dentro da família do dominante valem os pisos de peso; fora dela só entra evidência forte (peso >= 0.40, no máximo 2 registros): é o que corta o distrator de outro projeto.
    const dentro = itensEstado.filter(x => naFamilia(x.alvo.id));
    const melhorFam = dentro.reduce((m, x) => Math.max(m, x.peso), 0);
    const porData = (a, b) => String(b.d.data || '').localeCompare(String(a.d.data || ''));
    const fora = itensEstado.filter(x => !naFamilia(x.alvo.id) && x.peso >= 0.4).sort((a, b) => b.peso - a.peso || porData(a, b)).slice(0, 2);
    // O bloco do Registro bem ranqueado só reforça (x1.1) quem já passou o piso de título; nunca admite.
    const ordem = x => x.peso * (x.pos !== undefined ? 1.1 : 1);
    // Inteiro: de fora com peso maior que o melhor da família, primeiro; depois a família (peso >= 0.25 e >= 60% do melhor), até 3 e 1800 caracteres.
    const candidatosInt = [...fora.filter(x => x.peso > melhorFam), ...dentro.filter(x => x.peso >= 0.25 && x.peso >= 0.6 * melhorFam).sort((a, b) => ordem(b) - ordem(a) || porData(a, b))];
    const escolhidos = [];
    let gasto = 0;
    for (const x of candidatosInt) {
      if (escolhidos.length >= 3 || (escolhidos.length && gasto + x.d.texto.length > 1800)) continue;
      escolhidos.push(x);
      gasto += x.d.texto.length;
    }
    const inteiros = [...escolhidos].sort(porData);
    // Título: o resto de fora que passou e a família (peso >= 0.15 e >= 35% do melhor), por ordem, até 7, com a primeira frase de cada um.
    const porTitulo = [...fora, ...dentro.filter(x => x.peso >= 0.15 && x.peso >= 0.35 * melhorFam)].filter(x => !escolhidos.includes(x)).sort((a, b) => ordem(b) - ordem(a) || porData(a, b)).slice(0, 7);
    const melhorPeso = itensEstado.reduce((m, x) => Math.max(m, x.peso), 0);
    // O trecho do Registro cujo conteúdo já saiu como registro inteiro não se repete: a vaga vai para o próximo bloco do ranking.
    const redundante = b => {
      if (!ehRegistro(b.caminho)) return false;
      const t = plano(b.texto);
      const doBloco = itensEstado.filter(x => x.chave.length >= 12 && t.includes(x.chave));
      return doBloco.length > 0 && doBloco.every(x => inteiros.includes(x));
    };

    // 3. Vigência sem censura
    const selecionados = [];
    for (const r of rankeados) {
      if (selecionados.length >= topK) break;
      if (!redundante(r.b)) selecionados.push(r);
    }
    const caminhosJa = new Set(selecionados.map(r => r.b.caminho));
    const extras = [];

    for (const item of selecionados) {
      const n = notas.get(item.b.caminho);
      if (!n || (n.vigencia !== 'substituida' && n.vigencia !== 'rascunho')) continue;
      let alvoVigente = n.substituidaPor ? resolverAlvo(n.substituidaPor) : null;
      if (!alvoVigente) {
        alvoVigente = n.linksResolvidos.find(c => notas.get(c)?.vigencia === 'vigente')
          || rankeados.find(r => r.b.vigencia === 'vigente' && notas.get(r.b.caminho)?.escopo === n.escopo && !caminhosJa.has(r.b.caminho))?.b.caminho
          || null;
      }
      if (alvoVigente && !caminhosJa.has(alvoVigente)) {
        const nv = notas.get(alvoVigente);
        const bestBlk = nv?.blocos
          .map(b => ({ b, s: densoScores.get(b.id) ?? 0 }))
          .sort((a, b) => b.s - a.s)[0]?.b;
        if (bestBlk) {
          caminhosJa.add(alvoVigente);
          extras.push({ b: bestBlk, via: `substitui "${n.titulo}"`, prob: item.prob, final: item.final });
        }
      }
    }

    // 3b. Nota cronológica: o trecho veio de uma atualização antiga, então a mais recente da mesma nota entra junto.
    for (const item of selecionados) {
      const n = notas.get(item.b.caminho);
      const recente = n?.secaoRecente;
      if (!recente || !item.b.secaoData || item.b.secaoData === recente) continue;
      if ([...selecionados, ...extras].some(x => x.b.caminho === n.caminho && x.b.secaoData === recente)) continue;
      const melhor = n.blocos
        .filter(b => b.secaoData === recente)
        .map(b => ({ b, s: densoScores.get(b.id) ?? 0 }))
        .sort((a, b) => b.s - a.s)[0]?.b;
      if (melhor) extras.push({ b: melhor, via: `mais recente de "${n.titulo}"`, prob: item.prob, final: item.final });
    }

    // 4. Expansão 1-hop semântica
    if (qVec) {
      const candLinks = [];
      for (const item of selecionados.slice(0, 3)) {
        const n = notas.get(item.b.caminho);
        if (!n) continue;
        const vizinhos = [
          ...extrairLinks(item.b.texto).map(l => ({ alvo: resolverAlvo(l), via: `link em ${n.titulo}` })),
          ...[...(backlinks.get(n.caminho) ?? [])].slice(0, 4).map(alvo => ({ alvo, via: `cita ${n.titulo}` })),
        ];
        for (const { alvo, via } of vizinhos) {
          if (!alvo || caminhosJa.has(alvo)) continue;
          const nv = notas.get(alvo);
          if (!nv) continue;
          for (const b of nv.blocos) {
            const s = densoScores.get(b.id) ?? 0;
            if (s > 0.78) candLinks.push({ b, via, s });
          }
        }
      }
      candLinks.sort((a, b) => b.s - a.s);
      if (candLinks[0]) {
        caminhosJa.add(candLinks[0].b.caminho);
        extras.push({ b: candLinks[0].b, via: `1-hop: ${candLinks[0].via}`, prob: candLinks[0].s, final: candLinks[0].s });
      }
    }

    // 5. Proximidade dos trechos (mede o ranking, não que a resposta esteja nos blocos)
    const topProb = rankeados[0]?.prob ?? 0;
    const confianca = usouRerank
      ? (topProb >= 0.40 ? 'alta' : topProb >= 0.12 ? 'media' : 'baixa')
      : (concordanciaForte ? 'alta' : topProb >= 0.65 ? 'alta' : topProb >= 0.42 ? 'media' : 'baixa');

    // 6. Empacotador AXI
    const maxChars = orcamento * 4;
    const partes = [];
    let usado = 0;
    const empurrar = txt => {
      if (usado + txt.length <= maxChars || partes.length < 2) {
        partes.push(txt);
        usado += txt.length + 2;
        return true;
      }
      return false;
    };

    const cabGeral = `olhei: ${notas.size} notas | proximidade dos trechos: ${confianca} (${topProb.toFixed(2)})${domAlvo ? ` | escopo: ${domAlvo.key} (${notasDom.length} notas)` : ' | sem domínio dominante'}`;
    empurrar(cabGeral);

    // O estado atual vem com a busca, sem o agente ter de chamar escopo(): os registros vigentes do assunto, mais novo primeiro,
    // os demais por título e uma linha de contagem por escopo consultado.
    const velhaDe = (d, est) => d.substitui && (est.decisoes || []).find(v => v.validaAte && (v.id === d.substitui || norm(v.texto).includes(norm(d.substitui))));
    const decisoesTop = (estadoDom?.decisoes || [])
      .filter(d => !d.validaAte)
      .map((d, i) => ({ d, i, c: cobertura(d.texto) }))
      .sort((a, b) => b.c - a.c || a.i - b.i)
      .slice(0, 3);
    const decisoesEstado = decisoesTop.map(({ d, c }) => ({ id: d.id, titulo: d.titulo || tituloDe(d.texto), texto: d.texto, data: d.data || '', fonte: fonteDeAfirmacao(d, domAlvo.id), substituiuEm: velhaDe(d, estadoDom)?.data || '', relevante: relevante(c) }));
    const pl = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
    const tituloReg = x => x.d.titulo || tituloDe(x.d.texto);
    {
      const nProj = new Set(itensEstado.map(x => x.alvo.id)).size;
      const cab = inteiros.length || porTitulo.length
        ? 'registros vigentes com os termos da pergunta (o id serve para ler(id) e anotar com substitui):'
        : melhorPeso === 0 ? `nenhum registro vigente tem os termos da pergunta (${itensEstado.length} consultados em ${pl(nProj, 'projeto', 'projetos')}).` : `nenhum registro vigente tem termos suficientes da pergunta (${itensEstado.length} consultados em ${pl(nProj, 'projeto', 'projetos')}).`;
      const linhasEstado = [`[estado ${domAlvo?.key ?? 'base'}${estadoDom?.etapa ? ` | etapa: ${estadoDom.etapa}` : ''}] ${cab}`];
      for (const x of inteiros) {
        const velha = velhaDe(x.d, x.est);
        const fonteReg = linhaFonteAfirmacao(x.d, x.alvo.id);
        linhasEstado.push(`- [${x.d.id} | ${x.tipo} | ${x.d.data}${deQuem(x.d)}]${x.alvo.id !== domAlvo?.id ? ` (escopo ${x.alvo.key})` : ''} ${x.d.texto}${velha?.data ? ` (substituiu a decisão de ${velha.data})` : ''}${fonteReg ? `\n  ${fonteReg}` : ''}`);
      }
      if (new Set(inteiros.map(x => x.d.data)).size > 1) linhasEstado.push('ordem: mais novo primeiro; se divergem, vale o mais novo');
      if (porTitulo.length) linhasEstado.push('mais com os termos, só o título (ler(id) traz o texto):', ...porTitulo.map(x => `- [${x.d.id} | ${x.tipo} | ${x.d.data}]${x.alvo.id !== domAlvo?.id ? ` (escopo ${x.alvo.key})` : ''} ${tituloLongo(x.d.texto)}`));
      // Uma linha por escopo que teve registro mostrado; o dominante com estado e sem registro mostrado diz isso em uma linha.
      const mostrados = [...new Set([...inteiros, ...porTitulo].map(x => x.alvo))];
      for (const alvo of mostrados) {
        const meus = itensEstado.filter(x => x.alvo === alvo);
        const n = tipo => meus.filter(x => x.tipo === tipo).length;
        const nInt = inteiros.filter(x => x.alvo === alvo).length;
        const nTit = porTitulo.filter(x => x.alvo === alvo).length;
        const acima = [nInt ? pl(nInt, 'inteiro', 'inteiros') : '', nTit ? `${nTit} só título` : ''].filter(Boolean).join(', ');
        const resto = meus.length - nInt - nTit;
        linhasEstado.push(`${alvo.key}: ${pl(meus.length, 'registro vigente', 'registros vigentes')} (${pl(n('decisão'), 'decisão', 'decisões')}, ${n('em aberto')} em aberto, ${pl(n('fato'), 'fato', 'fatos')}); acima: ${acima}; ${resto ? `${resto} não listados` : 'nenhum fica de fora'}; todos: escopo("${alvo.key}")`);
      }
      const nDom = domAlvo && !mostrados.includes(domAlvo) ? itensEstado.filter(x => x.alvo === domAlvo).length : 0;
      if (nDom) linhasEstado.push(`sem registro listado em: ${domAlvo.key} (${nDom} vigentes; todos: escopo("${domAlvo.key}"))`);
      empurrar(linhasEstado.join('\n'));
    }

    const RX_NUANCE = /(excec|restric|ressalv|limitac|armadilh|adend|alert|cuidad|aviso|mudanc|historic|decis|pendenc|risco|privacidad|problema|bug|contra|escopo|nao fazer)/i;
    const notasComPeriferica = new Set();
    // Seções da mesma nota que o ranking trouxe e o texto não mostrou vêm primeiro: são as que a pergunta já apontou.
    const chaveSecao = (caminho, secao) => `${caminho}#${norm(secao || '')}`;
    const mostradasSec = new Set([...selecionados, ...extras].map(x => chaveSecao(x.b.caminho, x.b.secao)));
    const linhaOutrasSecoes = (n, secaoAtual) => {
      if (!n || n.tokens < 350 || notasComPeriferica.has(n.caminho)) return '';
      const todas = [...new Set(n.blocos.map(b => b.secao).filter(Boolean))];
      const outras = todas.filter(s => norm(s) !== norm(secaoAtual || ''));
      if (!outras.length) return '';
      notasComPeriferica.add(n.caminho);
      const noRank = new Set(rankeados.filter(r => r.b.caminho === n.caminho && !mostradasSec.has(chaveSecao(r.b.caminho, r.b.secao))).map(r => norm(r.b.secao || '')));
      const prio = outras.filter(s => noRank.has(norm(s)));
      const nuance = outras.filter(s => !noRank.has(norm(s)) && RX_NUANCE.test(norm(s)));
      const resto = outras.filter(s => !noRank.has(norm(s)) && !RX_NUANCE.test(norm(s)));
      const escolhidas = [...prio, ...nuance, ...resto].slice(0, 6); // nome inteiro: cortado não serve para ler(nota, secao)
      const sobra = outras.length - escolhidas.length;
      return `\n  outras seções: ${escolhidas.join(' | ')}${sobra > 0 ? ` (+${sobra})` : ''}`;
    };

    const formatarBloco = (item, rot, limiteTexto = 840) => {
      const n = notas.get(item.b.caminho);
      const tagVig = n.vigencia !== 'vigente' ? ` [${n.vigencia.toUpperCase()}]` : '';
      const mostrado = cortarLimpo(item.b.texto, limiteTexto);
      const marca = mostrado.length < item.b.texto.length
        ? ` [cortado: ${mostrado.length} de ${item.b.texto.length} caracteres; resto: ler("${n.caminho}"${item.b.secao ? `, secao="${item.b.secao}"` : ''})]`
        : '';
      const perif = linhaOutrasSecoes(n, item.b.secao);
      const f = fonteDe(n.caminho, { secao: item.b.secao }); // sem link do Obsidian, a fonte repete o caminho#seção do cabeçalho
      const aviso = n.avisoPreambulo && !norm(mostrado).includes(norm(n.avisoPreambulo.slice(0, 32)))
        ? `\n  aviso da nota: ${n.avisoPreambulo}`
        : '';
      return `${rot} ${n.caminho}${item.b.secao ? '#' + item.b.secao : ''}${tagVig}${n.data ? ' (' + n.data + ')' : ''}${aviso}${f.original ? `\n  ${linhaFonte(f)}` : ''}\n> ${mostrado.replaceAll('\n', '\n> ')}${marca}${perif}`;
    };

    let cortados = 0;
    const blocosMostrados = [];
    selecionados.forEach((item, i) => {
      if (empurrar(formatarBloco(item, `[${i + 1}]`, i < 3 ? 840 : 520))) blocosMostrados.push(item); else cortados++;
    });
    for (const ex of extras) {
      if (empurrar(formatarBloco(ex, `[${ex.via}]`, 520))) blocosMostrados.push(ex); else cortados++;
    }

    const outrasNotas = [];
    const vistasSec = new Set(caminhosJa);
    for (const r of rankeados) {
      const c = r.b.caminho;
      if (vistasSec.has(c) || redundante(r.b)) continue;
      if (domAlvo && !notaPertenceAlvo(notas.get(c), domAlvo)) continue;
      vistasSec.add(c);
      outrasNotas.push(`${c}${r.b.secao ? '#' + r.b.secao : ''}`);
    }
    const secL1 = outrasNotas.slice(0, 3);
    if (secL1.length) empurrar(`outras notas que casam com a pergunta (não mostradas): ${secL1.slice(0, 2).join(' | ')}${outrasNotas.length > 2 ? ` (+${outrasNotas.length - 2})` : ''}`);

    let proximo;
    if (confianca === 'alta') {
      proximo = `próximo: se a resposta exata (valor, caminho, data, condição) está escrita acima, responda citando-a. Se não, ela não foi mostrada: abra com ler(id) um registro listado por título, com ler(nota, secao) uma seção de "outras seções"${domAlvo ? `, ou com escopo("${domAlvo.key}")` : ''}, antes de responder.`;
    } else if (confianca === 'media') {
      proximo = domAlvo
        ? `próximo: leia a seção mais promissora ou rode escopo("${domAlvo.key}") para ver todas as notas do domínio.`
        : `próximo: leia o trecho mais próximo ou reformule; se nenhum domínio do Mapa Raiz trata do tema, conclua "não consta".`;
    } else if (disperso || !domAlvo) {
      proximo = `evidência fraca (resultados dispersos, sem domínio dominante): se nenhum domínio do Mapa Raiz cobre este assunto, responda "não consta" direto.`;
    } else {
      proximo = `evidência fraca: confira escopo("${domAlvo.key}") (${notasDom.length} notas) antes de concluir "não consta".`;
    }
    if (cortados > 0) proximo += ` (${cortados} bloco(s) cortados pelo teto de ${orcamento}t)`;
    // O inventário vem antes do próximo, o fim do texto: o modelo vê que o que leu é uma parte. Sem domínio e evidência fraca, o "não consta" fica como está.
    if (!(confianca === 'baixa' && (disperso || !domAlvo))) {
      const nNotasMostradas = new Set(blocosMostrados.map(x => x.b.caminho)).size;
      partes.push(`mostrado: ${pl(inteiros.length, 'registro inteiro', 'registros inteiros')}, ${porTitulo.length} por título e ${pl(blocosMostrados.length, 'trecho', 'trechos')} de ${pl(nNotasMostradas, 'nota', 'notas')}; ${domAlvo ? `o escopo tem ${notasDom.length} notas` : `a base tem ${notas.size} notas`}. É uma amostra, não tudo o que a base tem sobre o assunto.`);
    }
    partes.push(proximo);

    const textoSaida = partes.join('\n\n');
    const msTotal = performance.now() - t0;

    // Payload estruturado para o MCP App (iframe interativo)
    const extrairSecoes = (n, secaoAtual) => {
      if (!n) return [];
      const todas = [...new Set(n.blocos.map(b => b.secao).filter(Boolean))];
      const outras = todas.filter(s => norm(s) !== norm(secaoAtual || ''));
      const prio = outras.filter(s => RX_NUANCE.test(norm(s)));
      const resto = outras.filter(s => !RX_NUANCE.test(norm(s)));
      return [...prio, ...resto].slice(0, 6);
    };
    const montarItemUi = (item, rotulo, via = null) => {
      const n = notas.get(item.b.caminho);
      return {
        rotulo,
        via,
        caminho: n.caminho,
        titulo: n.titulo,
        escopo: n.escopo,
        escopoId: n.escopoId,
        cor: corDaEntidade(n.escopoId),
        secao: item.b.secao || '',
        fonte: fonteDe(n.caminho, { secao: item.b.secao }),
        vigencia: n.vigencia,
        data: n.data || '',
        avisoPreambulo: n.avisoPreambulo || '',
        trecho: item.b.texto.length > 760 ? item.b.texto.slice(0, 757) + '...' : item.b.texto,
        outrasSecoes: extrairSecoes(n, item.b.secao),
      };
    };
    const resultadosUi = [
      ...selecionados.map((item, i) => montarItemUi(item, String(i + 1))),
      ...extras.map(ex => montarItemUi(ex, '+', ex.via)),
    ];

    return {
      texto: textoSaida,
      dados: {
        vista: 'buscar',
        pergunta,
        escopoPedido: escopo || null,
        confianca,
        topProb: Math.round(topProb * 100) / 100,
        ms: Math.round(msTotal),
        msFts: Math.round(msFts * 10) / 10,
        msVec: Math.round(msVec * 10) / 10,
        totalNotas: notas.size,
        domProvavel: domAlvo
          ? { id: domAlvo.id, key: domAlvo.key, titulo: domAlvo.titulo, cor: corDaEntidade(domAlvo.id), total: notasDom.length }
          : null,
        decisoesEstado,
        registros: [...inteiros, ...porTitulo].map(x => ({ id: x.d.id, tipo: x.tipo, titulo: tituloReg(x), texto: x.d.texto, data: x.d.data || '', fonte: fonteDeAfirmacao(x.d, x.alvo.id), relevante: relevante(x.c), escopo: x.alvo.key })),
        resultados: resultadosUi,
        outrasL1: secL1,
      },
      ms: msTotal,
      msFts: Math.round(msFts * 10) / 10,
      msVec: Math.round(msVec * 10) / 10,
      msRerank: Math.round(msRerank * 10) / 10,
      usouRerank,
      motivoGate,
      tokens: estimarTokens(textoSaida),
      confianca,
      topProb,
      domProvavel: domAlvo?.key || null,
    };
  }

  // ---------- Pendências da base inteira: os em aberto vigentes de todos os estados, em esta semana, aguardando alguém e sem prazo ----------
  function pendencias({ hoje = hojeIso(), limite = 12 } = {}) {
    const t0 = performance.now();
    const dirEstado = join(pasta, '.bedrock', 'estado');
    const todas = [...entidadesReg.values()];
    const pessoas = indicePessoas(todas, idsDoDono(todas));
    const itens = [];
    for (const f of existsSync(dirEstado) ? readdirSync(dirEstado).filter(x => x.endsWith('.json')).sort() : []) {
      let est;
      try { est = JSON.parse(lerTextoSeguro(join(dirEstado, f))); } catch { continue; }
      const id = est.projeto || f.slice(0, -5);
      const titulo = entidadesReg.get(id)?.titulo || est.titulo || id;
      for (const d of est.emAberto || []) {
        if (d.validaAte || !d.texto) continue;
        itens.push({ projeto: id, projetoTitulo: titulo, id: d.id || '', texto: d.texto, data: d.data || '', ...classificarPendencia(d.texto, { hoje, pessoas }) });
      }
    }
    const grupos = {};
    for (const g of Object.keys(ORDEM_GRUPO)) grupos[g] = itens.filter(i => i.grupo === g).sort(ORDEM_GRUPO[g]);
    // Qual projeto pede atenção primeiro: atrasadas, depois esta semana, depois quem tem gente esperando.
    const porProjeto = new Map();
    for (const i of itens) {
      const p = porProjeto.get(i.projeto) || { projeto: i.projeto, titulo: i.projetoTitulo, atrasadas: 0, semana: 0, aguardando: 0, semPrazo: 0 };
      if (i.atrasada) p.atrasadas++;
      if (i.grupo === 'semana') p.semana++;
      else if (i.grupo === 'aguardando') p.aguardando++;
      else p.semPrazo++;
      porProjeto.set(i.projeto, p);
    }
    const projetos = [...porProjeto.values()].sort((a, b) => b.atrasadas - a.atrasadas || b.semana - a.semana || b.aguardando - a.aguardando || a.titulo.localeCompare(b.titulo));
    const rotulos = { semana: 'esta semana', aguardando: 'aguardando alguém', 'sem-prazo': 'sem prazo' };
    const corta = t => (t.length > 160 ? `${t.slice(0, 157)}...` : t);
    const linha = i => `- [${i.id} | ${i.data}] ${i.projetoTitulo}${i.prazo ? ` (${i.atrasada ? 'atrasada, era ' : 'até '}${i.prazo})` : ''}${i.aguardando?.pessoas.length ? ` (com ${i.aguardando.pessoas.map(p => p.titulo).join(', ')})` : ''}: ${corta(i.texto)}`;
    const linhas = [`pendências vigentes em ${hoje}: ${itens.length} em ${projetos.length} projetos (${Object.entries(rotulos).map(([g, r]) => `${grupos[g].length} ${r}`).join(', ')})`];
    if (projetos.length) linhas.push(`olhe primeiro${projetos.length > 5 ? ` (5 de ${projetos.length} projetos)` : ''}: ${projetos.slice(0, 5).map(p => `${p.titulo} (${p.atrasadas} atrasadas, ${p.semana} na semana, ${p.aguardando} aguardando)`).join('; ')}`);
    for (const [g, r] of Object.entries(rotulos)) {
      if (!grupos[g].length) continue;
      linhas.push('', `${r} (${grupos[g].length}):`, ...grupos[g].slice(0, limite).map(linha));
      if (grupos[g].length > limite) linhas.push(`... (+${grupos[g].length - limite}; ler("<id>") traz o texto inteiro)`);
    }
    // O cliente entrega ao modelo só os dados: o corte do texto vale aqui também, e totais diz quantos existem.
    const cortados = Object.fromEntries(Object.entries(grupos).map(([g, l]) => [g, l.slice(0, limite).map(i => ({ ...i, texto: corta(i.texto) }))]));
    const totais = Object.fromEntries(Object.entries(grupos).map(([g, l]) => [g, l.length]));
    return { texto: linhas.join('\n'), dados: { vista: 'pendencias', hoje, total: itens.length, totais, projetos, grupos: cortados }, ms: performance.now() - t0 };
  }

  // ---------- Operação 2: escopo() - MOC automático + pessoas + estado JSON ----------
  function escopo(nome, orcamento = 700) {
    const t0 = performance.now();
    const alvo = resolverEscopo(nome, true);
    if (!alvo) {
      const disp = [...new Set([...escoposPorId.values()].map(a => a.key))].sort().join(', ');
      return {
        texto: `escopo "${nome}" não encontrado. Disponíveis: ${disp}`,
        dados: { vista: 'escopo', encontrado: false, consulta: nome, disponiveis: [...new Set([...escoposPorId.values()].map(a => a.key))].sort() },
        ms: performance.now() - t0,
      };
    }
    const lista = [...notas.values()].filter(n => notaPertenceAlvo(n, alvo)).sort((a, b) => a.caminho.localeCompare(b.caminho));
    const vig = lista.filter(n => n.vigencia === 'vigente').length;
    const arq = lista.filter(n => n.vigencia === 'arquivada').length;
    const sub = lista.filter(n => n.vigencia === 'substituida' || n.vigencia === 'rascunho').length;

    const linhas = [`escopo: ${alvo.key} (${alvo.id}) | total: ${lista.length} notas (${vig} vigentes, ${sub} substituídas/rascunho, ${arq} arquivadas)`];

    const ent = entidadesReg.get(alvo.id);
    if (ent?.resumo) linhas.push(`sobre: ${ent.resumo}`);
    if (ent?.frase && ent.frase !== ent.resumo) linhas.push(`frase: ${ent.frase}`);

    // Se for frente com sub-escopos, mostra visão panorâmica dos sub-projetos/núcleos
    if (alvo.tipo === 'frente') {
      const subCont = new Map();
      for (const n of lista) {
        if (n.escopoId !== alvo.id) subCont.set(n.escopo, (subCont.get(n.escopo) || 0) + 1);
      }
      if (subCont.size) {
        const subTxt = [...subCont.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k.split('/').pop()} (${v})`).join(', ');
        linhas.push(`sub-escopos: ${subTxt}`);
      }
    }

    const est = lerEstadoJson(alvo);
    if (est?.resumo || est?.etapa) linhas.push(`estado${est.etapa ? ` (${est.etapa})` : ''}${est.resumo ? `: ${resumoAte(est.resumo)}` : ''}`);
    // Com o id: é o que anotar(substitui=...) aceita para trocar uma afirmação.
    // Mais recentes primeiro (o sort é estável); o cabeçalho diz de quantos são e como ver o resto, nas seções que o Registro-Decisoes gera.
    const vigentesDe = campo => (est?.[campo] || []).filter(d => !d.validaAte).sort((a, b) => String(b.data || '').localeCompare(String(a.data || '')));
    const notaReg = lista.find(n => ehRegistro(n.caminho) && n.escopoId === alvo.id);
    const verTodas = secao => (notaReg ? `; todas: ler("${notaReg.caminho}"${notaReg.blocos.some(b => norm(b.secao) === norm(secao)) ? `, secao="${secao}"` : ''})` : '');
    for (const [campo, max, rotulo, secao] of [['decisoes', 6, 'decisões vigentes', 'Decisões'], ['emAberto', 5, 'em aberto', 'Em aberto'], ['agora', 5, 'fatos vigentes', 'Fatos']]) {
      const todas = vigentesDe(campo);
      const cab = todas.length <= max ? `${rotulo} (${todas.length === 1 ? 'a única' : `todas as ${todas.length}`})` : `${rotulo} (${max} de ${todas.length}, as mais recentes${verTodas(secao)})`;
      const itens = todas.slice(0, max).map(d => `- [${d.id} | ${d.data}${deQuem(d)}] ${d.texto}${linhaFonteAfirmacao(d, alvo.id) ? `\n  ${linhaFonteAfirmacao(d, alvo.id)}` : ''}`).join('\n');
      if (itens) linhas.push(`${cab}:\n${itens}`);
    }

    const pessoas = lista.filter(n => n.tipoEntidade === 'pessoa');
    const papelDaPessoaNoAlvo = p => {
      const ep = entidadesReg.get(p.id);
      if (ep?.papeis) {
        if (ep.papeis[alvo.id]) return ep.papeis[alvo.id];
        // Se alvo é frente (ex.: Coletivo de IA), procura papel em algum sub-escopo filho de alvo
        for (const [escId, pap] of Object.entries(ep.papeis)) {
          const escEnt = entidadesReg.get(escId);
          if (escEnt && (escId === alvo.id || paiDe.get(escId) === alvo.id || acharFrenteRaiz(escId)?.id === alvo.id)) {
            return escEnt.titulo !== alvo.titulo ? `${escEnt.titulo}: ${pap}` : pap;
          }
        }
        // Na frente Pessoas, resume todos os escopos onde participa
        if (alvo.id === 'pessoas') {
          const ctxs = Object.entries(ep.papeis).map(([escId, pap]) => {
            const tit = entidadesReg.get(escId)?.titulo || escId;
            return `${tit} (${pap})`;
          });
          if (ctxs.length) return ctxs.slice(0, 4).join(' · ');
        }
      }
      return p.cargo || ep?.frase || '';
    };
    if (pessoas.length) {
      const pTxt = pessoas.map(p => {
        const pap = papelDaPessoaNoAlvo(p);
        return `- ${p.titulo}${pap ? ` (${pap})` : ''} [${p.caminho}]`;
      }).join('\n');
      linhas.push(`pessoas:\n${pTxt}`);
    }

    const maxChars = orcamento * 4;
    let chars = linhas.join('\n').length;
    const itens = [];
    const notasRestantes = lista.filter(n => n.tipoEntidade !== 'pessoa');
    let curto = false; // passou do orçamento: as notas seguintes saem sem resumo, mas nenhum caminho some
    for (const n of notasRestantes.slice(0, 120)) {
      const tag = n.vigencia !== 'vigente' ? ` [${n.vigencia}]` : '';
      const ln = `- ${n.caminho} (~${n.tokens}t${tag})`;
      const completa = `${ln}: ${n.resumo}`;
      if (!curto && chars + completa.length > maxChars && itens.length >= 10) curto = true;
      const saida = curto ? ln : completa;
      itens.push(saida);
      chars += saida.length + 1;
    }
    if (notasRestantes.length > 120) itens.push(`... (+${notasRestantes.length - 120} notas; use buscar com escopo="${alvo.key}")`);
    linhas.push('', ...itens, '', `próximo: use ler(nota, secao) na nota certa; se nenhuma tratar do tema, confirme "não consta".`);
    const texto = linhas.join('\n');

    const subEscoposUi = [];
    if (alvo.tipo === 'frente') {
      const subMap = new Map();
      for (const n of lista) {
        // Só o que mora dentro da frente: as pessoas ligadas a ela vêm na lista de pessoas, não como a frente Pessoas.
        if (n.escopoId === alvo.id || !String(n.escopo).startsWith(`${alvo.key}/`)) continue;
        if (!subMap.has(n.escopoId)) {
          const entS = entidadesReg.get(n.escopoId);
          subMap.set(n.escopoId, {
            id: n.escopoId,
            key: n.escopo,
            titulo: n.escopo.includes('/') ? n.escopo.split('/').slice(1).join('/') : n.escopo,
            tipo: entS?.tipo || 'projeto',
            cor: entS?.cor || corDaEntidade(n.escopoId),
            total: 0,
          });
        }
        subMap.get(n.escopoId).total++;
      }
      subEscoposUi.push(...[...subMap.values()].sort((a, b) => b.total - a.total));
    }

    return {
      texto,
      dados: {
        vista: 'escopo',
        encontrado: true,
        escopo: {
          id: alvo.id,
          key: alvo.key,
          titulo: alvo.titulo,
          tipo: alvo.tipo,
          cor: corDaEntidade(alvo.id),
          frase: ent?.frase || '',
          resumo: ent?.resumo || '',
          itens: Array.isArray(ent?.itens) ? ent.itens.slice(0, 4) : [],
          total: lista.length,
          vigentes: vig,
          substituidas: sub,
          arquivadas: arq,
        },
        subEscopos: subEscoposUi,
        estado: est
          ? {
              resumo: resumoAte(est.resumo),
              decisoes: vigentesDe('decisoes').slice(0, 6).map(d => ({ id: d.id, titulo: d.titulo || tituloDe(d.texto), texto: d.texto, data: d.data || '', fonte: fonteDeAfirmacao(d, alvo.id) })),
              emAberto: vigentesDe('emAberto').slice(0, 5).map(d => ({ id: d.id, titulo: d.titulo || tituloDe(d.texto), texto: d.texto, data: d.data || '', fonte: fonteDeAfirmacao(d, alvo.id) })),
              fatos: vigentesDe('agora').slice(0, 5).map(d => ({ id: d.id, titulo: d.titulo || tituloDe(d.texto), texto: d.texto, data: d.data || '', fonte: fonteDeAfirmacao(d, alvo.id) })),
            }
          : null,
        pessoas: pessoas.map(p => ({ id: p.id, titulo: p.titulo, cargo: papelDaPessoaNoAlvo(p), caminho: p.caminho })),
        notas: notasRestantes.slice(0, 120).map(n => ({
          id: n.id,
          titulo: n.titulo,
          caminho: n.caminho,
          resumo: n.resumo,
          vigencia: n.vigencia,
          tokens: n.tokens,
          data: n.data || '',
        })),
      },
      ms: performance.now() - t0,
      tokens: estimarTokens(texto),
    };
  }

  // ---------- Operação 3: ler() ----------
  // Uma afirmação do estado pelo id (o contexto do início da sessão só mostra o título): texto inteiro, de onde veio e o que a trocou.
  function lerAfirmacao(id, t0) {
    const m = String(id).trim().match(/^(.+)-(fato|decisao|em_aberto|intencao|preferencia|opiniao)-[0-9a-f]{6,}$/);
    const est = m && lerEstadoJson(m[1]);
    if (!est) return null;
    const todos = ['agora', 'decisoes', 'emAberto'].flatMap(c => est[c] || []);
    const a = todos.find(x => x.id === m[0]);
    if (!a) return null;
    const trocadaPor = a.validaAte ? (a.fechadoPor ? [].concat(a.fechadoPor) : todos.filter(x => x.substitui === a.id).map(x => x.id)) : [];
    const fonte = fonteDeAfirmacao(a, m[1]);
    const linhas = [
      `${a.id} (${a.tipo}, ${a.firmeza || a.origem || ''}, ${a.data}, ${a.quemDisse || '?'})`,
      a.validaAte ? `Deixou de valer em ${a.validaAte}${trocadaPor.length ? `, trocada por ${trocadaPor.join(', ')}` : ''}.` : 'Vigente.',
      '',
      a.texto,
      a.substitui ? `\nSubstitui: ${a.substitui}` : '',
      a.desmembradaEm?.length ? `\nDesmembrada em: ${a.desmembradaEm.join(', ')}` : '',
      `\n${linhaFonte(fonte)}`,
    ].filter(l => l !== '');
    return { texto: linhas.join('\n'), dados: { vista: 'ler', encontrado: true, consulta: id, afirmacao: { ...a, fonte, trocadaPor }, nota: null }, ms: performance.now() - t0 };
  }

  function ler(notaNome, { secao = null, completo = false, orcamento = 1200 } = {}) {
    const t0 = performance.now();
    const afirmacao = lerAfirmacao(notaNome, t0);
    if (afirmacao) return afirmacao;
    const c = resolverAlvo(notaNome);
    if (!c) {
      return {
        texto: `nota não encontrada: "${notaNome}". Use buscar ou escopo para localizar o caminho exato.`,
        dados: { vista: 'ler', encontrado: false, consulta: notaNome, nota: null },
        ms: performance.now() - t0,
      };
    }
    const n = notas.get(c);
    const secoes = secoesDe(n.corpo);
    const todasSecoes = secoes.map(s => s.titulo);
    const anoNota = String(n.data || hojeIso()).slice(0, 4);
    const cab = `${c} | ${n.vigencia}${n.data ? ' | ' + n.data : ''} (~${n.tokens}t)`;
    const lf = s => linhaFonte(fonteDe(c, { secao: s }));
    // O cliente pode entregar ao modelo estes dados em vez do texto: o mapa de seções vai inteiro e o corpo é o mesmo do texto.
    const montarDadosLer = (corpoExibir, secaoAtiva, truncada) => ({
      vista: 'ler',
      encontrado: true,
      nota: {
        id: n.id,
        titulo: n.titulo,
        caminho: n.caminho,
        escopo: n.escopo,
        escopoId: n.escopoId,
        cor: corDaEntidade(n.escopoId),
        vigencia: n.vigencia,
        data: n.data || '',
        tokens: n.tokens,
        avisoPreambulo: n.avisoPreambulo || '',
        secaoAtiva,
        fonte: fonteDe(n.caminho, { secao: secaoAtiva || '' }),
        truncada,
        secoes: todasSecoes,
        corpo: corpoExibir,
      },
    });
    const mapa = `seções (${todasSecoes.length}): ${todasSecoes.join(' | ')}`;
    if (secao) {
      const alvo = norm(secao.replace(/^#+\s*/, '').trim());
      const exatas = secoes.filter(s => norm(s.titulo) === alvo);
      const achadas = exatas.length ? exatas : secoes.filter(s => norm(s.titulo).includes(alvo));
      if (achadas.length) {
        // Várias com o mesmo nome ("Atualização 03/11", "Atualização 10/12"): vem a mais recente e as outras ficam listadas.
        const escolhida = secaoMaisRecente(achadas, anoNota);
        const trecho = n.corpo.slice(escolhida.ini, escolhida.fim).trim();
        const outras = achadas.filter(s => s !== escolhida).map(s => s.titulo);
        const avisoLinha = n.avisoPreambulo && !norm(trecho).includes(norm(n.avisoPreambulo.slice(0, 32)))
          ? `\naviso da nota: ${n.avisoPreambulo}`
          : '';
        const rodape = outras.length ? `\n\noutras ${outras.length} seções com "${secao}" (peça pelo título exato): ${outras.join(' | ')}` : '';
        const texto = `${cab}\n${lf(escolhida.titulo)}${avisoLinha}\n\n${trecho}${rodape}\n\n${mapa}`;
        return { texto, dados: montarDadosLer(`${trecho}${rodape}`, escolhida.titulo, false), ms: performance.now() - t0, tokens: estimarTokens(texto) };
      }
      return {
        texto: `seção "${secao}" não encontrada em ${c}.\n${mapa}`,
        dados: { ...montarDadosLer('', null, false), aviso: `seção "${secao}" não encontrada; as que existem estão em nota.secoes.` },
        ms: performance.now() - t0,
      };
    }
    const maxChars = orcamento * 4;
    if (completo || n.texto.length <= maxChars) {
      const texto = `${cab}\n${lf('')}\n\n${n.texto}`;
      return { texto, dados: montarDadosLer(n.corpo, null, false), ms: performance.now() - t0, tokens: estimarTokens(texto) };
    }
    // Nota longa: vem o começo (frontmatter, resumo) e o fim, onde notas cronológicas guardam o mais recente; o mapa de seções vai inteiro.
    let fimCabeca = n.texto.lastIndexOf('\n', Math.round(maxChars * 0.4));
    if (fimCabeca <= 0) fimCabeca = Math.round(maxChars * 0.4);
    const desloc = n.texto.endsWith(n.corpo) ? n.texto.length - n.corpo.length : 0;
    const alvoCauda = Math.max(fimCabeca - desloc, n.corpo.length - Math.round(maxChars * 0.6));
    const secCauda = secoes.find(s => s.ini >= alvoCauda);
    const iniCauda = secCauda ? secCauda.ini : n.corpo.indexOf('\n', alvoCauda) + 1;
    const continua = secCauda ? null : secoes.filter(s => s.ini < iniCauda).pop();
    const omitidas = secoes.filter(s => s.ini + desloc >= fimCabeca && s.ini < iniCauda).length;
    const corpoExibir = [
      n.texto.slice(0, fimCabeca).trimEnd(),
      `[... meio omitido${omitidas ? `: ${omitidas} seções` : ''}; peça uma com secao ...]`,
      `${continua ? `(continuação de "${continua.titulo}")\n` : ''}${n.corpo.slice(iniCauda).trim()}`,
    ].join('\n\n');
    const texto = `${cab} [TRUNCADA: começo e fim, ~${orcamento}t de ~${n.tokens}t]\n${lf('')}\n\n${corpoExibir}\n\n${mapa}\npróximo: use ler("${c}", secao="...") ou completo=true.`;
    return { texto, dados: montarDadosLer(corpoExibir, null, true), ms: performance.now() - t0, tokens: estimarTokens(texto) };
  }

  // ---------- Helpers de registro (.bedrock/entidades.json) e links ----------
  const pRegistroEntidades = join(pasta, '.bedrock', 'entidades.json');

  function carregarRegistroDisco() {
    if (!existsSync(pRegistroEntidades)) return null;
    try {
      const j = JSON.parse(lerTextoSeguro(pRegistroEntidades));
      if (!j || typeof j.entidades !== 'object') return null;
      if (!Array.isArray(j.raizFrentes)) j.raizFrentes = [];
      if (!Array.isArray(j.raizProjetos)) j.raizProjetos = [];
      return j;
    } catch {
      return null;
    }
  }

  function salvarRegistroDisco(reg) {
    if (!reg) return;
    escreverAtomico(pRegistroEntidades, JSON.stringify(reg, null, 1));
    carregarEntidades();
  }

  function registrarNotaNoRegistro(reg, { id, tipo = 'nota', titulo, frase = '', casaId = null, relPath, apelidos = [] }) {
    if (!reg || !id || !relPath) return false;
    const agora = new Date().toISOString();
    const existente = reg.entidades[id];
    const tipoEnt = tipo === 'pessoa' ? 'pessoa' : 'nota';
    const casaEfetiva = (casaId && reg.entidades[casaId])
      ? casaId
      : (existente?.casa && reg.entidades[existente.casa] ? existente.casa : (reg.entidades.entrada ? 'entrada' : undefined));
    const apLimpos = [...new Set((apelidos || []).map(s => String(s).trim().slice(0, 100)).filter(Boolean))];
    const fraseLimpa = String(frase || existente?.frase || '').trim().slice(0, 390);

    reg.entidades[id] = {
      ...(existente || {}),
      id,
      tipo: existente?.tipo === 'pessoa' ? 'pessoa' : tipoEnt,
      titulo: String(titulo || existente?.titulo || basename(relPath, '.md')).trim().slice(0, 195),
      ...(fraseLimpa ? { frase: fraseLimpa } : {}),
      filhos: Array.isArray(existente?.filhos) ? existente.filhos : [],
      ...(casaEfetiva ? { casa: casaEfetiva } : {}),
      itens: Array.isArray(existente?.itens) ? existente.itens : [],
      arquivo: basename(relPath).slice(0, 195),
      caminho: relPath,
      ...(apLimpos.length ? { apelidos: apLimpos } : (existente?.apelidos ? { apelidos: existente.apelidos } : {})),
      criadaEm: existente?.criadaEm || agora,
      mudouEm: agora,
    };

    if (casaEfetiva && reg.entidades[casaEfetiva]) {
      const paiEnt = reg.entidades[casaEfetiva];
      if (!Array.isArray(paiEnt.filhos)) paiEnt.filhos = [];
      if (!paiEnt.filhos.includes(id)) {
        paiEnt.filhos.push(id);
        paiEnt.mudouEm = agora;
      }
    }
    return true;
  }

  function eAncestralNoReg(reg, possivelAncestral, alvoId) {
    if (!reg || !possivelAncestral || !alvoId) return false;
    if (possivelAncestral === alvoId) return true;
    const fila = [possivelAncestral];
    const vistos = new Set();
    while (fila.length) {
      const cur = fila.shift();
      if (vistos.has(cur)) continue;
      vistos.add(cur);
      const ent = reg.entidades[cur];
      if (!ent || !Array.isArray(ent.filhos)) continue;
      for (const f of ent.filhos) {
        if (f === alvoId) return true;
        fila.push(f);
      }
    }
    return false;
  }

  function coletarDescendentesNoReg(reg, raizId) {
    const out = [];
    const vistos = new Set([raizId]);
    const fila = [raizId];
    while (fila.length) {
      const cur = fila.shift();
      const ent = reg.entidades[cur];
      if (!ent || !Array.isArray(ent.filhos)) continue;
      for (const f of ent.filhos) {
        if (vistos.has(f)) continue;
        // Só inclui descendentes cuja casa pertence a esta subárvore (não apaga/move alvos de atalhos externos!)
        const ef = reg.entidades[f];
        if (!ef) continue;
        if (ef.casa && ef.casa !== cur && !vistos.has(ef.casa)) continue;
        vistos.add(f);
        out.push(f);
        fila.push(f);
      }
    }
    return out;
  }

  function desambiguarCaminho(dirRel, nomeBase, ehArq, caminhoIgnorar = null) {
    const semExt = ehArq ? nomeBase.replace(/\.md$/i, '') : nomeBase;
    const montar = n => {
      const nome = n === 1
        ? (ehArq ? `${semExt}.md` : semExt)
        : (ehArq ? `${semExt} ${n}.md` : `${semExt} ${n}`);
      return dirRel ? `${dirRel}/${nome}` : nome;
    };
    for (let n = 1; n < 200; n++) {
      const cand = montar(n);
      const { abs } = garantirDentroDaPasta(pasta, cand), dele = mesmoNomeNoDisco(abs);
      if (!dele || (caminhoIgnorar && dele === resolve(pasta, caminhoIgnorar))) return cand;
    }
    throw new Error(`Não foi possível gerar nome único em ${dirRel || 'raiz'} para "${nomeBase}".`);
  }

  function atualizarWikilinksEmBacklinks(relAntigo, relNovo, tituloAntigo, tituloNovo) {
    const citam = backlinks.get(relAntigo);
    if (!citam || !citam.size) return [];
    const semExtAntigo = relAntigo.replace(/\.md$/i, '');
    const semExtNovo = relNovo.replace(/\.md$/i, '');
    const baseAntigo = basename(semExtAntigo);
    const baseNovo = basename(semExtNovo);
    const tocadas = [];

    for (const cOrigem of citam) {
      if (cOrigem === relAntigo || cOrigem === relNovo) continue;
      const { abs } = garantirDentroDaPasta(pasta, cOrigem);
      if (!existsSync(abs)) continue;
      const original = lerTextoSeguro(abs);
      let mudou = false;
      const novo = original.replace(/\[\[([^\]|#]+)([#][^\]|]*)?(\|[^\]]*)?\]\]/g, (m, alvoRaw, ancora = '', alias = '') => {
        const alvo = alvoRaw.trim();
        const na = norm(alvo.replace(/\.md$/i, ''));
        const bateuCaminho = na === norm(semExtAntigo);
        const bateuBase = na === norm(baseAntigo) || (tituloAntigo && na === norm(tituloAntigo));
        if (!bateuCaminho && !bateuBase) return m;
        mudou = true;
        const destinoLink = bateuCaminho
          ? semExtNovo
          : (tituloNovo && tituloNovo !== tituloAntigo ? tituloNovo : baseNovo);
        return `[[${destinoLink}${ancora}${alias}]]`;
      });
      if (mudou && novo !== original) {
        escreverAtomico(abs, novo);
        tocadas.push(cOrigem);
      }
    }
    return tocadas;
  }

  function resolverEntidadeQualquer(entrada) {
    const q = String(entrada || '').trim();
    if (!q) return null;
    const nq = norm(q);

    // 1. Match exato por ID no registro ou via sameAs / apelido inequívoco de pessoa
    if (entidadesReg.has(q)) {
      const ent = entidadesReg.get(q);
      const ehArq = ent.tipo === 'nota' || ent.tipo === 'pessoa';
      return { ehArquivo: ehArq, ent, rel: ent.caminho || null };
    }
    const idCan = sameAsMap.get(nq) || apelidoUnicoPessoa.get(nq);
    if (idCan && entidadesReg.has(idCan)) {
      const ent = entidadesReg.get(idCan);
      return { ehArquivo: ent.tipo === 'nota' || ent.tipo === 'pessoa', ent, rel: ent.caminho || null };
    }

    // 2. Match exato de caminho de nota
    const notaRel = resolverAlvo(q);
    if (notaRel && notas.has(notaRel)) {
      const n = notas.get(notaRel);
      const ent = entidadesReg.get(n.id) || entPorCaminho.get(normCaminho(notaRel)) || null;
      // Só retorna nota imediata se o termo bateu especificamente na nota (não era um escopo de mesmo nome)
      const escDireto = resolverEscopo(q, true);
      if (!escDireto || norm(n.caminho.replace(/\.md$/i, '')) === norm(q.replace(/\.md$/i, '')) || norm(n.titulo) === nq || norm(n.id) === nq) {
        return { ehArquivo: true, ent, rel: notaRel, nota: n };
      }
    }

    // 3. Match de frente/subfrente/projeto via resolverEscopo
    const esc = resolverEscopo(q, true);
    if (esc) {
      const ent = entidadesReg.get(esc.id);
      if (ent) return { ehArquivo: ent.tipo === 'nota' || ent.tipo === 'pessoa', ent, rel: ent.caminho || esc.caminhoDir };
    }

    // 4. Match em qualquer entidade de entidadesReg por título, caminho ou apelido (cobre subpastas profundas e pessoas)
    for (const ent of entidadesReg.values()) {
      if (norm(ent.id) === nq || norm(ent.titulo) === nq || (ent.caminho && normCaminho(ent.caminho) === normCaminho(q))) {
        return { ehArquivo: ent.tipo === 'nota' || ent.tipo === 'pessoa', ent, rel: ent.caminho || null };
      }
    }
    for (const ent of entidadesReg.values()) {
      if (Array.isArray(ent.apelidos) && ent.apelidos.some(a => norm(a) === nq)) {
        return { ehArquivo: ent.tipo === 'nota' || ent.tipo === 'pessoa', ent, rel: ent.caminho || null };
      }
    }

    // 5. Fallback para nota por substring se encontrada
    if (notaRel && notas.has(notaRel)) {
      const n = notas.get(notaRel);
      const ent = entidadesReg.get(n.id) || entPorCaminho.get(normCaminho(notaRel)) || null;
      return { ehArquivo: true, ent, rel: notaRel, nota: n };
    }
    return null;
  }

  // Resolve pasta real de destino no disco para uma entidade (compatível com Bedrock.exe)
  function resolverDestinoEscrita(entidadeEntrada) {
    const alvo = resolverEscopo(entidadeEntrada, true);
    if (alvo) {
      const ent = entidadesReg.get(alvo.id);
      let dirRel = (ent?.caminho || alvo.caminhoDir || alvo.key).replace(/\\/g, '/');
      if (dirRel.endsWith('.md')) dirRel = dirname(dirRel);
      const slug = slugEstado(alvo.id);
      return { alvo, dirRel, slug, rotulo: alvo.key };
    }
    const limpo = String(entidadeEntrada || 'Entrada').replace(/[<>:"|?*]+/g, '').trim() || 'Entrada';
    const slug = slugEstado(limpo.split('/').pop()) || 'entrada';
    return { alvo: null, dirRel: limpo, slug, rotulo: limpo };
  }

  // O Registro-Decisoes é uma vista gerada do estado (porteiro.mjs): reescrito inteiro a cada mudança dele, nunca à mão.
  // Fica registrado no .bedrock/entidades.json como nota da entidade (compatível com o app).
  function regenerarRegistro(entidade) {
    const { alvo, dirRel, slug, rotulo } = resolverDestinoEscrita(entidade);
    const arqEst = join(pasta, '.bedrock', 'estado', `${slug}.json`);
    if (!existsSync(arqEst)) return null;
    const est = JSON.parse(lerTextoSeguro(arqEst));
    const { abs, rel } = garantirDentroDaPasta(pasta, `${dirRel}/Registro-Decisoes.md`);
    const id = (existsSync(abs) && parsearNota(lerTextoSeguro(abs)).fm.id) || `${slug}-registro-decisoes`;
    escreverAtomico(abs, registroMarkdown(est, { id, entidade: slug, rotulo, hoje: hojeIso() }));
    const regDisco = carregarRegistroDisco();
    if (regDisco) {
      registrarNotaNoRegistro(regDisco, {
        id,
        tipo: 'nota',
        titulo: 'Registro-Decisoes',
        frase: `Decisões, fatos e pendências de ${rotulo}, gerados do estado do projeto.`,
        casaId: alvo?.id || null,
        relPath: rel,
      });
      salvarRegistroDisco(regDisco);
    }
    return rel;
  }

  // De quem é a afirmação, na linha que o modelo lê: só quando não é do agente.
  const deQuem = a => { const q = String(a.quemDisse || '').replace(/ \(.*$/, ''); return q && q !== 'agente' ? ` | ${q}` : ''; };

  // ---------- Operação 4: anotar() ----------
  async function anotar({ entidade, texto, tipo = 'fato', substitui = null, quem = null, quemDisse = assinar(quem), titulo = null, fonte = null }) {
    const t0 = performance.now();
    const segredo = detectarSegredo(texto);
    if (segredo) {
      throw new Error(`Escrita bloqueada: detectado possível segredo (${segredo}). Remova ou redija antes de gravar no Bedrock.`);
    }

    const { alvo: alvoEsc, dirRel, slug, rotulo } = resolverDestinoEscrita(entidade);
    // Um nome que não é entidade criaria uma pasta solta na raiz com um Registro órfão.
    if (!alvoEsc) throw new Error(`Entidade "${entidade}" não encontrada: anote numa frente ou projeto que existe (veja orientar ou escopo) ou crie com organizar(acao="criar").`);
    const data = hojeIso();
    let idPasso = `${slug}-${tipo}-${sha(texto + data).slice(0, 8)}`;
    // De onde a afirmação veio (a nota da fonte e a seção), como o estado guarda: quem lê o registro volta ao original.
    const fonteDoEstado = fonte?.caminho ? { fonte: { caminho: String(fonte.caminho).slice(0, 400), ...(fonte.bloco ? { bloco: String(fonte.bloco).slice(0, 80) } : {}) } } : {};

    // 1. Lê .bedrock/estado/<slug>.json e resolve o substitui antes de gravar qualquer coisa
    const dirEstado = join(pasta, '.bedrock', 'estado');
    mkdirSync(dirEstado, { recursive: true });
    const arqEstado = join(dirEstado, `${slug}.json`);
    let estado = existsSync(arqEstado)
      ? JSON.parse(lerTextoSeguro(arqEstado))
      : {
          versao: 1,
          projeto: alvoEsc.id,
          titulo: rotulo,
          apelidos: [slug],
          frentes: [],
          atualizado: data,
          resumo: '',
          agora: [],
          decisoes: [],
          emAberto: [],
          ligadoA: [],
          indice: { notas: [], fontes: [], prs: [] },
          livre: '',
        };

    // substitui aceita id ou trecho do texto, mas grava sempre o id: é o que o estado aceita.
    const todos = [...(estado.decisoes || []), ...(estado.agora || []), ...(estado.emAberto || [])];
    // O mesmo texto no mesmo dia é a mesma anotação, menos quando ela já foi encerrada: aí voltou a valer, e é outra.
    for (let n = 2; todos.some(x => x.id === idPasso && x.validaAte); n++) idPasso = `${slug}-${tipo}-${sha(`${texto}${data}#${n}`).slice(0, 8)}`;
    // Sem substitui, o registro novo não fecha nenhum antigo: os vigentes mais parecidos voltam no retorno para o agente conferir.
    const stemsNovo = stemsDe(texto);
    const parecidos = substitui ? [] : todos
      .filter(x => !x.validaAte && x.id !== idPasso && x.texto)
      .map(x => { const s = stemsDe(x.texto); const comuns = [...stemsNovo].filter(t => s.has(t)).length; return { x, comuns, nota: comuns / Math.max(1, Math.min(stemsNovo.size, s.size)) }; })
      .filter(p => p.comuns >= 4 && p.nota >= 0.4)
      .sort((a, b) => b.nota - a.nota || b.comuns - a.comuns)
      .slice(0, 3)
      .map(({ x }) => ({ id: x.id, tipo: x.tipo === 'intencao' ? 'em aberto' : x.tipo, data: x.data || '', titulo: x.titulo || tituloDe(x.texto) }));
    const repetido = todos.find(x => x.id === idPasso);
    let itemSubstituido = null;
    let idSubstituido = repetido?.substitui;
    if (substitui && !repetido) {
      const vigentes = todos.filter(x => !x.validaAte);
      const porId = vigentes.filter(x => x.id === substitui);
      const achados = porId.length ? porId : vigentes.filter(x => norm(x.texto).includes(norm(substitui)));
      if (achados.length !== 1) {
        throw new Error(achados.length
          ? `substitui "${substitui}" casa com mais de um item vigente em ${rotulo}: ${achados.map(x => x.id).join(', ')}. Passe o id do item.`
          : `substitui "${substitui}" não casa com nenhum item vigente em ${rotulo}. Passe o id ou um trecho do texto.`);
      }
      const alvo = achados[0];
      alvo.validaAte = data;
      idSubstituido = alvo.id;
      itemSubstituido = { id: alvo.id || null, texto: alvo.texto, data: alvo.data || '' };
    }

    // 2. Append idempotente na .bedrock/linha/<slug>.jsonl
    const dirLinha = join(pasta, '.bedrock', 'linha');
    mkdirSync(dirLinha, { recursive: true });
    const arqLinha = join(dirLinha, `${slug}.jsonl`);
    const linhaObj = { id: idPasso, data, tipo, texto, quemDisse, substitui: idSubstituido, ...fonteDoEstado };
    const jaExiste = existsSync(arqLinha) && lerTextoSeguro(arqLinha).includes(`"id":"${idPasso}"`);
    if (!jaExiste) appendFileSync(arqLinha, JSON.stringify(linhaObj) + '\n', 'utf8');

    // 3. Atualiza o estado
    estado.atualizado = data;
    const campo = tipo === 'decisao' ? 'decisoes' : tipo === 'em_aberto' ? 'emAberto' : 'agora';
    if (!Array.isArray(estado[campo])) estado[campo] = [];
    if (!repetido) {
      estado[campo].unshift({
        id: idPasso,
        tipo: tipo === 'em_aberto' ? 'intencao' : tipo,
        texto,
        quemDisse,
        firmeza: tipo === 'decisao' ? 'decidido' : 'dito',
        origem: 'lido',
        data,
        validaAte: null,
        substitui: idSubstituido,
        ...fonteDoEstado,
      });
    }
    escreverAtomico(arqEstado, JSON.stringify(estado, null, 2));

    // 4. O Registro-Decisoes.md da pasta da entidade é uma vista gerada do estado: reescrito inteiro, com a anotação nova.
    const relReg = regenerarRegistro(entidade);
    const bs = indexarNotaMemoria(relReg);
    await garantirVetores(bs);
    religarERemontarMatriz();

    return {
      texto: `gravado: ${idPasso} em ${rotulo} (${tipo}${idSubstituido ? `, substituiu ${idSubstituido}` : ''})\nindexado: ${relReg} (${bs.length} blocos) + .bedrock/estado/${slug}.json${parecidos.length ? `\nregistros vigentes parecidos em ${rotulo}, que continuam valendo (confira se o novo muda algum; para fechar um, grave de novo com substitui=<id>, com o texto ajustado, pois texto igual no mesmo dia é ignorado):\n${parecidos.map(p => `- [${p.id} | ${p.tipo} | ${p.data}] ${p.titulo}`).join('\n')}` : ''}\npróximo: já pesquisável e sincronizado com o app.`,
      dados: {
        vista: 'escrita',
        operacao: 'anotar',
        id: idPasso,
        entidade: rotulo,
        cor: corDaEntidade(alvoEsc?.id || slug),
        tipo,
        titulo: String(titulo || '').trim() || tituloDe(texto),
        texto,
        substitui: idSubstituido || null,
        parecidos,
        substituido: itemSubstituido,
        diff: itemSubstituido ? { antes: itemSubstituido.texto, depois: texto, dataAntes: itemSubstituido.data } : null,
        data,
        arquivo: relReg,
        estadoArquivo: `.bedrock/estado/${slug}.json`,
        blocos: bs.length,
      },
      ms: performance.now() - t0,
    };
  }

  // ---------- Operação 5: escrever() ----------
  async function escrever({
    entidade,
    titulo,
    caminho = null,
    conteudo,
    resumo = '',
    apelidos = [],
    tipo = 'nota',
    vigencia = 'vigente',
    substitui = null,
  }) {
    const t0 = performance.now();
    const segredo = detectarSegredo(`${titulo}\n${resumo}\n${conteudo}`);
    if (segredo) {
      throw new Error(`Escrita bloqueada: detectado possível segredo (${segredo}). Remova ou redija antes de gravar no Bedrock.`);
    }

    const { alvo: alvoEsc, dirRel, slug, rotulo } = resolverDestinoEscrita(entidade);
    const data = hojeIso();
    const nomeArq = `${nomeSeguro(titulo)}.md`;
    const relBruto = caminho ? caminho.replace(/^[\\/]+/, '').replace(/\\/g, '/') : `${dirRel}/${nomeArq}`;
    const pedido = garantirDentroDaPasta(pasta, relBruto), { abs, rel } = garantirDentroDaPasta(pasta, relative(pasta, mesmoNomeNoDisco(pedido.abs) ?? pedido.abs));

    // Preserva id existente se estiver atualizando a mesma nota
    let id = `${slugId(slug)}/${slugId(titulo)}`;
    let jaExistia = false;
    if (existsSync(abs)) {
      jaExistia = true;
      const { fm: fmAntigo } = parsearNota(lerTextoSeguro(abs));
      if (fmAntigo.id) id = fmAntigo.id;
    } else if (entidadesReg.has(id)) {
      id = novoIdSeguro([slug, titulo], new Set(entidadesReg.keys()));
    }

    const apelidosNorm = Array.isArray(apelidos)
      ? apelidos
      : String(apelidos || '').split(',').map(s => s.trim()).filter(Boolean);
    const fmObj = {
      id,
      tipo,
      entidade: slug,
      vigencia,
      atualizado: data,
      resumo: resumo || extrairResumo({}, conteudo),
      apelidos: apelidosNorm,
    };
    const corpoLimpo = String(conteudo).replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').trim();
    escreverAtomico(abs, `${serializarFrontmatter(fmObj)}${corpoLimpo}\n`);

    const regDisco = carregarRegistroDisco();
    if (regDisco) {
      registrarNotaNoRegistro(regDisco, {
        id,
        tipo: tipo === 'pessoa' ? 'pessoa' : 'nota',
        titulo,
        frase: fmObj.resumo,
        casaId: alvoEsc?.id || null,
        relPath: rel,
        apelidos: apelidosNorm,
      });
      salvarRegistroDisco(regDisco);
    }

    const reindexar = [rel];
    let notaSubstituida = null;
    if (substitui) {
      const cVelha = resolverAlvo(substitui);
      if (cVelha && cVelha !== rel) {
        const { abs: absVelha } = garantirDentroDaPasta(pasta, cVelha);
        const bruta = lerTextoSeguro(absVelha);
        const { fm: fmV, corpo: corpoV } = parsearNota(bruta);
        fmV.vigencia = 'substituida';
        fmV.status = 'substituida';
        fmV.substituida_por = id;
        fmV.atualizado = data;
        escreverAtomico(absVelha, `${serializarFrontmatter(fmV)}> [!warning] Substituída por [[${titulo}]] em ${data}.\n\n${corpoV.trim()}\n`);
        reindexar.push(cVelha);
        notaSubstituida = cVelha;
      }
    }

    const novosBlocos = [];
    for (const c of reindexar) novosBlocos.push(...indexarNotaMemoria(c));
    await garantirVetores(novosBlocos);
    religarERemontarMatriz();

    return {
      texto: `escrito: ${rel} (id: ${id}, ${novosBlocos.length} blocos indexados${jaExistia ? ', atualizada' : ', criada'})${notaSubstituida ? `\nsubstituída: ${notaSubstituida} -> vigencia=substituida` : ''}\npróximo: já visível em buscar(), escopo("${rotulo}") e no app.`,
      dados: {
        vista: 'escrita',
        operacao: 'escrever',
        id,
        entidade: rotulo,
        cor: corDaEntidade(alvoEsc?.id || slug),
        titulo,
        tipo,
        vigencia,
        resumo: fmObj.resumo,
        data,
        arquivo: rel,
        blocos: novosBlocos.length,
        notaSubstituida,
        diff: notaSubstituida ? { antes: notaSubstituida, depois: rel } : null,
      },
      ms: performance.now() - t0,
    };
  }

  // ---------- Operação 6: revisar() - Deck estilo Tinder de afirmações incertas/conflitantes/abertas ----------
  function calcularIdadeDias(dataIso) {
    if (!dataIso || !/^\d{4}-\d{2}-\d{2}/.test(String(dataIso))) return null;
    const t = Date.parse(String(dataIso).slice(0, 10));
    if (Number.isNaN(t)) return null;
    return Math.max(0, Math.round((Date.now() - t) / 86_400_000));
  }

  function lerDecisoesIdentidade() {
    const p = join(pasta, '.bedrock', 'identidades-decisoes.json');
    if (!existsSync(p)) return { ignoradas: [], resolvidas: {} };
    try {
      const j = JSON.parse(lerTextoSeguro(p));
      return {
        ignoradas: Array.isArray(j.ignoradas) ? j.ignoradas : [],
        resolvidas: j.resolvidas && typeof j.resolvidas === 'object' ? j.resolvidas : {},
      };
    } catch {
      return { ignoradas: [], resolvidas: {} };
    }
  }

  function salvarDecisoesIdentidade(dec) {
    const p = join(pasta, '.bedrock', 'identidades-decisoes.json');
    escreverAtomico(p, JSON.stringify(dec, null, 2));
    return '.bedrock/identidades-decisoes.json';
  }

  // O que a migração do Obsidian achou na fonte e o estado gerado não tem (app/src/migracao/lacunas.ts): um arquivo por vault em
  // .bedrock/lacunas/, escrito pela importação; as respostas ficam à parte, para a importação poder reescrever a lista sem perdê-las.
  const arqLacunasResolvidas = () => join(pasta, '.bedrock', 'lacunas-resolvidas.json');
  function lacunasDaMigracao() {
    const dir = join(pasta, '.bedrock', 'lacunas');
    if (!existsSync(dir)) return [];
    let resolvidas = {};
    try { resolvidas = JSON.parse(lerTextoSeguro(arqLacunasResolvidas())); } catch { /* nenhuma resposta ainda */ }
    const todas = [];
    for (const f of readdirSync(dir).filter(x => x.endsWith('.json')).sort()) {
      try {
        for (const c of JSON.parse(lerTextoSeguro(join(dir, f))).candidatos || []) {
          if (c?.id && c.texto && c.projeto) todas.push({ ...c, resolvida: resolvidas[c.id] || null });
        }
      } catch { /* arquivo ilegível: ignora este vault */ }
    }
    return todas;
  }
  function resolverLacuna(id, situacao) {
    let atual = {};
    try { atual = JSON.parse(lerTextoSeguro(arqLacunasResolvidas())); } catch { /* primeira resposta */ }
    atual[id] = situacao;
    escreverAtomico(arqLacunasResolvidas(), JSON.stringify(atual, null, 2));
    return '.bedrock/lacunas-resolvidas.json';
  }

  // Detector determinístico de menções ambíguas de pessoas (zero LLM) para o deck Tinder
  function coletarCandidatosIdentidade(alvoEscopo) {
    if (!nomesAmbiguosPessoa.size) return [];
    const { ignoradas, resolvidas } = lerDecisoesIdentidade();
    const ignoradasSet = new Set(ignoradas);
    const out = [];
    const vistosNotaTermo = new Set();

    // Pré-compila regexes para cada primeiro nome/apelido ambíguo (ex.: Pedro, Enzo, Felipe, Rafael)
    const regras = [];
    for (const [kNorm, info] of nomesAmbiguosPessoa.entries()) {
      // Exige >= 4 letras ou acento (ex.: Pedro, Enzo, Vitor, Rafael, Felipe, Danilo, Tomás) e ignora termos comuns de texto
      if (kNorm.length < 4 || /^(sobre|nota|dados|casa|texto|projeto|frente|cargo|area|time|grupo|lider)$/.test(kNorm)) continue;
      // Lista de sobrenomes/palavras seguintes que já desambiguam o termo (ex.: "Pedro Alves", "Pedro Moura", "Pedro Vitor")
      const palavrasSeguintes = new Set();
      for (const p of info.pessoas) {
        const toks = norm(String(p.titulo || '').replace(/\([^)]*\)/g, '')).split(/\s+/).filter(Boolean);
        for (let i = 1; i < toks.length; i++) if (toks[i].length >= 3) palavrasSeguintes.add(toks[i]);
        for (const ap of p.apelidos || []) {
          const at = norm(ap).split(/\s+/).filter(Boolean);
          if (at.length >= 2 && at[0] === kNorm) palavrasSeguintes.add(at[1]);
        }
      }
      // Variantes acentuadas simples para match case-sensitive com inicial maiúscula no texto
      const baseEsc = info.termo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const baseAscii = kNorm.charAt(0).toUpperCase() + kNorm.slice(1);
      const formas = [...new Set([info.termo, baseAscii])].map(f => f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
      regras.push({
        kNorm,
        termo: info.termo,
        pessoas: info.pessoas,
        palavrasSeguintes,
        rx: new RegExp(`(^|[^\\p{L}\\p{N}_/\\[])(${formas})(?=$|[^\\p{L}\\p{N}_])`, 'gu'),
      });
    }

    for (const n of notas.values()) {
      if (n.vigencia !== 'vigente') continue;
      if (n.tipoEntidade === 'pessoa') continue;
      if (basename(n.caminho).toLowerCase() === 'registro-decisoes.md') continue;
      if (alvoEscopo && !notaPertenceAlvo(n, alvoEscopo)) continue;

      const linhas = n.corpo.split(/\r?\n/);
      let emCodigo = false;
      for (const linhaRaw of linhas) {
        if (/^\s*```/.test(linhaRaw)) { emCodigo = !emCodigo; continue; }
        if (emCodigo) continue;
        const linha = linhaRaw.trim();
        if (linha.length < 18 || /^#{1,4}\s/.test(linha) || /^\|[-\s|:]+\|$/.test(linha)) continue;
        // Remove código inline, URLs e wikilinks já resolvidos para testar apenas menções soltas
        const linhaSemLinks = linha
          .replace(/`[^`]*`/g, ' ')
          .replace(/https?:\/\/\S+/g, ' ')
          .replace(/\[\[[^\]]+\]\]/g, ' ');

        for (const r of regras) {
          const chaveNT = `${n.caminho}::${r.kNorm}`;
          if (vistosNotaTermo.has(chaveNT)) continue;
          r.rx.lastIndex = 0;
          let m;
          let achouAmbiguo = false;
          while ((m = r.rx.exec(linhaSemLinks)) !== null) {
            const posIni = m.index + m[1].length;
            const antes = linhaSemLinks.slice(Math.max(0, posIni - 10), posIni);
            const depois = linhaSemLinks.slice(posIni + m[2].length, posIni + m[2].length + 28);
            // Evita topônimos ("São Carlos", "Santa ...", "Santo ...")
            if (/\b(?:s[aã]o|santa|santo)\s+$/i.test(antes)) continue;
            // Se a palavra logo depois já é o sobrenome/identificador de um candidato, já está desambiguado
            const mProx = depois.match(/^\s+(?:d[eao]s?\s+)?([\p{L}]{3,})/u);
            if (mProx && r.palavrasSeguintes.has(norm(mProx[1]))) continue;
            achouAmbiguo = true;
            break;
          }
          if (!achouAmbiguo) continue;

          const trechoLimpo = linha.replace(/^[-*>\s|]+/, '').replace(/\s+/g, ' ').trim();
          const textoCard = trechoLimpo.length > 220 ? `${trechoLimpo.slice(0, 217)}...` : trechoLimpo;
          const uid = `id:${sha(`${n.caminho}:${r.kNorm}:${norm(textoCard.slice(0, 80))}`).slice(0, 12)}`;
          if (ignoradasSet.has(uid) || resolvidas[uid]) continue;

          vistosNotaTermo.add(chaveNT);
          // Ordena candidatos priorizando quem já participa do escopo desta nota
          const candsOrd = r.pessoas.map(p => {
            const noEscopo = paisDe.get(p.id)?.has(n.escopoId) || paisDe.get(p.id)?.has(n.frenteId) || Boolean(p.papeis?.[n.escopoId] || p.papeis?.[n.frenteId]);
            const papelCtx = p.papeis?.[n.escopoId]
              || p.papeis?.[n.frenteId]
              || (p.papeis ? Object.values(p.papeis)[0] : '')
              || p.frase
              || '';
            return { id: p.id, titulo: p.titulo, papel: papelCtx.slice(0, 90), _ord: noEscopo ? 0 : 1 };
          }).sort((a, b) => a._ord - b._ord).map(({ _ord: _, ...c }) => c);

          out.push({
            uid,
            prio: 1,
            origemTipo: 'vinculo_identidade',
            entidadeId: n.escopoId,
            entidadeTitulo: n.escopo,
            cor: corDaEntidade(n.escopoId),
            categoria: 'identidade',
            termoAmbiguo: r.termo,
            candidatos: candsOrd,
            texto: textoCard,
            data: n.data || '',
            idadeDias: calcularIdadeDias(n.data),
            quemDisse: n.titulo,
            fonteCaminho: n.caminho,
            campoEstado: null,
            itemId: r.kNorm,
          });
        }
      }
    }

    // Também varre itens vigentes em .bedrock/estado/*.json (ex.: "discutido pela Marina e pelo Pedro")
    const dirEstId = join(pasta, '.bedrock', 'estado');
    if (existsSync(dirEstId)) {
      for (const arq of readdirSync(dirEstId).filter(f => f.endsWith('.json')).sort()) {
        let j;
        try { j = JSON.parse(lerTextoSeguro(join(dirEstId, arq))); } catch { continue; }
        const entId = j.projeto || basename(arq, '.json');
        const entObj = entidadesReg.get(entId);
        const titEnt = entObj?.titulo || j.titulo || entId;
        if (alvoEscopo && entId !== alvoEscopo.id && acharFrenteRaiz(entId)?.id !== alvoEscopo.id) continue;
        for (const campo of ['decisoes', 'agora', 'emAberto']) {
          for (const item of j[campo] || []) {
            if (!item || item.validaAte || !item.texto) continue;
            const txtSemLinks = String(item.texto).replace(/\[\[[^\]]+\]\]/g, ' ');
            for (const r of regras) {
              const chaveET = `est:${entId}:${item.id || sha(item.texto).slice(0, 6)}:${r.kNorm}`;
              if (vistosNotaTermo.has(chaveET)) continue;
              r.rx.lastIndex = 0;
              let m;
              let achouAmbiguo = false;
              while ((m = r.rx.exec(txtSemLinks)) !== null) {
                const posIni = m.index + m[1].length;
                const antes = txtSemLinks.slice(Math.max(0, posIni - 10), posIni);
                const depois = txtSemLinks.slice(posIni + m[2].length, posIni + m[2].length + 28);
                if (/\b(?:s[aã]o|santa|santo)\s+$/i.test(antes)) continue;
                const mProx = depois.match(/^\s+(?:d[eao]s?\s+)?([\p{L}]{3,})/u);
                if (mProx && r.palavrasSeguintes.has(norm(mProx[1]))) continue;
                achouAmbiguo = true;
                break;
              }
              if (!achouAmbiguo) continue;
              const textoCard = String(item.texto).trim().slice(0, 220);
              const uid = `ide:${sha(`${entId}:${campo}:${item.id || ''}:${r.kNorm}`).slice(0, 12)}`;
              if (ignoradasSet.has(uid) || resolvidas[uid]) continue;
              vistosNotaTermo.add(chaveET);
              const candsOrd = r.pessoas.map(p => {
                const noEscopo = paisDe.get(p.id)?.has(entId)
                  || Boolean(p.papeis && Object.keys(p.papeis).some(k => k === entId || acharFrenteRaiz(k)?.id === entId));
                const papelCtx = (p.papeis && (p.papeis[entId] || Object.entries(p.papeis).find(([k]) => acharFrenteRaiz(k)?.id === entId)?.[1] || Object.values(p.papeis)[0]))
                  || p.frase || '';
                return { id: p.id, titulo: p.titulo, papel: papelCtx.slice(0, 90), _ord: noEscopo ? 0 : 1 };
              }).sort((a, b) => a._ord - b._ord).map(({ _ord: _, ...c }) => c);
              out.push({
                uid,
                prio: 1,
                origemTipo: 'vinculo_identidade',
                entidadeId: entId,
                entidadeTitulo: titEnt,
                cor: corDaEntidade(entId),
                categoria: 'identidade',
                termoAmbiguo: r.termo,
                candidatos: candsOrd,
                texto: textoCard,
                data: item.data || '',
                idadeDias: calcularIdadeDias(item.data),
                quemDisse: item.quemDisse || '',
                fonteCaminho: `.bedrock/estado/${basename(arq)}`,
                campoEstado: campo,
                itemId: item.id || r.kNorm,
              });
            }
          }
        }
      }
    }
    return out;
  }

  function revisar({ escopo = null, limite = 8, foco = 'tudo' } = {}) {
    const t0 = performance.now();
    const lim = Math.max(1, Math.min(20, Number(limite) || 8));
    const alvoEscopo = escopo ? resolverEscopo(escopo, true) : null;

    const entidadePassaFiltro = entId => {
      if (!alvoEscopo) return true;
      if (entId === alvoEscopo.id) return true;
      if (alvoEscopo.tipo === 'frente') {
        const frente = acharFrenteRaiz(entId);
        return frente?.id === alvoEscopo.id;
      }
      // Sobe na árvore para checar se pertence ao escopo
      let cur = entId;
      const vistos = new Set();
      while (cur && !vistos.has(cur)) {
        vistos.add(cur);
        if (cur === alvoEscopo.id) return true;
        cur = paiDe.get(cur);
      }
      return false;
    };

    const candidatos = [];

    if (foco !== 'identidade' && foco !== 'migracao') {
      // 1. Itens 'conflito' e 'incerto' das entidades (.bedrock/entidades.json)
      for (const ent of entidadesReg.values()) {
        if (!Array.isArray(ent.itens) || !ent.itens.length) continue;
        if (!entidadePassaFiltro(ent.id)) continue;
        const cor = corDaEntidade(ent.id);
        const dataEnt = ent.mudouEm ? String(ent.mudouEm).slice(0, 10) : '';
        ent.itens.forEach((par, idx) => {
          const [stItem, txtItem] = Array.isArray(par) ? par : [];
          if (stItem !== 'conflito' && stItem !== 'incerto') return;
          if (!txtItem || !String(txtItem).trim()) return;
          candidatos.push({
            uid: `ent:${ent.id}:${idx}:${sha(txtItem).slice(0, 6)}`,
            prio: stItem === 'conflito' ? 0 : 1,
            origemTipo: 'entidade_item',
            entidadeId: ent.id,
            entidadeTitulo: ent.titulo,
            cor,
            categoria: stItem,
            texto: String(txtItem).trim(),
            data: dataEnt,
            idadeDias: calcularIdadeDias(dataEnt),
            quemDisse: '',
            fonteCaminho: null,
            campoEstado: null,
            itemId: String(idx),
          });
        });
      }

      // 2. Afirmações não confirmadas ('dito') e pendências 'emAberto' nos arquivos .bedrock/estado/*.json
      const dirEst = join(pasta, '.bedrock', 'estado');
      if (existsSync(dirEst)) {
        for (const arq of readdirSync(dirEst).filter(f => f.endsWith('.json')).sort()) {
          let j;
          try { j = JSON.parse(lerTextoSeguro(join(dirEst, arq))); } catch { continue; }
          const entId = j.projeto || basename(arq, '.json');
          if (!entidadePassaFiltro(entId)) continue;
          const ent = entidadesReg.get(entId);
          const tituloEnt = ent?.titulo || j.titulo || entId;
          const cor = corDaEntidade(entId);

          const coletarLista = (lista, campo, prioBase, categoria) => {
            if (!Array.isArray(lista)) return;
            for (const item of lista) {
              if (!item || item.validaAte || !item.texto) continue;
              if (campo !== 'emAberto' && (item.firmeza === 'decidido' || item.firmeza === 'executado')) continue;
              const fonteRaw = item.fonte?.caminho || '';
              const fonteRes = fonteRaw ? resolverAlvo(basename(fonteRaw)) : null;
              candidatos.push({
                uid: `est:${entId}:${campo}:${item.id || sha(item.texto).slice(0, 8)}`,
                prio: prioBase,
                origemTipo: 'estado_item',
                entidadeId: entId,
                entidadeTitulo: tituloEnt,
                cor,
                categoria,
                texto: String(item.texto).trim(),
                data: item.data || '',
                idadeDias: calcularIdadeDias(item.data),
                quemDisse: item.quemDisse || '',
                fonteCaminho: fonteRes || null,
                fonteRotulo: fonteRaw ? basename(fonteRaw, '.md') : '',
                campoEstado: campo,
                itemId: item.id || '',
              });
            }
          };

          coletarLista(j.decisoes, 'decisoes', 2, 'nao_confirmada');
          coletarLista(j.agora, 'agora', 2, 'nao_confirmada');
          coletarLista(j.emAberto, 'emAberto', 3, 'em_aberto');
        }
      }

      // 2b. Propostas do Porteiro (porteiro.mjs): o que ele leu com confiança média, ou o que fecharia um item do dono.
      for (const p of propostasPendentes(pasta)) {
        if (!entidadePassaFiltro(p.entidade)) continue;
        candidatos.push({
          uid: `prop:${p.id}`,
          prio: 1,
          origemTipo: 'porteiro_proposta',
          entidadeId: p.entidade,
          entidadeTitulo: entidadesReg.get(p.entidade)?.titulo || p.entidade,
          cor: corDaEntidade(p.entidade),
          categoria: 'proposta',
          texto: p.texto,
          diff: p.diff,
          motivo: p.motivo,
          data: p.dataEntrada || '',
          idadeDias: calcularIdadeDias(p.dataEntrada),
          quemDisse: 'Porteiro',
          fonteCaminho: null,
          campoEstado: null,
          itemId: p.id,
        });
      }
    }

    // 2c. O que a migração do Obsidian deixou de fora do estado (datas, horários, condições, pendências): a pessoa escolhe o que entra.
    if (foco !== 'identidade') {
      for (const c of lacunasDaMigracao()) {
        if (c.resolvida || !entidadesReg.has(c.projeto) || !entidadePassaFiltro(c.projeto)) continue;
        candidatos.push({
          uid: `lac:${c.id}`,
          prio: 3,
          origemTipo: 'migracao_lacuna',
          entidadeId: c.projeto,
          entidadeTitulo: entidadesReg.get(c.projeto).titulo,
          cor: corDaEntidade(c.projeto),
          categoria: 'lacuna',
          texto: String(c.texto),
          sinais: Array.isArray(c.sinais) ? c.sinais : [],
          tipoLacuna: c.tipo,
          data: '',
          idadeDias: null,
          quemDisse: 'Obsidian',
          fonteCaminho: c.caminho || null,
          fonteSecao: c.secao || '',
          fonteRotulo: [basename(String(c.caminho || ''), '.md'), c.secao].filter(Boolean).join(' · '),
          campoEstado: null,
          itemId: c.id,
        });
      }
    }

    // 3. Menções ambíguas de pessoas sem link (desambiguação sameAs / identidade no Tinder)
    const candsId = foco === 'migracao' ? [] : coletarCandidatosIdentidade(alvoEscopo);
    candidatos.push(...candsId);

    // Ordena por prioridade (conflito -> incerto -> nao_confirmada -> em_aberto) e mais antigo primeiro
    candidatos.sort((a, b) => (a.prio - b.prio) || ((b.idadeDias ?? -1) - (a.idadeDias ?? -1)));

    // Diversificação round-robin por entidade quando não houver filtro estreito (evita 8 cards do mesmo projeto)
    const selecionados = [];
    if (!alvoEscopo || alvoEscopo.tipo === 'frente') {
      const porPrio = [0, 1, 2, 3].map(p => candidatos.filter(c => c.prio === p));
      for (const grupo of porPrio) {
        if (selecionados.length >= lim) break;
        const filas = new Map();
        for (const c of grupo) {
          if (!filas.has(c.entidadeId)) filas.set(c.entidadeId, []);
          filas.get(c.entidadeId).push(c);
        }
        let adicionou = true;
        while (adicionou && selecionados.length < lim) {
          adicionou = false;
          for (const fila of filas.values()) {
            if (fila.length && selecionados.length < lim) {
              selecionados.push(fila.shift());
              adicionou = true;
            }
          }
        }
      }
    } else {
      selecionados.push(...candidatos.slice(0, lim));
    }

    // Enriquece apenas os cards selecionados (<=20) com contexto real via FTS5 (< 2 ms) para o drawer "Ver contexto"
    const buscarContextoDoCard = card => {
      // A fonte do candidato da migração já é conhecida: o card mostra o trecho dela, sem busca por termos.
      if (card.origemTipo === 'migracao_lacuna') {
        const n = notas.get(card.fonteCaminho);
        return { ...card, entidadeResumo: '', contextoNota: n ? { caminho: n.caminho, titulo: n.titulo, secao: card.fonteSecao || '', data: n.data || '', vigencia: n.vigencia, trecho: card.texto } : null };
      }
      const ent = entidadesReg.get(card.entidadeId);
      const alvoEnt = escoposPorId.get(card.entidadeId) || resolverEscopo(card.entidadeTitulo, true);
      const entidadeResumo = ent?.frase || ent?.resumo || lerEstadoJson(card.entidadeId)?.resumo?.slice(0, 220) || '';

      // 1. Se já tem fonteCaminho resolvida, tenta achar o bloco mais próximo dentro dela
      const termos = extrairTermos(card.texto).slice(0, 7);
      const pontuarBloco = b => {
        const txt = norm(`${b.titulo} ${b.secao} ${b.texto}`);
        let hits = 0;
        for (const t of termos) {
          const s = stemPt(t);
          if (txt.includes(t) || (s.length >= 4 && txt.includes(s))) hits++;
        }
        return hits;
      };

      let melhorBloco = null;
      if (card.fonteCaminho && notas.has(card.fonteCaminho)) {
        const nFonte = notas.get(card.fonteCaminho);
        const ord = [...nFonte.blocos].sort((a, b) => pontuarBloco(b) - pontuarBloco(a));
        if (ord[0]) melhorBloco = ord[0];
      }

      // 2. Busca lexical FTS5 priorizando notas da mesma entidade/escopo
      if (!melhorBloco && termos.length) {
        const exprOr = termos.map(t => {
          const limpo = t.replace(/[^a-z0-9]/g, '');
          if (!limpo) return null;
          const s = stemPt(limpo);
          if (s !== limpo && s.length >= 4) return `("${limpo}" OR "${s}"*)`;
          return limpo.length >= 5 ? `"${limpo}"*` : `"${limpo}"`;
        }).filter(Boolean).join(' OR ');
        if (exprOr) {
          try {
            const rows = qFts.all(exprOr, 30);
            const noEscopo = [];
            for (const r of rows) {
              const b = blocosMap.get(r.bloco_id);
              if (!b) continue;
              const n = notas.get(b.caminho);
              if (alvoEnt && !notaPertenceAlvo(n, alvoEnt)) continue;
              const penVig = n.vigencia === 'vigente' ? 0 : -6;
              noEscopo.push({ b, sc: r.score + pontuarBloco(b) * 4 + penVig });
            }
            noEscopo.sort((a, b) => b.sc - a.sc);
            if (noEscopo[0]) melhorBloco = noEscopo[0].b;
          } catch { /* ignora sintaxe FTS */ }
        }
      }

      // 3. Fallback: primeira nota vigente da entidade
      if (!melhorBloco && alvoEnt) {
        const notaFallback = [...notas.values()].find(n => notaPertenceAlvo(n, alvoEnt) && n.vigencia === 'vigente' && n.blocos.length);
        if (notaFallback) melhorBloco = notaFallback.blocos[0];
      }

      const contextoNota = melhorBloco
        ? (() => {
            const n = notas.get(melhorBloco.caminho);
            return {
              caminho: n.caminho,
              titulo: n.titulo,
              secao: melhorBloco.secao || '',
              data: n.data || '',
              vigencia: n.vigencia,
              trecho: melhorBloco.texto.length > 420 ? melhorBloco.texto.slice(0, 417) + '...' : melhorBloco.texto,
            };
          })()
        : null;

      return {
        ...card,
        fonteCaminho: card.fonteCaminho || contextoNota?.caminho || null,
        entidadeResumo,
        contextoNota,
      };
    };

    const cardsEnriquecidos = selecionados.map(({ prio: _, ...resto }) => buscarContextoDoCard(resto));

    const resumoLinhas = cardsEnriquecidos.map((c, i) => `${i + 1}. [${c.categoria}] (${c.entidadeTitulo}${c.data ? `, ${c.data}` : ''}) ${c.texto}`);
    const texto = cardsEnriquecidos.length
      ? `Deck de revisão pronto (${cardsEnriquecidos.length} de ${candidatos.length} itens pendentes${alvoEscopo ? ` em ${alvoEscopo.key}` : ''}):\n${resumoLinhas.join('\n')}\n\nRevise nos cards acima e clique em "Rodar Porteiro" para consolidar na base.`
      : `Nenhum item incerto, contestado ou em aberto encontrado${alvoEscopo ? ` em ${alvoEscopo.key}` : ''}. Base limpa!`;

    return {
      texto,
      dados: {
        vista: 'revisar',
        escopoFiltro: alvoEscopo ? alvoEscopo.key : null,
        totalDisponiveis: candidatos.length,
        cards: cardsEnriquecidos,
      },
      ms: performance.now() - t0,
    };
  }

  // ---------- Operação 7: aplicarRevisao() - Porteiro aplica lote de decisões do deck ----------
  async function aplicarRevisao({ decisoes = [] } = {}) {
    const t0 = performance.now();
    if (!Array.isArray(decisoes) || !decisoes.length) {
      return {
        texto: 'Nenhuma decisão para o Porteiro aplicar.',
        dados: { vista: 'porteiro', confirmadas: 0, descartadas: 0, atualizadas: 0, arquivosTocados: [], comContexto: [] },
        ms: performance.now() - t0,
      };
    }

    // Validação de segredos antes de tocar no disco
    for (const d of decisoes) {
      if (d.contexto) {
        const seg = detectarSegredo(d.contexto);
        if (seg) throw new Error(`Porteiro bloqueou gravação: detectado possível segredo (${seg}). Remova antes de salvar.`);
      }
    }

    const data = hojeIso();
    let confirmadas = 0;
    let descartadas = 0;
    let atualizadas = 0;
    const arquivosTocados = new Set();
    const comContexto = [];
    const notasReindexar = new Set();

    // Carrega entidades.json se alguma decisão mexer em entidade_item
    const pReg = join(pasta, '.bedrock', 'entidades.json');
    let regJson = null;
    let regAlterado = false;
    const carregarRegEscrita = () => {
      if (!regJson && existsSync(pReg)) regJson = JSON.parse(lerTextoSeguro(pReg));
      return regJson;
    };

    const registrarNaLinha = (slug, tipo, texto, extra = {}) => {
      const dirLinha = join(pasta, '.bedrock', 'linha');
      mkdirSync(dirLinha, { recursive: true });
      const arqLinha = join(dirLinha, `${slug}.jsonl`);
      const idPasso = `${slug}-porteiro-${sha(texto + data + (extra.acao || '')).slice(0, 8)}`;
      appendFileSync(arqLinha, JSON.stringify({
        id: idPasso,
        data,
        tipo,
        texto,
        quemDisse: `${lerDono().nome} (Porteiro)`,
        ...extra,
      }) + '\n', 'utf8');
      arquivosTocados.add(`.bedrock/linha/${slug}.jsonl`);
      return idPasso;
    };

    // O texto que o dono escreve no deck vira afirmação dele no estado da entidade: entra no Registro gerado e na busca na hora.
    const gravarDoDeck = async (entidadeId, texto) => {
      const r = await anotar({ entidade: entidadeId, texto, tipo: 'decisao', quemDisse: `${lerDono().nome} (Porteiro)` });
      arquivosTocados.add(r.dados.estadoArquivo);
      arquivosTocados.add(r.dados.arquivo);
    };

    let decisoesId = null;
    let decisoesIdAlterado = false;
    const obterDecId = () => {
      if (!decisoesId) decisoesId = lerDecisoesIdentidade();
      return decisoesId;
    };

    for (const d of decisoes) {
      const acao = d.acao;
      if (!['confirmar', 'descartar', 'atualizar', 'vincular'].includes(acao)) continue;
      const slug = slugEstado(d.entidadeId || 'entrada') || 'entrada';
      const entTit = d.entidadeTitulo || d.entidadeId || slug;
      const textoNovo = String(d.contexto || '').trim();
      // A observação do deck vai junto com qualquer resposta; só "atualizar" a usa como texto novo.
      const obs = textoNovo && acao !== 'atualizar' ? ` Observação: ${textoNovo}` : '';

      if (d.origemTipo === 'vinculo_identidade') {
        const decId = obterDecId();
        if (acao === 'descartar') {
          if (!decId.ignoradas.includes(d.uid)) decId.ignoradas.push(d.uid);
          decisoesIdAlterado = true;
          descartadas++;
          registrarNaLinha(slug, 'fato', `Menção ignorada (não é vínculo): "${d.termoAmbiguo || ''}" em ${d.fonteCaminho || entTit}${obs}`, { acao: 'descartar' });
        } else if ((acao === 'vincular' || acao === 'confirmar') && d.alvoEntidadeId) {
          const alvoEnt = entidadesReg.get(d.alvoEntidadeId);
          const alvoTit = alvoEnt?.titulo || d.alvoEntidadeId;
          const termo = String(d.termoAmbiguo || '').trim();
          if (d.fonteCaminho && termo) {
            const { abs: absNota } = garantirDentroDaPasta(pasta, d.fonteCaminho);
            if (d.fonteCaminho.startsWith('.bedrock/estado/') && existsSync(absNota)) {
              try {
                const est = JSON.parse(lerTextoSeguro(absNota));
                const lista = Array.isArray(est[d.campoEstado]) ? est[d.campoEstado] : [];
                const item = lista.find(x => (d.itemId && x.id === d.itemId) || x.texto === d.textoOriginal);
                if (item && item.texto && !item.texto.includes(`[[${alvoTit}`)) {
                  const rxTermo = new RegExp(`(^|[^\\p{L}\\p{N}_/\\[])(${termo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?=$|[^\\p{L}\\p{N}_])`, 'u');
                  item.texto = item.texto.replace(rxTermo, (_t, antes, achado) => `${antes}[[${alvoTit}|${achado}]]`);
                  est.atualizado = data;
                  escreverAtomico(absNota, JSON.stringify(est, null, 2));
                  arquivosTocados.add(d.fonteCaminho);
                }
              } catch { /* ignora */ }
            } else if (existsSync(absNota)) {
              const bruto = lerTextoSeguro(absNota);
              const trechoRef = String(d.textoOriginal || '').replace(/\.\.\.$/, '').slice(0, 48).trim();
              const linhas = bruto.split('\n');
              const rxTermo = new RegExp(`(^|[^\\p{L}\\p{N}_/\\[])(${termo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?=$|[^\\p{L}\\p{N}_])`, 'u');
              let trocou = false;
              for (let i = 0; i < linhas.length; i++) {
                if (trechoRef && !linhas[i].includes(trechoRef)) continue;
                if (linhas[i].includes(`[[${alvoTit}`)) continue;
                const novaLn = linhas[i].replace(rxTermo, (_t, antes, achado) => `${antes}[[${alvoTit}|${achado}]]`);
                if (novaLn !== linhas[i]) {
                  linhas[i] = novaLn;
                  trocou = true;
                  break;
                }
              }
              if (trocou) {
                escreverAtomico(absNota, linhas.join('\n'));
                arquivosTocados.add(d.fonteCaminho);
                notasReindexar.add(d.fonteCaminho);
              }
            }
          }
          decId.resolvidas[d.uid] = d.alvoEntidadeId;
          decisoesIdAlterado = true;
          confirmadas++;
          registrarNaLinha(slug, 'fato', `Vínculo de identidade confirmado: "${termo || d.textoOriginal.slice(0, 40)}" -> ${alvoTit} (${d.fonteCaminho || entTit})${obs}`, { acao: 'vincular', alvo: d.alvoEntidadeId });
        } else if (acao === 'atualizar' && textoNovo) {
          decId.resolvidas[d.uid] = `contexto:${textoNovo.slice(0, 80)}`;
          decisoesIdAlterado = true;
          atualizadas++;
          await gravarDoDeck(d.entidadeId, textoNovo);
          comContexto.push({ entidade: entTit, antes: d.textoOriginal, depois: textoNovo, fonte: d.fonteCaminho || null });
        }
      } else if (d.origemTipo === 'entidade_item') {
        const reg = carregarRegEscrita();
        const ent = reg?.entidades?.[d.entidadeId];
        if (!ent || !Array.isArray(ent.itens)) continue;
        // Localiza por texto exato primeiro (mais seguro que índice caso dois itens mudem no mesmo lote)
        let pos = ent.itens.findIndex(par => Array.isArray(par) && par[1] === d.textoOriginal);
        if (pos < 0) {
          const idxNum = Number(d.itemId);
          if (Number.isInteger(idxNum) && ent.itens[idxNum]) pos = idxNum;
        }
        if (pos < 0) continue;

        if (acao === 'confirmar') {
          ent.itens[pos] = ['firme', ent.itens[pos][1]];
          ent.mudouEm = new Date().toISOString();
          regAlterado = true;
          confirmadas++;
          registrarNaLinha(slug, 'fato', `Confirmado como seguro: ${d.textoOriginal}${obs}`, { acao: 'confirmar' });
        } else if (acao === 'descartar') {
          ent.itens.splice(pos, 1);
          ent.mudouEm = new Date().toISOString();
          regAlterado = true;
          descartadas++;
          registrarNaLinha(slug, 'fato', `Descartado na revisão: ${d.textoOriginal}${obs}`, { acao: 'descartar' });
        } else if (acao === 'atualizar' && textoNovo) {
          ent.itens[pos] = ['firme', textoNovo.slice(0, 290)];
          ent.mudouEm = new Date().toISOString();
          regAlterado = true;
          atualizadas++;
          await gravarDoDeck(d.entidadeId, textoNovo);
          comContexto.push({ entidade: entTit, antes: d.textoOriginal, depois: textoNovo, fonte: d.fonteCaminho || null });
        }
      } else if (d.origemTipo === 'migracao_lacuna') {
        // Os dados vêm do arquivo da migração, não do deck: o que o cartão carrega não decide onde nem com que fonte grava.
        const c = lacunasDaMigracao().find(x => x.id === d.itemId && !x.resolvida && entidadesReg.has(x.projeto));
        if (!c) continue;
        if (acao === 'descartar') {
          arquivosTocados.add(resolverLacuna(c.id, 'recusada'));
          descartadas++;
          continue;
        }
        const texto = acao === 'atualizar' ? textoNovo : c.texto;
        if (!texto) continue;
        const r = await anotar({
          entidade: c.projeto, texto, tipo: c.tipo === 'pendencia' ? 'em_aberto' : 'fato', quemDisse: `${lerDono().nome} (revisão da migração)`,
          fonte: { caminho: c.caminho, bloco: c.secao },
        });
        arquivosTocados.add(r.dados.estadoArquivo);
        arquivosTocados.add(r.dados.arquivo);
        arquivosTocados.add(resolverLacuna(c.id, 'aceita'));
        if (acao === 'atualizar') { atualizadas++; comContexto.push({ entidade: entTit, antes: c.texto, depois: texto, fonte: c.caminho || null }); } else confirmadas++;
      } else if (d.origemTipo === 'porteiro_proposta') {
        const r = decidirProposta(pasta, d.itemId, acao, textoNovo, data);
        if (!r) continue;
        for (const a of r.arquivos) arquivosTocados.add(a);
        if (r.nota) notasReindexar.add(r.nota);
        if (acao === 'descartar') {
          descartadas++;
          registrarNaLinha(slug, 'fato', `Proposta do Porteiro recusada: ${d.textoOriginal}${obs}`, { acao: 'recusar_proposta', ref: d.itemId });
        } else if (acao === 'atualizar') {
          atualizadas++;
          registrarNaLinha(slug, 'fato', `Proposta do Porteiro aceita com outro texto: ${r.texto}`, { acao: 'aceitar_proposta', ref: d.itemId });
          comContexto.push({ entidade: entTit, antes: d.textoOriginal, depois: r.texto, fonte: null });
        } else {
          confirmadas++;
          registrarNaLinha(slug, 'fato', `Proposta do Porteiro aceita: ${r.texto}${obs}`, { acao: 'aceitar_proposta', ref: d.itemId });
        }
      } else if (d.origemTipo === 'estado_item') {
        const arqEst = join(pasta, '.bedrock', 'estado', `${slug}.json`);
        if (!existsSync(arqEst)) continue;
        let est;
        try { est = JSON.parse(lerTextoSeguro(arqEst)); } catch { continue; }
        const lista = Array.isArray(est[d.campoEstado]) ? est[d.campoEstado] : null;
        if (!lista) continue;
        const item = lista.find(x => (d.itemId && x.id === d.itemId) || x.texto === d.textoOriginal);
        if (!item) continue;

        est.atualizado = data;
        if (acao === 'confirmar') {
          item.firmeza = 'decidido';
          item.data = data;
          confirmadas++;
          registrarNaLinha(slug, 'fato', `Confirmado como vigente: ${item.texto}${obs}`, { acao: 'confirmar', ref: item.id });
        } else if (acao === 'descartar') {
          item.validaAte = data;
          descartadas++;
          registrarNaLinha(slug, 'fato', `Encerrado/não vale mais: ${item.texto}${obs}`, { acao: 'descartar', ref: item.id });
        } else if (acao === 'atualizar' && textoNovo) {
          item.validaAte = data;
          const novoId = `${slug}-rev-${sha(textoNovo + data).slice(0, 8)}`;
          const campoDest = d.campoEstado === 'emAberto' ? 'agora' : d.campoEstado;
          if (!Array.isArray(est[campoDest])) est[campoDest] = [];
          est[campoDest].unshift({
            id: novoId,
            tipo: campoDest === 'decisoes' ? 'decisao' : 'fato',
            texto: textoNovo,
            quemDisse: lerDono().nome,
            firmeza: 'decidido',
            origem: 'lido',
            data,
            validaAte: null,
            substitui: item.id || undefined,
          });
          atualizadas++;
          registrarNaLinha(slug, 'decisao', textoNovo, { acao: 'atualizar', substitui: item.id || d.textoOriginal });
          comContexto.push({ entidade: entTit, antes: d.textoOriginal, depois: textoNovo, fonte: d.fonteCaminho || null });
        }
        escreverAtomico(arqEst, JSON.stringify(est, null, 2));
        arquivosTocados.add(`.bedrock/estado/${slug}.json`);
      }
    }

    if (decisoesIdAlterado && decisoesId) {
      arquivosTocados.add(salvarDecisoesIdentidade(decisoesId));
    }

    if (regAlterado && regJson) {
      escreverAtomico(pReg, JSON.stringify(regJson, null, 2));
      arquivosTocados.add('.bedrock/entidades.json');
      carregarEntidades();
    }

    // O Registro de cada estado que a revisão tocou é regenerado (vista gerada do estado).
    for (const arq of [...arquivosTocados]) {
      const m = arq.match(/^\.bedrock\/estado\/(.+)\.json$/);
      const rel = m && regenerarRegistro(m[1]);
      if (rel) {
        arquivosTocados.add(rel);
        notasReindexar.add(rel);
      }
    }

    if (notasReindexar.size) {
      const novosBlocos = [];
      for (const rel of notasReindexar) novosBlocos.push(...indexarNotaMemoria(rel));
      if (novosBlocos.length) await garantirVetores(novosBlocos);
      religarERemontarMatriz();
    }

    const totalAplicadas = confirmadas + descartadas + atualizadas;
    const texto = `Porteiro concluiu: ${totalAplicadas} alterações aplicadas (${confirmadas} confirmadas como seguras, ${descartadas} encerradas, ${atualizadas} atualizadas com novo contexto).\nArquivos atualizados: ${[...arquivosTocados].join(', ') || 'nenhum'}.`;

    return {
      texto,
      dados: {
        vista: 'porteiro',
        totalAplicadas,
        confirmadas,
        descartadas,
        atualizadas,
        arquivosTocados: [...arquivosTocados],
        comContexto,
      },
      ms: performance.now() - t0,
    };
  }

  // ---------- Operação 8: editar() - Edição cirúrgica sem reescrever a nota inteira ----------
  async function editar({
    nota: notaNome,
    modo = 'substituir_trecho',
    de = null,
    para = null,
    secao = null,
    conteudo = null,
    todas = false,
    frontmatter = null,
  }) {
    const t0 = performance.now();
    const rel = resolverAlvo(notaNome);
    if (!rel || !notas.has(rel)) {
      throw new Error(`Nota não encontrada para editar: "${notaNome}". Use buscar() ou escopo() para confirmar o caminho.`);
    }

    // Validação de segredos antes de qualquer alteração
    const textosValidar = [para, conteudo];
    if (frontmatter && typeof frontmatter === 'object') {
      for (const v of Object.values(frontmatter)) {
        textosValidar.push(Array.isArray(v) ? v.join(' ') : String(v ?? ''));
      }
    }
    for (const txt of textosValidar) {
      if (!txt) continue;
      const seg = detectarSegredo(txt);
      if (seg) throw new Error(`Edição bloqueada: detectado possível segredo (${seg}). Remova antes de gravar no Bedrock.`);
    }

    const { abs } = garantirDentroDaPasta(pasta, rel);
    const bruto = lerTextoSeguro(abs).replace(/\r\n/g, '\n');
    const { fm, corpo } = parsearNota(bruto);
    const nAtual = notas.get(rel);
    const data = hojeIso();
    let novoCorpo = corpo;
    const novoFm = { ...fm, atualizado: data };
    if (!novoFm.id && nAtual?.id) novoFm.id = nAtual.id;

    let diff = null;
    let resumoAcao = '';

    // Localizador de bloco de seção (respeita subseções aninhadas)
    const localizarSecao = (textoCorpo, nomeSecao) => {
      const linhas = textoCorpo.split('\n');
      const alvoNorm = norm(String(nomeSecao || '').replace(/^#+\s*/, ''));
      if (!alvoNorm) return null;
      let inicio = -1;
      let nivel = 0;
      let tituloEncontrado = '';
      for (const exato of [true, false]) {
        for (let i = 0; i < linhas.length; i++) {
          const m = linhas[i].match(/^(#{1,4})\s+(.+)$/);
          if (!m) continue;
          const nt = norm(m[2].trim());
          if ((exato && nt === alvoNorm) || (!exato && nt.includes(alvoNorm))) {
            inicio = i;
            nivel = m[1].length;
            tituloEncontrado = m[2].trim();
            break;
          }
        }
        if (inicio >= 0) break;
      }
      if (inicio < 0) return null;
      let fim = linhas.length;
      for (let i = inicio + 1; i < linhas.length; i++) {
        const m = linhas[i].match(/^(#{1,4})\s+/);
        if (m && m[1].length <= nivel) {
          fim = i;
          break;
        }
      }
      return { linhas, inicio, fim, nivel, heading: linhas[inicio], titulo: tituloEncontrado };
    };

    if (modo === 'substituir_trecho') {
      const alvoTxt = String(de ?? '').replace(/\r\n/g, '\n');
      const novoTxt = String(para ?? '').replace(/\r\n/g, '\n');
      if (!alvoTxt) throw new Error('modo="substituir_trecho" exige o parâmetro "de" (trecho exato a substituir).');
      const partes = novoCorpo.split(alvoTxt);
      const ocorrencias = partes.length - 1;
      if (ocorrencias === 0) {
        throw new Error(`Trecho não encontrado em "${rel}". Leia a seção com ler("${rel}") para copiar o trecho exato.`);
      }
      if (ocorrencias > 1 && !todas) {
        throw new Error(`Trecho aparece ${ocorrencias} vezes em "${rel}". Passe mais contexto em "de" ou use todas=true.`);
      }
      // join, e não replace: no replace, um "$&" no texto novo vira o trecho antigo.
      novoCorpo = partes.join(novoTxt);
      diff = {
        antes: alvoTxt.length > 320 ? `${alvoTxt.slice(0, 317)}...` : alvoTxt,
        depois: novoTxt.length > 320 ? `${novoTxt.slice(0, 317)}...` : novoTxt,
        ocorrencias: todas ? ocorrencias : 1,
      };
      resumoAcao = `Trecho substituído (${diff.ocorrencias}x)`;
    } else if (modo === 'substituir_secao') {
      if (!secao) throw new Error('modo="substituir_secao" exige o parâmetro "secao".');
      if (conteudo === null || conteudo === undefined) throw new Error('modo="substituir_secao" exige o parâmetro "conteudo".');
      const loc = localizarSecao(novoCorpo, secao);
      if (!loc) {
        const disponiveis = novoCorpo.split('\n').filter(l => /^#{1,4}\s/.test(l)).map(l => l.trim());
        throw new Error(`Seção "${secao}" não encontrada em "${rel}". Seções disponíveis: ${disponiveis.join(' | ') || '(nenhuma)'}`);
      }
      const corpoNovoSec = String(conteudo).replace(/\r\n/g, '\n').trim();
      const blocoAntigo = loc.linhas.slice(loc.inicio + 1, loc.fim).join('\n').trim();
      const blocoSubst = /^#{1,4}\s+/.test(corpoNovoSec) ? corpoNovoSec : `${loc.heading}\n\n${corpoNovoSec}`;
      const antes = loc.linhas.slice(0, loc.inicio).join('\n').trimEnd();
      const depois = loc.linhas.slice(loc.fim).join('\n').trimStart();
      novoCorpo = [antes, blocoSubst, depois].filter(Boolean).join('\n\n');
      diff = {
        secao: loc.titulo,
        antes: blocoAntigo.length > 320 ? `${blocoAntigo.slice(0, 317)}...` : blocoAntigo,
        depois: corpoNovoSec.length > 320 ? `${corpoNovoSec.slice(0, 317)}...` : corpoNovoSec,
      };
      resumoAcao = `Seção "${loc.titulo}" atualizada`;
    } else if (modo === 'anexar_secao') {
      if (!secao) throw new Error('modo="anexar_secao" exige o parâmetro "secao".');
      if (!conteudo || !String(conteudo).trim()) throw new Error('modo="anexar_secao" exige "conteudo" não vazio.');
      const add = String(conteudo).replace(/\r\n/g, '\n').trim();
      const loc = localizarSecao(novoCorpo, secao);
      if (loc) {
        const blocoAntes = loc.linhas.slice(0, loc.fim).join('\n').trimEnd();
        const blocoDepois = loc.linhas.slice(loc.fim).join('\n').trimStart();
        novoCorpo = [blocoAntes, add, blocoDepois].filter(Boolean).join('\n\n');
        diff = { secao: loc.titulo, antes: null, depois: add.length > 320 ? `${add.slice(0, 317)}...` : add };
        resumoAcao = `Adicionado à seção "${loc.titulo}"`;
      } else {
        novoCorpo = `${novoCorpo.trimEnd()}\n\n## ${secao.replace(/^#+\s*/, '').trim()}\n\n${add}`;
        diff = { secao, antes: null, depois: add.length > 320 ? `${add.slice(0, 317)}...` : add };
        resumoAcao = `Seção "${secao}" criada e preenchida`;
      }
    } else if (modo === 'anexar_fim') {
      if (!conteudo || !String(conteudo).trim()) throw new Error('modo="anexar_fim" exige "conteudo" não vazio.');
      const add = String(conteudo).replace(/\r\n/g, '\n').trim();
      novoCorpo = `${novoCorpo.trimEnd()}\n\n${add}`;
      diff = { antes: null, depois: add.length > 320 ? `${add.slice(0, 317)}...` : add };
      resumoAcao = 'Conteúdo anexado ao final da nota';
    } else if (modo === 'frontmatter') {
      if (!frontmatter || typeof frontmatter !== 'object' || !Object.keys(frontmatter).length) {
        throw new Error('modo="frontmatter" exige o objeto "frontmatter" com ao menos um campo.');
      }
      const permitidos = new Set(['resumo', 'apelidos', 'vigencia', 'tipo', 'tags', 'substituida_por', 'titulo', 'cargo', 'status']);
      const mudancas = [];
      for (const [k, v] of Object.entries(frontmatter)) {
        if (!permitidos.has(k) || v === undefined) continue;
        const antesVal = Array.isArray(novoFm[k]) ? novoFm[k].join(', ') : String(novoFm[k] ?? '');
        novoFm[k] = v;
        const depoisVal = Array.isArray(v) ? v.join(', ') : String(v ?? '');
        mudancas.push(`${k}: ${antesVal || '(vazio)'} -> ${depoisVal}`);
      }
      if (!mudancas.length) throw new Error('Nenhum campo permitido informado em "frontmatter".');
      diff = { antes: null, depois: mudancas.join(' | ') };
      resumoAcao = `Propriedades atualizadas (${mudancas.length})`;
    } else {
      throw new Error(`Modo de edição desconhecido: "${modo}". Use substituir_trecho, substituir_secao, anexar_secao, anexar_fim ou frontmatter.`);
    }

    escreverAtomico(abs, `${serializarFrontmatter(novoFm)}${novoCorpo.trim()}\n`);

    // Sincroniza metadados no .bedrock/entidades.json
    const regDisco = carregarRegistroDisco();
    if (regDisco) {
      const ent = (novoFm.id && regDisco.entidades[novoFm.id])
        || Object.values(regDisco.entidades).find(e => e.caminho && normCaminho(e.caminho) === normCaminho(rel));
      if (ent) {
        ent.mudouEm = new Date().toISOString();
        if (novoFm.resumo) ent.frase = String(novoFm.resumo).trim().slice(0, 390);
        if (Array.isArray(novoFm.apelidos) && novoFm.apelidos.length) {
          ent.apelidos = [...new Set(novoFm.apelidos.map(s => String(s).trim().slice(0, 100)).filter(Boolean))];
        }
        salvarRegistroDisco(regDisco);
      }
    }

    const bs = indexarNotaMemoria(rel);
    await garantirVetores(bs);
    religarERemontarMatriz();

    const notaAtualizada = notas.get(rel);
    return {
      texto: `editado: ${rel} (${resumoAcao})\nindexado: ${bs.length} blocos | atualizado=${data}\npróximo: já pesquisável e sincronizado com o app.`,
      dados: {
        vista: 'escrita',
        operacao: 'editar',
        modo,
        entidade: notaAtualizada?.escopo || nAtual.escopo,
        cor: corDaEntidade(notaAtualizada?.escopoId || nAtual.escopoId),
        titulo: notaAtualizada?.titulo || nAtual.titulo,
        resumoAcao,
        arquivo: rel,
        blocos: bs.length,
        diff,
        data,
      },
      ms: performance.now() - t0,
    };
  }

  // ---------- Operação 9: organizar() - Criar, mover, renomear, arquivar, lixeira, atalho e metadados ----------
  async function organizar({
    acao,
    alvo = null,
    destino = null,
    novoTitulo = null,
    tipo = null,
    cor = null,
    frase = null,
    apelidos = null,
    cargo = null,
    remover = false,
    motivo = null,
    hierarquia = null,
    chefe = null,
    sameAs = null,
    papeis = null,
  }) {
    const t0 = performance.now();
    const agora = new Date().toISOString();
    const data = hojeIso();

    for (const txt of [novoTitulo, frase, cargo, motivo, Array.isArray(apelidos) ? apelidos.join(' ') : apelidos]) {
      if (!txt) continue;
      const seg = detectarSegredo(txt);
      if (seg) throw new Error(`Operação bloqueada: detectado possível segredo (${seg}).`);
    }

    if (cor && !CORES_VALIDAS.includes(cor)) {
      throw new Error(`Cor inválida: "${cor}". Cores válidas: ${CORES_VALIDAS.join(', ')}.`);
    }

    const reg = carregarRegistroDisco();
    if (!reg) {
      throw new Error('Registro .bedrock/entidades.json não encontrado nesta pasta Bedrock.');
    }

    const acharDestEntidade = destEntrada => {
      if (!destEntrada) return null;
      const nd = norm(destEntrada);
      if (nd === 'raiz' || nd === 'frentes' || nd === '/') return { especial: 'raiz' };
      if (nd === 'projetos') return { especial: 'projetos' };
      // Destino é sempre frente ou projeto: a nota hub com o mesmo nome da subfrente não conta,
      // e dois contêineres com o mesmo nome pedem o caminho ou o id em vez de cair num deles.
      const conteineres = Object.values(reg.entidades).filter(e => e?.id && e.tipo !== 'nota' && e.tipo !== 'pessoa');
      const nc = normCaminho(destEntrada);
      const porId = conteineres.find(e => e.id === String(destEntrada).trim());
      const porCaminho = conteineres.filter(e => e.caminho && normCaminho(e.caminho) === nc);
      const porNome = conteineres.filter(e => norm(e.titulo) === nd || (e.apelidos || []).some(a => norm(a) === nd));
      const achados = porId ? [porId] : porCaminho.length ? porCaminho : porNome;
      if (achados.length > 1) {
        throw new Error(`Destino "${destEntrada}" é ambíguo: ${achados.map(e => `"${e.caminho || e.id}" (id ${e.id})`).join(', ')}. Passe o caminho completo ou o id.`);
      }
      if (achados.length === 1) return { ent: achados[0], rel: achados[0].caminho || achados[0].titulo };
      const res = resolverEntidadeQualquer(destEntrada);
      if (!res || !res.ent) return null;
      if (res.ehArquivo) throw new Error(`Destino "${destEntrada}" é um arquivo (${res.ent.tipo}); escolha uma frente, subfrente ou projeto.`);
      const entReg = reg.entidades[res.ent.id];
      if (!entReg) return null;
      return { ent: entReg, rel: entReg.caminho || res.ent.caminho || res.rel };
    };

    const reindexarLista = async (caminhosAntigos = [], caminhosNovos = []) => {
      for (const c of caminhosAntigos) indexarNotaMemoria(c);
      const novosBlocos = [];
      for (const c of caminhosNovos) novosBlocos.push(...indexarNotaMemoria(c));
      if (novosBlocos.length) await vetorizar(novosBlocos);
      religarERemontarMatriz();
      return novosBlocos.length;
    };

    // ----- 1. CRIAR (frente, subfrente, projeto, pessoa) -----
    if (acao === 'criar') {
      const tituloFinal = String(novoTitulo || alvo || '').trim();
      if (!tituloFinal) throw new Error('acao="criar" exige "novoTitulo" (ou "alvo") com o nome da nova entidade.');
      const tipoPedido = tipo || (destino ? 'projeto' : 'frente');
      if (!['frente', 'subfrente', 'projeto', 'pessoa'].includes(tipoPedido)) {
        throw new Error(`Tipo inválido em criar: "${tipoPedido}". Use frente, subfrente, projeto ou pessoa.`);
      }

      const usados = new Set(Object.keys(reg.entidades));
      const apLimpos = Array.isArray(apelidos)
        ? [...new Set(apelidos.map(s => String(s).trim().slice(0, 100)).filter(Boolean))]
        : [];
      const corFinal = cor || CORES_VALIDAS[usados.size % CORES_VALIDAS.length];

      if (tipoPedido === 'pessoa') {
        // Pessoa é canônica: uma ficha só, ligada a outros escopos por atalho ou papéis, nunca uma segunda ficha.
        const nt = norm(tituloFinal);
        const mesma = Object.values(reg.entidades).find(e => e?.tipo === 'pessoa'
          && [e.titulo, ...(e.apelidos || []), ...(e.sameAs || [])].some(x => norm(x) === nt));
        if (mesma) {
          throw new Error(`A pessoa "${tituloFinal}" já existe: ${mesma.id} (${mesma.caminho}). Para ligá-la a outro escopo use organizar(acao="atalho", alvo="${mesma.id}", destino=...) ou atualizar_meta com papeis.`);
        }
        let dest = destino ? acharDestEntidade(destino) : null;
        if (!dest || dest.especial) {
          // A casa padrão é a frente raiz Pessoas (não "Pessoal", que é a vida da pessoa dona da base); sem ela, a Entrada.
          let fallbackId = reg.raizFrentes.find(id => id === 'pessoas' || norm(reg.entidades[id]?.titulo) === 'pessoas');
          if (!fallbackId) {
            // A base nova nasce só com a Entrada: a frente Pessoas aparece quando a primeira pessoa precisa de casa (gravada junto com a pessoa, logo abaixo).
            // O id 'pessoas' pode já ser de outra entidade (um projeto chamado Pessoas): nesse caso ganha o sufixo, sem sobrescrever.
            fallbackId = novoIdSeguro(['Pessoas'], usados);
            reg.entidades[fallbackId] = {
              id: fallbackId, tipo: 'frente', titulo: 'Pessoas',
              frase: 'Pessoas canônicas da sua rede, referenciadas em todas as frentes e projetos.',
              icone: 'pessoal', cor: 'ameixa', filhos: [], itens: [], apelidos: ['Pessoas', 'People', 'Contatos'],
              criadaEm: agora, mudouEm: agora, caminho: 'Pessoas',
            };
            reg.raizFrentes.push(fallbackId);
          }
          dest = { ent: reg.entidades[fallbackId], rel: reg.entidades[fallbackId]?.caminho || 'Entrada' };
        }
        const dirRel = dest.rel;
        const relNovo = desambiguarCaminho(dirRel, nomeSeguro(tituloFinal), true);
        const { abs: absNovo } = garantirDentroDaPasta(pasta, relNovo);
        const idNovo = novoIdSeguro([dest.ent.id, tituloFinal], usados);
        const fraseFinal = (frase || cargo || '').trim().slice(0, 390);
        const apFinal = [...new Set([...apLimpos, ...(cargo ? [cargo.trim()] : [])])];
        const fmObj = {
          id: idNovo,
          tipo: 'pessoa',
          entidade: dest.ent.id,
          vigencia: 'vigente',
          atualizado: data,
          ...(cargo ? { cargo: cargo.trim() } : {}),
          resumo: fraseFinal || `${tituloFinal} em ${dest.ent.titulo}.`,
          apelidos: apFinal,
        };
        const corpoMd = `# ${tituloFinal}\n\n## Hoje\n${cargo ? `- Papel: ${cargo.trim()}\n` : ''}${frase ? `- ${frase.trim()}\n` : ''}`;
        escreverAtomico(absNovo, `${serializarFrontmatter(fmObj)}${corpoMd}`);

        registrarNotaNoRegistro(reg, {
          id: idNovo,
          tipo: 'pessoa',
          titulo: tituloFinal,
          frase: fmObj.resumo,
          casaId: dest.ent.id,
          relPath: relNovo,
          apelidos: apFinal,
        });
        if (Array.isArray(sameAs) && sameAs.length) {
          reg.entidades[idNovo].sameAs = [...new Set(sameAs.map(s => String(s).trim().slice(0, 200)).filter(Boolean))];
        }
        if (papeis && typeof papeis === 'object') {
          const limpo = {};
          for (const [k, v] of Object.entries(papeis)) if (v && String(v).trim()) limpo[k] = String(v).trim().slice(0, 160);
          if (Object.keys(limpo).length) reg.entidades[idNovo].papeis = limpo;
        }
        salvarRegistroDisco(reg);
        const nBlocos = await reindexarLista([], [relNovo]);
        return {
          texto: `criado: pessoa "${tituloFinal}" (id: ${idNovo}) em ${dest.ent.titulo}\narquivo: ${relNovo} (${nBlocos} blocos indexados)`,
          dados: {
            vista: 'escrita',
            operacao: 'organizar',
            acao: 'criar',
            tipo: 'pessoa',
            entidade: dest.ent.titulo,
            cor: corDaEntidade(dest.ent.id),
            titulo: tituloFinal,
            arquivo: relNovo,
            blocos: nBlocos,
            data,
          },
          ms: performance.now() - t0,
        };
      }

      let dest = destino ? acharDestEntidade(destino) : null;
      if (destino && !dest) throw new Error(`Destino não encontrado: "${destino}".`);
      if (tipoPedido === 'subfrente' && (!dest || dest.especial)) {
        throw new Error('acao="criar" com tipo="subfrente" exige um "destino" (frente ou projeto pai).');
      }

      const naRaizFrentes = tipoPedido === 'frente' && (!dest || dest.especial === 'raiz');
      const naRaizProjetos = tipoPedido === 'projeto' && (!dest || dest.especial === 'projetos');
      const dirPai = naRaizFrentes ? '' : naRaizProjetos ? 'Projetos' : dest.rel;
      const relNovo = desambiguarCaminho(dirPai, nomeSeguro(tituloFinal), false);
      const { abs: absNovo } = garantirDentroDaPasta(pasta, relNovo);
      mkdirSync(absNovo, { recursive: true });

      const partesId = naRaizFrentes || naRaizProjetos ? [tituloFinal] : [dest.ent.id, tituloFinal];
      const idNovo = novoIdSeguro(partesId, usados);
      const tipoEnt = tipoPedido === 'projeto' ? 'projeto' : 'frente';
      const corPasta = cor || (!naRaizFrentes && !naRaizProjetos ? corDaEntidade(dest.ent.id) : corFinal);

      const novaEnt = {
        id: idNovo,
        tipo: tipoEnt,
        titulo: tituloFinal.slice(0, 195),
        ...(frase ? { frase: frase.trim().slice(0, 390) } : {}),
        ...(tipoEnt === 'projeto' ? { icone: 'novo-projeto', atividade: 'hoje' } : {}),
        cor: corPasta,
        filhos: [],
        ...(!naRaizFrentes ? { casa: naRaizProjetos ? 'projetos' : dest.ent.id } : {}),
        itens: [],
        ...(apLimpos.length ? { apelidos: apLimpos } : {}),
        ...(typeof hierarquia === 'boolean' ? { hierarquia } : {}),
        criadaEm: agora,
        mudouEm: agora,
        caminho: relNovo,
      };
      reg.entidades[idNovo] = novaEnt;

      if (naRaizFrentes) {
        if (!reg.raizFrentes.includes(idNovo)) reg.raizFrentes.push(idNovo);
      } else if (naRaizProjetos) {
        if (!reg.raizProjetos.includes(idNovo)) reg.raizProjetos.push(idNovo);
      } else {
        if (!Array.isArray(dest.ent.filhos)) dest.ent.filhos = [];
        if (!dest.ent.filhos.includes(idNovo)) dest.ent.filhos.push(idNovo);
        dest.ent.mudouEm = agora;
      }
      salvarRegistroDisco(reg);

      if (tipoEnt === 'projeto') {
        const slugEst = slugEstado(idNovo);
        const dirEstado = join(pasta, '.bedrock', 'estado');
        mkdirSync(dirEstado, { recursive: true });
        const arqEst = join(dirEstado, `${slugEst}.json`);
        if (!existsSync(arqEst)) {
          escreverAtomico(arqEst, JSON.stringify({
            versao: 1,
            projeto: idNovo,
            titulo: tituloFinal,
            apelidos: [tituloFinal, ...apLimpos],
            frentes: dest?.ent ? [dest.ent.id] : [],
            etapa: 'em andamento',
            atualizado: data,
            resumo: frase || '',
            agora: [],
            decisoes: [],
            emAberto: [],
            ligadoA: [],
            indice: { notas: [], fontes: [], prs: [] },
            livre: '',
          }, null, 2));
        }
      }

      const onde = naRaizFrentes ? 'Raiz de Frentes' : naRaizProjetos ? 'Projetos' : dest.ent.titulo;
      return {
        texto: `criado: ${tipoPedido} "${tituloFinal}" (id: ${idNovo}) em ${onde}\npasta: ${relNovo} (já sincronizada com o app)`,
        dados: {
          vista: 'escrita',
          operacao: 'organizar',
          acao: 'criar',
          tipo: tipoPedido,
          entidade: onde,
          cor: corPasta,
          titulo: tituloFinal,
          arquivo: relNovo,
          blocos: 0,
          data,
        },
        ms: performance.now() - t0,
      };
    }

    if (!alvo) throw new Error(`acao="${acao}" exige o parâmetro "alvo".`);
    // Um nome solto que é título de mais de uma entidade (a nota hub e a subfrente "Growth") não escolhe sozinho qual mexer.
    const mesmoNome = reg.entidades[String(alvo).trim()] ? [] : Object.values(reg.entidades).filter(e => e?.id && norm(e.titulo) === norm(String(alvo).trim()));
    if (mesmoNome.length > 1) {
      throw new Error(`Alvo "${alvo}" é ambíguo: ${mesmoNome.map(e => `"${e.caminho || e.id}" (${e.tipo}, id ${e.id})`).join(', ')}. Passe o caminho completo ou o id.`);
    }
    const resolvido = resolverEntidadeQualquer(alvo);
    if (!resolvido || (!resolvido.ent && !resolvido.rel)) {
      throw new Error(`Alvo não encontrado no Bedrock: "${alvo}". Use buscar() ou escopo() para confirmar.`);
    }

    const entAlvo = resolvido.ent ? reg.entidades[resolvido.ent.id] : null;
    const relAntigo = entAlvo?.caminho || resolvido.rel;
    const ehArq = resolvido.ehArquivo;

    // ----- 2. MOVER -----
    if (acao === 'mover') {
      if (!destino) throw new Error('acao="mover" exige o parâmetro "destino".');
      if (entAlvo?.id === 'entrada') throw new Error('A pasta Entrada não pode ser movida.');
      const dest = acharDestEntidade(destino);
      if (!dest) throw new Error(`Destino não encontrado: "${destino}".`);
      if (ehArq && dest.especial) {
        throw new Error('Notas e pessoas não podem ir para a raiz solta. Mova para uma frente, projeto ou Entrada.');
      }
      if (entAlvo && dest.ent) {
        if (entAlvo.id === dest.ent.id || eAncestralNoReg(reg, entAlvo.id, dest.ent.id)) {
          throw new Error(`Não é possível mover "${entAlvo.titulo}" para dentro de si mesmo ou de um descendente.`);
        }
      }

      const dirDestRel = dest.especial === 'raiz' ? '' : dest.especial === 'projetos' ? 'Projetos' : dest.rel;
      const nomeItem = basename(relAntigo);
      const relNovo = desambiguarCaminho(dirDestRel, nomeItem, ehArq, relAntigo);
      if (normCaminho(relNovo) === normCaminho(relAntigo)) {
        return {
          texto: `sem alteração: "${relAntigo}" já está em "${destino}".`,
          dados: { vista: 'escrita', operacao: 'organizar', acao: 'mover', entidade: destino, cor: corDaEntidade(entAlvo?.id || ''), titulo: entAlvo?.titulo || nomeItem, arquivo: relAntigo, blocos: 0, data },
          ms: performance.now() - t0,
        };
      }

      const { abs: absOrigem } = garantirDentroDaPasta(pasta, relAntigo);
      const { abs: absDest } = garantirDentroDaPasta(pasta, relNovo);
      if (!existsSync(absOrigem)) throw new Error(`Arquivo ou pasta não encontrado no disco: ${relAntigo}`);

      const notasAfetadasAntigas = ehArq
        ? [relAntigo]
        : [...notas.keys()].filter(c => normCaminho(c).startsWith(`${normCaminho(relAntigo)}/`));

      moverSeguro(absOrigem, absDest);

      const notasAfetadasNovas = ehArq
        ? [relNovo]
        : notasAfetadasAntigas.map(c => `${relNovo}${c.slice(relAntigo.length)}`);

      if (ehArq && dest.ent && existsSync(absDest)) {
        const bruto = lerTextoSeguro(absDest);
        const { fm, corpo } = parsearNota(bruto);
        fm.entidade = dest.ent.id;
        fm.atualizado = data;
        escreverAtomico(absDest, `${serializarFrontmatter(fm)}${corpo.trim()}\n`);
      }

      const linksAtualizados = [];
      for (let i = 0; i < notasAfetadasAntigas.length; i++) {
        const ca = notasAfetadasAntigas[i];
        const cn = notasAfetadasNovas[i];
        const titA = notas.get(ca)?.titulo || basename(ca, '.md');
        linksAtualizados.push(...atualizarWikilinksEmBacklinks(ca, cn, titA, titA));
      }

      if (entAlvo) {
        const casaAntiga = entAlvo.casa || paiDe.get(entAlvo.id);
        if (casaAntiga && reg.entidades[casaAntiga]?.filhos) {
          reg.entidades[casaAntiga].filhos = reg.entidades[casaAntiga].filhos.filter(f => f !== entAlvo.id);
          reg.entidades[casaAntiga].mudouEm = agora;
        }
        reg.raizFrentes = reg.raizFrentes.filter(r => r !== entAlvo.id);
        reg.raizProjetos = reg.raizProjetos.filter(r => r !== entAlvo.id);

        if (dest.especial === 'raiz') {
          delete entAlvo.casa;
          entAlvo.tipo = 'frente';
          if (!reg.raizFrentes.includes(entAlvo.id)) reg.raizFrentes.push(entAlvo.id);
        } else if (dest.especial === 'projetos') {
          entAlvo.casa = 'projetos';
          entAlvo.tipo = 'projeto';
          if (!reg.raizProjetos.includes(entAlvo.id)) reg.raizProjetos.push(entAlvo.id);
        } else {
          entAlvo.casa = dest.ent.id;
          if (!Array.isArray(dest.ent.filhos)) dest.ent.filhos = [];
          if (!dest.ent.filhos.includes(entAlvo.id)) dest.ent.filhos.push(entAlvo.id);
          dest.ent.mudouEm = agora;
        }

        entAlvo.caminho = relNovo;
        if (ehArq) entAlvo.arquivo = basename(relNovo);
        entAlvo.mudouEm = agora;

        if (!ehArq) {
          const prefAntigo = `${normCaminho(relAntigo)}/`;
          for (const e of Object.values(reg.entidades)) {
            if (e.id === entAlvo.id || !e.caminho) continue;
            if (normCaminho(e.caminho).startsWith(prefAntigo)) {
              e.caminho = `${relNovo}${e.caminho.slice(relAntigo.length)}`;
              e.mudouEm = agora;
            }
          }
        }
        salvarRegistroDisco(reg);
      }

      const nBlocos = await reindexarLista(notasAfetadasAntigas, [...new Set([...notasAfetadasNovas, ...linksAtualizados])]);
      const nomeDest = dest.especial === 'raiz' ? 'Raiz de Frentes' : dest.especial === 'projetos' ? 'Projetos' : dest.ent.titulo;
      return {
        texto: `movido: "${relAntigo}" -> "${relNovo}"\nreindexado: ${notasAfetadasNovas.length} nota(s) (${nBlocos} blocos)${linksAtualizados.length ? ` | wikilinks atualizados em ${linksAtualizados.length} nota(s)` : ''}`,
        dados: {
          vista: 'escrita',
          operacao: 'organizar',
          acao: 'mover',
          entidade: nomeDest,
          cor: corDaEntidade(dest.ent?.id || entAlvo?.id || ''),
          titulo: entAlvo?.titulo || basename(relNovo, '.md'),
          arquivo: relNovo,
          blocos: nBlocos,
          diff: { antes: relAntigo, depois: relNovo },
          data,
        },
        ms: performance.now() - t0,
      };
    }

    // ----- 3. RENOMEAR -----
    if (acao === 'renomear') {
      const tituloNovo = String(novoTitulo || '').trim();
      if (!tituloNovo) throw new Error('acao="renomear" exige o parâmetro "novoTitulo".');
      if (entAlvo?.id === 'entrada') throw new Error('A pasta Entrada não pode ser renomeada.');

      const tituloAntigo = entAlvo?.titulo || basename(relAntigo, '.md');
      const dirPaiRel = dirname(relAntigo) === '.' ? '' : dirname(relAntigo).replace(/\\/g, '/');
      const relNovo = desambiguarCaminho(dirPaiRel, nomeSeguro(tituloNovo), ehArq, relAntigo);
      const { abs: absOrigem } = garantirDentroDaPasta(pasta, relAntigo);
      const { abs: absDest } = garantirDentroDaPasta(pasta, relNovo);
      if (!existsSync(absOrigem)) throw new Error(`Arquivo ou pasta não encontrado no disco: ${relAntigo}`);

      const notasAfetadasAntigas = ehArq
        ? [relAntigo]
        : [...notas.keys()].filter(c => normCaminho(c).startsWith(`${normCaminho(relAntigo)}/`));

      // Mudar só o acento ou a caixa também muda o arquivo. Só a caixa: troca no lugar, sem o plano B do moverSeguro, que copia e apaga.
      if (relNovo !== relAntigo) (mesmoNomeNoDisco(absDest) ? renameSync : moverSeguro)(absOrigem, absDest);

      const notasAfetadasNovas = ehArq
        ? [relNovo]
        : notasAfetadasAntigas.map(c => `${relNovo}${c.slice(relAntigo.length)}`);

      if (ehArq && existsSync(absDest)) {
        const bruto = lerTextoSeguro(absDest);
        const { fm, corpo } = parsearNota(bruto);
        const apAtuais = Array.isArray(fm.apelidos) ? fm.apelidos : fm.apelidos ? [fm.apelidos] : [];
        if (tituloAntigo && norm(tituloAntigo) !== norm(tituloNovo) && !apAtuais.some(a => norm(a) === norm(tituloAntigo))) {
          apAtuais.push(tituloAntigo);
        }
        fm.apelidos = apAtuais;
        if (fm.titulo) fm.titulo = tituloNovo;
        fm.atualizado = data;
        let corpoNovo = corpo;
        const rxH1 = new RegExp(`^#\\s+${tituloAntigo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'm');
        if (rxH1.test(corpoNovo)) corpoNovo = corpoNovo.replace(rxH1, () => `# ${tituloNovo}`);
        escreverAtomico(absDest, `${serializarFrontmatter(fm)}${corpoNovo.trim()}\n`);
      }

      const linksAtualizados = [];
      for (let i = 0; i < notasAfetadasAntigas.length; i++) {
        const ca = notasAfetadasAntigas[i];
        const cn = notasAfetadasNovas[i];
        const titA = i === 0 && ehArq ? tituloAntigo : (notas.get(ca)?.titulo || basename(ca, '.md'));
        const titN = i === 0 && ehArq ? tituloNovo : titA;
        linksAtualizados.push(...atualizarWikilinksEmBacklinks(ca, cn, titA, titN));
      }

      if (entAlvo) {
        const apEnt = Array.isArray(entAlvo.apelidos) ? [...entAlvo.apelidos] : [];
        if (tituloAntigo && norm(tituloAntigo) !== norm(tituloNovo) && !apEnt.some(a => norm(a) === norm(tituloAntigo))) {
          apEnt.push(tituloAntigo.slice(0, 100));
        }
        entAlvo.titulo = tituloNovo.slice(0, 195);
        entAlvo.apelidos = apEnt;
        entAlvo.caminho = relNovo;
        if (ehArq) entAlvo.arquivo = basename(relNovo);
        entAlvo.mudouEm = agora;

        if (!ehArq) {
          const prefAntigo = `${normCaminho(relAntigo)}/`;
          for (const e of Object.values(reg.entidades)) {
            if (e.id === entAlvo.id || !e.caminho) continue;
            if (normCaminho(e.caminho).startsWith(prefAntigo)) {
              e.caminho = `${relNovo}${e.caminho.slice(relAntigo.length)}`;
              e.mudouEm = agora;
            }
          }
          const slugEst = slugEstado(entAlvo.id);
          const arqEst = join(pasta, '.bedrock', 'estado', `${slugEst}.json`);
          if (existsSync(arqEst)) {
            try {
              const est = JSON.parse(lerTextoSeguro(arqEst));
              est.titulo = tituloNovo;
              est.atualizado = data;
              if (!Array.isArray(est.apelidos)) est.apelidos = [];
              if (!est.apelidos.some(a => norm(a) === norm(tituloAntigo))) est.apelidos.push(tituloAntigo);
              if (!est.apelidos.some(a => norm(a) === norm(tituloNovo))) est.apelidos.push(tituloNovo);
              escreverAtomico(arqEst, JSON.stringify(est, null, 2));
            } catch { /* ignora */ }
          }
        }
        salvarRegistroDisco(reg);
      }

      const nBlocos = await reindexarLista(
        normCaminho(relNovo) !== normCaminho(relAntigo) ? notasAfetadasAntigas : [],
        [...new Set([...notasAfetadasNovas, ...linksAtualizados])],
      );
      return {
        texto: `renomeado: "${tituloAntigo}" -> "${tituloNovo}" (${relNovo})\napelido preservado: "${tituloAntigo}" | ${nBlocos} blocos reindexados${linksAtualizados.length ? ` | wikilinks atualizados em ${linksAtualizados.length} nota(s)` : ''}`,
        dados: {
          vista: 'escrita',
          operacao: 'organizar',
          acao: 'renomear',
          entidade: entAlvo?.titulo || tituloNovo,
          cor: corDaEntidade(entAlvo?.id || ''),
          titulo: tituloNovo,
          arquivo: relNovo,
          blocos: nBlocos,
          diff: { antes: tituloAntigo, depois: tituloNovo },
          data,
        },
        ms: performance.now() - t0,
      };
    }

    // ----- 4. ARQUIVAR -----
    if (acao === 'arquivar') {
      if (entAlvo?.id === 'entrada') throw new Error('A pasta Entrada não pode ser arquivada.');
      if (ehArq) {
        const { abs } = garantirDentroDaPasta(pasta, relAntigo);
        const bruto = lerTextoSeguro(abs);
        const { fm, corpo } = parsearNota(bruto);
        fm.vigencia = 'arquivada';
        fm.status = 'arquivada';
        fm.atualizado = data;
        const aviso = motivo ? `> [!note] Arquivada em ${data}: ${motivo.trim()}\n\n` : '';
        escreverAtomico(abs, `${serializarFrontmatter(fm)}${aviso}${corpo.trim()}\n`);
        if (entAlvo) {
          entAlvo.mudouEm = agora;
          salvarRegistroDisco(reg);
        }
        const nBlocos = await reindexarLista([], [relAntigo]);
        return {
          texto: `arquivada: ${relAntigo} (vigencia=arquivada, mantida consultável, ${nBlocos} blocos)`,
          dados: {
            vista: 'escrita',
            operacao: 'organizar',
            acao: 'arquivar',
            entidade: notas.get(relAntigo)?.escopo || '',
            cor: corDaEntidade(entAlvo?.id || ''),
            titulo: entAlvo?.titulo || basename(relAntigo, '.md'),
            arquivo: relAntigo,
            blocos: nBlocos,
            data,
          },
          ms: performance.now() - t0,
        };
      }

      entAlvo.atividade = 'parado';
      entAlvo.mudouEm = agora;
      salvarRegistroDisco(reg);
      const slugEst = slugEstado(entAlvo.id);
      const arqEst = join(pasta, '.bedrock', 'estado', `${slugEst}.json`);
      if (existsSync(arqEst)) {
        try {
          const est = JSON.parse(lerTextoSeguro(arqEst));
          est.etapa = 'arquivado';
          est.atualizado = data;
          escreverAtomico(arqEst, JSON.stringify(est, null, 2));
        } catch { /* ignora */ }
      }
      const dirLinha = join(pasta, '.bedrock', 'linha');
      mkdirSync(dirLinha, { recursive: true });
      appendFileSync(join(dirLinha, `${slugEst}.jsonl`), JSON.stringify({
        id: `${slugEst}-arquivar-${sha(agora).slice(0, 6)}`,
        data,
        tipo: 'fato',
        texto: `Arquivado${motivo ? `: ${motivo.trim()}` : ''}.`,
        quemDisse: 'agente',
      }) + '\n', 'utf8');

      return {
        texto: `arquivado: "${entAlvo.titulo}" (etapa=arquivado, atividade=parado, conteúdo preservado)`,
        dados: {
          vista: 'escrita',
          operacao: 'organizar',
          acao: 'arquivar',
          entidade: entAlvo.titulo,
          cor: corDaEntidade(entAlvo.id),
          titulo: entAlvo.titulo,
          arquivo: relAntigo,
          blocos: 0,
          data,
        },
        ms: performance.now() - t0,
      };
    }

    // ----- 5. LIXEIRA (reversível de 30 dias em .bedrock/lixeira/) -----
    if (acao === 'lixeira') {
      if (entAlvo?.id === 'entrada') throw new Error('A pasta Entrada não pode ir para a lixeira.');
      const { abs: absOrigem } = garantirDentroDaPasta(pasta, relAntigo);
      if (!existsSync(absOrigem)) throw new Error(`Arquivo ou pasta não encontrado no disco: ${relAntigo}`);

      const notasRemover = ehArq
        ? [relAntigo]
        : [...notas.keys()].filter(c => normCaminho(c).startsWith(`${normCaminho(relAntigo)}/`));

      const dirLixo = join(pasta, '.bedrock', 'lixeira', data, `${slugId(basename(relAntigo, '.md'))}-${sha(relAntigo + agora).slice(0, 6)}`);
      mkdirSync(dirLixo, { recursive: true });
      const absLixo = join(dirLixo, basename(relAntigo));
      moverSeguro(absOrigem, absLixo);
      const relLixo = relative(pasta, absLixo).split(sep).join('/');

      const idsRemover = new Set();
      const snapshots = {};
      if (entAlvo) {
        idsRemover.add(entAlvo.id);
        for (const descId of coletarDescendentesNoReg(reg, entAlvo.id)) idsRemover.add(descId);
        for (const rid of idsRemover) {
          if (reg.entidades[rid]) snapshots[rid] = reg.entidades[rid];
        }
        for (const rid of idsRemover) delete reg.entidades[rid];
        reg.raizFrentes = reg.raizFrentes.filter(r => !idsRemover.has(r));
        reg.raizProjetos = reg.raizProjetos.filter(r => !idsRemover.has(r));
        for (const e of Object.values(reg.entidades)) {
          if (Array.isArray(e.filhos) && e.filhos.some(f => idsRemover.has(f))) {
            e.filhos = e.filhos.filter(f => !idsRemover.has(f));
            e.mudouEm = agora;
          }
        }
        salvarRegistroDisco(reg);
      }

      const arqRegLixo = join(pasta, '.bedrock', 'lixeira', 'registro.jsonl');
      appendFileSync(arqRegLixo, JSON.stringify({
        data,
        em: agora,
        id: entAlvo?.id || null,
        titulo: entAlvo?.titulo || basename(relAntigo, '.md'),
        tipo: entAlvo?.tipo || (ehArq ? 'nota' : 'pasta'),
        caminhoOriginal: relAntigo,
        caminhoLixeira: relLixo,
        motivo: motivo || '',
        entidades: snapshots,
      }) + '\n', 'utf8');

      await reindexarLista(notasRemover, []);
      return {
        texto: `movido para a lixeira (reversível): "${relAntigo}" -> ${relLixo}\nremovido do índice: ${notasRemover.length} nota(s) e ${idsRemover.size} entidade(s)`,
        dados: {
          vista: 'escrita',
          operacao: 'organizar',
          acao: 'lixeira',
          entidade: 'Lixeira (.bedrock/lixeira)',
          cor: 'vinho',
          titulo: entAlvo?.titulo || basename(relAntigo, '.md'),
          arquivo: relLixo,
          blocos: 0,
          diff: { antes: relAntigo, depois: relLixo },
          data,
        },
        ms: performance.now() - t0,
      };
    }

    // ----- 6. ATALHO (symlink nativo em destino.filhos preservando casa canônica) -----
    if (acao === 'atalho') {
      if (!entAlvo) throw new Error(`Alvo "${alvo}" precisa estar registrado em .bedrock/entidades.json para criar atalho.`);
      if (entAlvo.id === 'entrada') throw new Error('A Entrada não aceita atalhos.');
      if (!destino) throw new Error('acao="atalho" exige o parâmetro "destino".');
      const dest = acharDestEntidade(destino);
      if (!dest || !dest.ent) throw new Error(`Destino inválido para atalho: "${destino}".`);
      if (entAlvo.id === dest.ent.id || eAncestralNoReg(reg, entAlvo.id, dest.ent.id)) {
        throw new Error(`Atalho inválido: criaria ciclo entre "${entAlvo.titulo}" e "${dest.ent.titulo}".`);
      }

      if (!Array.isArray(dest.ent.filhos)) dest.ent.filhos = [];
      if (remover) {
        if (entAlvo.casa === dest.ent.id) {
          throw new Error(`"${dest.ent.titulo}" é a casa canônica de "${entAlvo.titulo}", não um atalho. Use acao="mover" para mudar de casa.`);
        }
        dest.ent.filhos = dest.ent.filhos.filter(f => f !== entAlvo.id);
        dest.ent.mudouEm = agora;
        salvarRegistroDisco(reg);
        return {
          texto: `atalho removido: "${entAlvo.titulo}" não aparece mais em "${dest.ent.titulo}" (continua intacto na casa dele).`,
          dados: {
            vista: 'escrita',
            operacao: 'organizar',
            acao: 'atalho_removido',
            entidade: dest.ent.titulo,
            cor: corDaEntidade(dest.ent.id),
            titulo: entAlvo.titulo,
            arquivo: entAlvo.caminho || relAntigo,
            blocos: 0,
            data,
          },
          ms: performance.now() - t0,
        };
      }

      if (!entAlvo.casa) {
        const paiAtual = paiDe.get(entAlvo.id);
        if (paiAtual) entAlvo.casa = paiAtual;
        else if (reg.raizProjetos.includes(entAlvo.id)) entAlvo.casa = 'projetos';
      }
      if (!dest.ent.filhos.includes(entAlvo.id)) {
        dest.ent.filhos.push(entAlvo.id);
        dest.ent.mudouEm = agora;
      }
      salvarRegistroDisco(reg);
      return {
        texto: `atalho criado: "${entAlvo.titulo}" agora também aparece em "${dest.ent.titulo}" (casa canônica mantida).`,
        dados: {
          vista: 'escrita',
          operacao: 'organizar',
          acao: 'atalho',
          entidade: dest.ent.titulo,
          cor: corDaEntidade(dest.ent.id),
          titulo: entAlvo.titulo,
          arquivo: entAlvo.caminho || relAntigo,
          blocos: 0,
          data,
        },
        ms: performance.now() - t0,
      };
    }

    // ----- 7. ATUALIZAR_META -----
    if (acao === 'atualizar_meta') {
      if (!entAlvo) throw new Error(`Entidade "${alvo}" não encontrada em .bedrock/entidades.json.`);
      const alterados = [];
      if (typeof frase === 'string') {
        entAlvo.frase = frase.trim().slice(0, 390);
        alterados.push('frase');
      }
      if (cor) {
        entAlvo.cor = cor;
        alterados.push(`cor=${cor}`);
      }
      if (Array.isArray(apelidos)) {
        entAlvo.apelidos = [...new Set(apelidos.map(s => String(s).trim().slice(0, 100)).filter(Boolean))];
        alterados.push(`apelidos(${entAlvo.apelidos.length})`);
      }
      if (Array.isArray(sameAs)) {
        entAlvo.sameAs = [...new Set(sameAs.map(s => String(s).trim().slice(0, 200)).filter(Boolean))];
        alterados.push(`sameAs(${entAlvo.sameAs.length})`);
      }
      if (papeis && typeof papeis === 'object') {
        const atualPap = { ...(entAlvo.papeis || {}) };
        for (const [k, v] of Object.entries(papeis)) {
          if (v === '' || v === null) delete atualPap[k];
          else if (typeof v === 'string') atualPap[k] = v.trim().slice(0, 160);
        }
        if (Object.keys(atualPap).length) entAlvo.papeis = atualPap;
        else delete entAlvo.papeis;
        alterados.push(`papeis(${Object.keys(atualPap).length})`);
      }
      if (typeof hierarquia === 'boolean') {
        entAlvo.hierarquia = hierarquia;
        alterados.push(`hierarquia=${hierarquia}`);
      }
      if (chefe !== null && chefe !== undefined) {
        if (chefe === '') {
          delete entAlvo.chefe;
          alterados.push('chefe=(removido)');
        } else {
          const resChefe = resolverEntidadeQualquer(chefe);
          if (!resChefe?.ent || resChefe.ent.id === entAlvo.id) {
            throw new Error(`Chefe inválido: "${chefe}".`);
          }
          let cur = resChefe.ent.id;
          const vistos = new Set([entAlvo.id]);
          while (cur) {
            if (vistos.has(cur)) throw new Error(`Ciclo detectado na hierarquia de chefe com "${chefe}".`);
            vistos.add(cur);
            cur = reg.entidades[cur]?.chefe;
          }
          entAlvo.chefe = resChefe.ent.id;
          alterados.push(`chefe=${resChefe.ent.titulo}`);
        }
      }
      if (cargo && ehArq && relAntigo) {
        const { abs } = garantirDentroDaPasta(pasta, relAntigo);
        if (existsSync(abs)) {
          const { fm, corpo } = parsearNota(lerTextoSeguro(abs));
          fm.cargo = cargo.trim();
          fm.atualizado = data;
          escreverAtomico(abs, `${serializarFrontmatter(fm)}${corpo.trim()}\n`);
        }
        if (!entAlvo.frase) entAlvo.frase = cargo.trim().slice(0, 390);
        alterados.push(`cargo=${cargo.trim()}`);
      }

      if (!alterados.length) throw new Error('Nenhum campo de metadado informado em acao="atualizar_meta".');
      entAlvo.mudouEm = agora;
      salvarRegistroDisco(reg);

      const reindexar = ehArq && relAntigo
        ? [relAntigo]
        : (relAntigo ? [...notas.keys()].filter(c => normCaminho(c).startsWith(`${normCaminho(relAntigo)}/`)) : []);
      const nBlocos = reindexar.length ? await reindexarLista([], reindexar) : 0;

      return {
        texto: `atualizado: "${entAlvo.titulo}" (${alterados.join(', ')})`,
        dados: {
          vista: 'escrita',
          operacao: 'organizar',
          acao: 'atualizar_meta',
          entidade: entAlvo.titulo,
          cor: corDaEntidade(entAlvo.id),
          titulo: entAlvo.titulo,
          arquivo: entAlvo.caminho || relAntigo || entAlvo.id,
          blocos: nBlocos,
          diff: { antes: null, depois: alterados.join(' · ') },
          data,
        },
        ms: performance.now() - t0,
      };
    }

    throw new Error(`Ação desconhecida em organizar: "${acao}". Use criar, mover, renomear, arquivar, lixeira, atalho ou atualizar_meta.`);
  }

  async function aquecer() {
    if (!usarVetores || !sem) return false;
    try {
      await sem.embedConsulta('aquecimento inicial bedrock');
      return true;
    } catch {
      return false;
    }
  }

  return {
    pasta,
    mapaRaiz,
    mapaRaizEstruturado,
    buscar,
    escopo,
    pendencias,
    ler,
    anotar,
    escrever,
    editar,
    organizar,
    revisar,
    aplicarRevisao,
    aquecer,
    reler,
    info: () => ({
      pasta,
      temRegistro,
      frentes: raizFrentes.length,
      notas: notas.size,
      blocos: listaBlocos.length,
      dimVec,
      novosEmb,
      indexandoVetores,
      msCarga,
      modeloCarregado: sem ? sem.modeloCarregado() : false,
      rssMb: Math.round(process.memoryUsage().rss / 1048576),
    }),
    fechar: () => {
      clearTimeout(timerWatcher);
      watcher?.close();
      db.close();
      sem?.fechar();
    },
  };
}
