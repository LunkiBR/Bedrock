// Análise do Markdown da nota, pura e sem React: trechos editáveis, linhas de bloco e texto corrido.
// Markdown.tsx desenha o resultado; a tela da nota usa os trechos para editar um de cada vez.

export const RE_PR = /https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+/g;
const SO_PR = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/;
const CERCA = /^\s*```/;
const REGUA = /^\s*(?:-{3,}|_{3,}|\*{3,})\s*$/;
const CITACAO = /^>\s?(.*)$/;
// Linha separadora de tabela GFM: `|---|:---:|---:|` (as barras das pontas são opcionais).
const SEP_TABELA = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;
const ITEM = /^(\s*)([-*]|\d+\.) (?:\[([ xX])\] )?(.*)$/;

// Posição logo após o bloco YAML de frontmatter (`---\n...\n---`), ou 0 quando não há.
// Permite esconder metadados na leitura sem apagar o frontmatter ao editar o texto abaixo.
export function fimFrontmatter(md: string): number {
  const m = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/.exec(md);
  return m ? m[0].length : 0;
}

// ---------- trechos: cada título, lista, parágrafo, citação, régua e bloco de código se edita sozinho ----------

export interface Bloco { tipo: 'h' | 'li' | 'p' | 'codigo' | 'hr' | 'citacao'; src: string; de: number; ate: number }

// `de` e `ate` são posições no markdown inteiro: src === md.slice(de, ate). Trocar um trecho mexe só nele.
export function blocosDe(md: string): Bloco[] {
  const bl: Bloco[] = [];
  const inicio = fimFrontmatter(md);
  let atual: Bloco | null = null, cerca = false, pos = inicio;
  for (const bruta of md.slice(inicio).split('\n')) {
    const l = bruta.replace(/\r$/, ''), de = pos, ate = pos + l.length;
    pos += bruta.length + 1;
    if (cerca && atual) {
      atual.ate = ate; atual.src = md.slice(atual.de, ate);
      if (CERCA.test(l)) { cerca = false; atual = null; }
      continue;
    }
    if (CERCA.test(l)) { atual = { tipo: 'codigo', src: l, de, ate }; bl.push(atual); cerca = true; continue; }
    if (REGUA.test(l)) { bl.push({ tipo: 'hr', src: l, de, ate }); atual = null; continue; }
    const tipo = !l.trim()
      ? null
      : /^#{1,6} /.test(l)
        ? 'h'
        : CITACAO.test(l)
          ? 'citacao'
          : /^\s*([-*]|\d+\.) /.test(l)
            ? 'li'
            : 'p';
    if (!tipo) { atual = null; continue; }
    if (tipo === 'h') { bl.push({ tipo, src: l, de, ate }); atual = null; continue; }
    if (atual?.tipo === tipo) { atual.ate = ate; atual.src = md.slice(atual.de, ate); continue; }
    atual = { tipo, src: l, de, ate }; bl.push(atual);
  }
  return bl;
}

// O markdown com o trecho [de, ate) trocado por `valor`; sem texto, o trecho some junto com a linha em branco que o separava.
export function substituir(md: string, de: number, ate: number, valor: string): string {
  const v = valor.replace(/\s+$/, ''), a = md.slice(0, de);
  if (v.trim()) return a + v + md.slice(ate);
  const b = md.slice(ate).replace(/^\n+/, '');
  return b ? a + b : a.replace(/\n+$/, '\n');
}

// Um trecho novo no fim da nota.
export function acrescentar(md: string, valor: string): string {
  const v = valor.replace(/\s+$/, '');
  if (!v.trim()) return md;
  const base = md.replace(/\s+$/, '');
  return (base ? base + '\n\n' : '') + v + '\n';
}

// ---------- texto corrido: negrito, itálico, código, [[links]] e PRs ----------

export type Trecho =
  | { t: 'texto'; v: string }
  | { t: 'negrito'; f: Trecho[] }
  | { t: 'italico'; f: Trecho[] }
  | { t: 'codigo'; v: string }
  | { t: 'wiki'; alvo: string; rotulo: string }
  | { t: 'pr'; url: string };

const RE_INLINE = /\[\[([^\]]+)\]\]|(https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+)|\*\*([^*]+)\*\*|`([^`]+)`|\*([^*\s][^*]*)\*/g;

export function inline(texto: string): Trecho[] {
  const out: Trecho[] = [];
  let fim = 0;
  for (const m of texto.matchAll(RE_INLINE)) {
    if (m.index > fim) out.push({ t: 'texto', v: texto.slice(fim, m.index) });
    fim = m.index + m[0].length;
    if (m[1] !== undefined) { const [alvo = '', rotulo] = m[1].split('|'); out.push({ t: 'wiki', alvo: alvo.trim(), rotulo: (rotulo ?? alvo).trim() }); }
    else if (m[2] !== undefined) out.push({ t: 'pr', url: m[2] });
    else if (m[3] !== undefined) out.push({ t: 'negrito', f: inline(m[3]) });
    else if (m[4] !== undefined) out.push({ t: 'codigo', v: m[4] });
    else if (m[5] !== undefined) out.push({ t: 'italico', f: inline(m[5]) });
  }
  if (fim < texto.length) out.push({ t: 'texto', v: texto.slice(fim) });
  return out;
}

// Os nomes de nota citados com [[...]] (sem repetir, ignorando frontmatter).
export const alvosDe = (md: string): string[] => [...new Set([...md.slice(fimFrontmatter(md)).matchAll(/\[\[([^\]]+)\]\]/g)].map(m => (m[1] ?? '').split('|')[0]?.trim() ?? '').filter(Boolean))];
// As URLs de PR citadas (sem repetir).
export const urlsPr = (md: string): string[] => [...new Set(md.slice(fimFrontmatter(md)).match(RE_PR) ?? [])];

// ---------- blocos de um trecho: título, parágrafo, lista, citação, régua, código, PR sozinha na linha ----------

export interface Item { linha: number; marca: ' ' | 'x' | null; texto: string; falta: boolean; sub: Lista[] }
export interface Lista { ordenada: boolean; itens: Item[] }
export type Alinhar = 'left' | 'center' | 'right' | null;
export type No =
  | { t: 'tabela'; alinhar: Alinhar[]; cabeca: string[]; linhas: string[][] }
  | { t: 'h'; nivel: number; texto: string }
  | { t: 'p'; texto: string }
  | { t: 'hr' }
  | { t: 'citacao'; linhas: string[] }
  | { t: 'pr'; url: string }
  | { t: 'codigo'; texto: string }
  | { t: 'lista'; lista: Lista };

// Células de uma linha de tabela: separa em `|`, mas não dentro de [[alvo|rótulo]] nem após `\|`.
function celulas(linha: string): string[] {
  const cel: string[] = [];
  let atual = '', wiki = false;
  for (let i = 0; i < linha.length; i++) {
    const c = linha[i] ?? '';
    if (c === '\\' && linha[i + 1] === '|') { atual += '|'; i++; continue; }
    if (linha.startsWith('[[', i)) wiki = true;
    else if (wiki && linha.startsWith(']]', i)) wiki = false;
    if (c === '|' && !wiki) { cel.push(atual); atual = ''; } else atual += c;
  }
  cel.push(atual);
  const t = cel.map(x => x.trim());
  if (linha.trim().startsWith('|')) t.shift();
  if (linha.trim().endsWith('|') && !linha.trim().endsWith('\\|')) t.pop();
  return t;
}

// O título (# ) e o frontmatter YAML não viram nó: já ficam fora do corpo da leitura.
export function analisar(src: string): No[] {
  const corpo = src.slice(fimFrontmatter(src));
  const nos: No[] = [], linhas = corpo.split('\n');
  let pilha: { ind: number; lista: Lista }[] = [];
  for (let i = 0; i < linhas.length; i++) {
    const l = (linhas[i] ?? '').replace(/\r$/, '');
    if (CERCA.test(l)) {
      const dentro: string[] = [];
      while (++i < linhas.length && !CERCA.test(linhas[i] ?? '')) dentro.push((linhas[i] ?? '').replace(/\r$/, ''));
      pilha = [];
      nos.push({ t: 'codigo', texto: dentro.join('\n') });
      continue;
    }
    if (REGUA.test(l)) {
      pilha = [];
      nos.push({ t: 'hr' });
      continue;
    }
    const cit = CITACAO.exec(l);
    if (cit) {
      pilha = [];
      const grupo: string[] = [cit[1] ?? ''];
      while (i + 1 < linhas.length) {
        const prox = CITACAO.exec((linhas[i + 1] ?? '').replace(/\r$/, ''));
        if (!prox) break;
        grupo.push(prox[1] ?? '');
        i++;
      }
      nos.push({ t: 'citacao', linhas: grupo.filter(x => x.trim().length > 0) });
      continue;
    }
    const prox = (linhas[i + 1] ?? '').replace(/\r$/, '');
    if (l.includes('|') && SEP_TABELA.test(prox) && prox.includes('-') && celulas(prox).length === celulas(l).length) {
      pilha = [];
      const alinhar = celulas(prox).map((c): Alinhar => (c.startsWith(':') ? (c.endsWith(':') ? 'center' : 'left') : c.endsWith(':') ? 'right' : null));
      const cabeca = celulas(l), tab: string[][] = [];
      i++;
      while (i + 1 < linhas.length) {
        const r = (linhas[i + 1] ?? '').replace(/\r$/, '');
        if (!r.trim() || !r.includes('|')) break;
        const c = celulas(r);
        tab.push(cabeca.map((_, k) => c[k] ?? ''));
        i++;
      }
      nos.push({ t: 'tabela', alinhar, cabeca, linhas: tab });
      continue;
    }
    const it = ITEM.exec(l);
    if (it) {
      const ind = (it[1] ?? '').length, falta = /:\s*\?\s*$/.test(it[4] ?? '');
      const item: Item = { linha: i, marca: it[3] === undefined ? null : it[3] === ' ' ? ' ' : 'x', texto: falta ? (it[4] ?? '').replace(/:\s*\?\s*$/, '') : (it[4] ?? ''), falta, sub: [] };
      while (pilha.length && ind < (pilha.at(-1)?.ind ?? 0)) pilha.pop();
      const topo = pilha.at(-1);
      if (!topo || ind > topo.ind) {
        const nova: Lista = { ordenada: /\d/.test(it[2] ?? ''), itens: [] };
        const pai = topo?.lista.itens.at(-1);
        if (pai) pai.sub.push(nova); else nos.push({ t: 'lista', lista: nova });
        pilha.push({ ind, lista: nova });
      }
      pilha.at(-1)?.lista.itens.push(item);
      continue;
    }
    pilha = [];
    const h = /^(#{1,6}) (.*)$/.exec(l);
    if (h) { if ((h[1] ?? '').length > 1) nos.push({ t: 'h', nivel: (h[1] ?? '').length, texto: h[2] ?? '' }); continue; }
    const t = l.trim();
    if (t) nos.push(SO_PR.test(t) ? { t: 'pr', url: t } : { t: 'p', texto: l });
  }
  return nos;
}
