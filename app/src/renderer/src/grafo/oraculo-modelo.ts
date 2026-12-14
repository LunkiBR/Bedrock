// O modelo do Oráculo, tirado da base: o anel (cada frente é um arco do tamanho das suas notas, cada nota uma barra),
// os grupos (projeto, senão subfrente, senão as soltas da frente), as ligações e a árvore em 3D, em que a altura é o tempo.
// Funções puras, sem THREE nem DOM. O protótipo é design/teia/oraculo.js; aqui só mora o que não depende de pixel.
import { ESTADOS, type Base, type Cor, type Entidade, type Estado } from '@contrato/base';
import { norm } from '@/dominio';
import { f as fmt, localeAtual, tt } from '@/i18n';
import { fimFrontmatter } from '@/ui/md-analise';

export const K_NOTA = 0, K_PESSOA = 1, K_PROJ = 2, K_SUB = 3, K_RAIZ = 4;
export const TAU = Math.PI * 2;
// Entre frentes (rad); entre grupos e nas pontas (em notas).
export const GAP_FR = 1.8 * Math.PI / 180, GAP_GRUPO = 3.2, MARGEM = 0.6;
// A árvore: a altura é o tempo; o galho da frente no raio R1, o raminho do projeto no raio R2.
export const Y_T0 = 16, Y_T1 = 150, R1 = 30, R2 = 68, MAX_DEC = 30;
const TEXTO_MAX = 1600;
export const PSEUDO_PROJETOS = '#projetos';

export interface No {
  id: string; tipo: Entidade['tipo']; titulo: string; cor: Cor; dia: string;
  estados: Record<Estado, number> | undefined; decisoes: [Estado, string][];
  texto: string; resumo: string;
}
export interface Grupo {
  gi: number; f: number; ent: number; proj: boolean; itens: number[];
  u0: number; u1: number; s0: number; s1: number; ultimo: number;
  y0: number; y1: number; x: number; z: number; rj: number; noGalho: boolean;
}
// Um passo do caminho de um feixe: [nível (0 nota, 1 grupo, 2 frente, 3 centro), índice].
export type Passo = [number, number];
// Um feixe: as duas pontas, se é citação ou atalho (1) ou link (0), a opacidade, o caminho pela hierarquia e se cruza frentes.
export interface Lig { a: number; b: number; trac: number; alfa: number; caminho: Passo[]; cruza: boolean }

export interface Oraculo {
  ents: No[]; n: number; idx: Map<string, number>;
  kind: Uint8Array; casa: Int32Array;
  viz: number[][]; cit: number[][]; citTipo: number[][]; grau: number[]; nNotas: Int32Array;
  links: [number, number][]; impl: [number, number, number][];
  dia: Float64Array; projDe: Int32Array; desc: (i: number) => number[];
  frentes: number[]; fDe: Int32Array; nItens: Int32Array; unidades: Float32Array; porFrenteItens: number[][];
  grupos: Grupo[]; sItem: Float32Array; grupoDoItem: Int32Array; grupoDaEnt: Map<number, number>;
  util: number; ini0: Float32Array; ext0: Float32Array; N: number;
  grauT: Float32Array; altura: (i: number) => number;
  dT0: number; dT1: number; yDe: (d: number) => number;
  galho: { a: number; dx: number; dz: number; y0: number; y1: number }[];
  p3: Float32Array;
  lig: Lig[]; ligsDe: number[][];
}

export const ehItem = (o: Oraculo, i: number): boolean => o.kind[i] === K_NOTA || o.kind[i] === K_PESSOA;
const ehTexto = (e: Entidade): boolean => e.tipo === 'nota' || e.tipo === 'pessoa';
const cl = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
const dia = (iso: string): number => Date.parse(iso) / 864e5 || 0;

export function semente(s: number): () => number {
  return () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// A data de uma nota: a mais antiga entre a criação e o `atualizado` do frontmatter. A nota importada nasce no dia da importação;
// o `atualizado` guarda a data da fonte, que é mais velha. Sem nenhuma das duas, vazio.
export function diaDaNota(e: Pick<Entidade, 'criadaEm' | 'conteudo'>): string {
  const fonte = e.conteudo ? /^atualizado:\s*['"]?(\d{4}-\d{2}-\d{2})/m.exec(e.conteudo.slice(0, fimFrontmatter(e.conteudo)))?.[1] : undefined;
  return [e.criadaEm.slice(0, 10), fonte].filter((x): x is string => !!x).sort()[0] ?? '';
}

const corta = (t: string, n: number): string => (t.length > n ? t.slice(0, n).replace(/\s+\S*$/, '') + '…' : t);
export const textoDaNota = (conteudo: string | undefined): string => corta((conteudo ?? '').slice(fimFrontmatter(conteudo ?? '')).trim(), TEXTO_MAX);
const escapar = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Onde cada entidade mora de verdade: a casa, senão o primeiro que a lista, vindo das raízes. Um projeto com casa na pasta Projetos
// aparece na frente que o lista (atalho), como na tela de faixas; sem frente nenhuma, fica no grupo "Projetos" (o pseudo-raiz).
function casasDe(b: Base, ids: string[]): Map<string, string | null> {
  const listadaPor = new Map<string, string>();
  const vistos = new Set<string>();
  const descer = (id: string): void => {
    if (vistos.has(id)) return;
    vistos.add(id);
    for (const f of b.entidades[id]?.filhos ?? []) { if (!listadaPor.has(f)) listadaPor.set(f, id); descer(f); }
  };
  for (const r of ['entrada', ...b.raizFrentes, ...b.raizProjetos]) descer(r);
  const casa = new Map<string, string | null>();
  for (const id of ids) {
    const e = b.entidades[id] as Entidade;
    const dono = listadaPor.get(id), donoFrente = dono && b.entidades[dono]?.tipo === 'frente' ? dono : null;
    let c: string | null;
    if (id === 'entrada' || b.raizFrentes.includes(id)) c = null;
    else if (e.casa && e.casa !== 'projetos' && e.casa !== id && b.entidades[e.casa]) c = e.casa;
    else if (e.casa === 'projetos' || b.raizProjetos.includes(id)) c = donoFrente;
    else c = dono ?? (ehTexto(e) ? 'entrada' : null);
    casa.set(id, c);
  }
  return casa;
}

// Resolve o alvo de um [[link]]: id, título, sameAs ou apelido que só uma entidade tem (um "João" ambíguo não liga ao alvo errado).
function resolvedor(b: Base): (alvo: string) => string | undefined {
  const porTitulo = new Map<string, string>(), porSameAs = new Map<string, string>(), porApelido = new Map<string, string | null>();
  for (const e of Object.values(b.entidades)) {
    if (!porTitulo.has(norm(e.titulo))) porTitulo.set(norm(e.titulo), e.id);
    for (const s of e.sameAs ?? []) if (!porSameAs.has(norm(s))) porSameAs.set(norm(s), e.id);
    for (const a of e.apelidos ?? []) { const k = norm(a); porApelido.set(k, porApelido.has(k) && porApelido.get(k) !== e.id ? null : e.id); }
  }
  return alvo => {
    const q = norm(alvo.replace(/\.md$/i, ''));
    if (!q) return undefined;
    return b.entidades[alvo]?.id ?? b.entidades[q]?.id ?? porTitulo.get(q) ?? porSameAs.get(q) ?? porApelido.get(q) ?? undefined;
  };
}

export function construirOraculo(b: Base): Oraculo {
  const tr = tt().oraculo;
  const ids = Object.keys(b.entidades);
  const casaId = casasDe(b, ids);
  // Os projetos sem frente moram num pseudo-raiz, que vira uma frente do anel.
  const orfaos = ids.filter(id => b.entidades[id]?.tipo === 'projeto' && casaId.get(id) === null);
  const pseudo = orfaos.length > 0;
  const lista: (Entidade | null)[] = ids.map(id => b.entidades[id] as Entidade);
  if (pseudo) { ids.push(PSEUDO_PROJETOS); lista.push(null); for (const id of orfaos) casaId.set(id, PSEUDO_PROJETOS); casaId.set(PSEUDO_PROJETOS, null); }
  const n = ids.length, idx = new Map(ids.map((id, i) => [id, i]));
  const casa = new Int32Array(n).fill(-1);
  ids.forEach((id, i) => { const c = casaId.get(id); casa[i] = c != null && idx.has(c) ? (idx.get(c) as number) : -1; });
  const filhos: number[][] = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i++) if (casa[i]! >= 0) filhos[casa[i]!]!.push(i);

  const kind = new Uint8Array(n);
  ids.forEach((id, i) => {
    const e = lista[i];
    const t = e?.tipo ?? 'frente';
    kind[i] = t === 'nota' ? K_NOTA : t === 'pessoa' ? K_PESSOA : t === 'projeto' ? K_PROJ : (casa[i]! < 0 ? K_RAIZ : K_SUB);
  });
  const corDe = (i: number): Cor => { for (let c = i, g = 0; c >= 0 && g++ < 20; c = casa[c]!) { const cor = lista[c]?.cor; if (cor) return cor; } return 'roxo'; };
  const ents: No[] = ids.map((id, i) => {
    const e = lista[i];
    if (!e) return { id, tipo: 'frente', titulo: tr.projetosSoltos, cor: 'roxo', dia: '', estados: undefined, decisoes: [], texto: '', resumo: '' };
    const estados = e.itens.length ? Object.fromEntries(ESTADOS.map(s => [s, e.itens.filter(([x]) => x === s).length])) as Record<Estado, number> : undefined;
    return { id, tipo: e.tipo, titulo: e.titulo, cor: corDe(i), dia: ehTexto(e) ? diaDaNota(e) : e.criadaEm.slice(0, 10), estados, decisoes: e.itens, texto: ehTexto(e) ? textoDaNota(e.conteudo) : '', resumo: e.frase ?? '' };
  });

  // ---- ligações: [[links]] das notas, citações sem link a pessoas e projetos, e atalhos ----
  const resolver = resolvedor(b);
  const chavePar = (x: number, y: number): string => (x < y ? `${x}|${y}` : `${y}|${x}`);
  const linkMap = new Map<string, [number, number]>(), implMap = new Map<string, [number, number, number]>();
  const citaveis = ids.flatMap((id, i) => {
    const e = lista[i];
    if (!e || (e.tipo !== 'pessoa' && e.tipo !== 'projeto')) return [];
    const nomes = [e.titulo, ...(e.apelidos ?? [])].map(x => x.trim()).filter(x => x.length >= 4);
    if (!nomes.length) return [];
    return [{ i, baixos: nomes.map(x => x.toLowerCase()), re: new RegExp(`(?<![\\p{L}\\p{N}_])(?:${nomes.map(escapar).join('|')})(?![\\p{L}\\p{N}_])`, 'iu') }];
  });
  ids.forEach((id, i) => {
    const e = lista[i];
    if (!e) return;
    for (const f of e.filhos) { const j = idx.get(f); if (j !== undefined && j !== i && casa[j] !== i) implMap.set(chavePar(i, j), [i, j, 1]); }
    if (!ehTexto(e) || !e.conteudo) return;
    const corpo = e.conteudo.slice(fimFrontmatter(e.conteudo));
    for (const m of corpo.matchAll(/!?\[\[([^\]]+)\]\]/g)) {
      const alvo = (m[1] ?? '').split('|')[0]!.split('#')[0]!.trim(), j = idx.get(resolver(alvo) ?? '');
      if (j !== undefined && j !== i) linkMap.set(chavePar(i, j), [i, j]);
    }
    const baixo = corpo.toLowerCase();
    for (const c of citaveis) {
      if (c.i === i || c.i === casa[i] || linkMap.has(chavePar(i, c.i)) || !c.baixos.some(x => baixo.includes(x)) || !c.re.test(corpo)) continue;
      implMap.set(chavePar(i, c.i), [i, c.i, 0]);
    }
  });
  // A casa de uma nota já é a ligação dela com o projeto; uma citação que repete um link sai.
  for (const k of linkMap.keys()) implMap.delete(k);
  const links = [...linkMap.values()], impl = [...implMap.values()];
  const viz: number[][] = Array.from({ length: n }, () => []), cit: number[][] = Array.from({ length: n }, () => []), citTipo: number[][] = Array.from({ length: n }, () => []);
  for (const [a, c] of links) { viz[a]!.push(c); viz[c]!.push(a); }
  for (const [a, c, t] of impl) { cit[a]!.push(c); citTipo[a]!.push(t); cit[c]!.push(a); citTipo[c]!.push(t); }

  const projDe = new Int32Array(n).fill(-1), nNotas = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    let c = kind[i] === K_PROJ ? i : casa[i]!, g = 0;
    while (c >= 0 && kind[c] !== K_PROJ && g++ < 20) c = casa[c]!;
    projDe[i] = c >= 0 && kind[c] === K_PROJ ? c : -1;
    if (kind[i] === K_NOTA) { let a = casa[i]!; g = 0; while (a >= 0 && g++ < 20) { nNotas[a]!++; a = casa[a]!; } }
  }
  const cache: (number[] | undefined)[] = Array.from({ length: n });
  const desc = (i: number): number[] => {
    const feito = cache[i];
    if (feito) return feito;
    const out: number[] = [], pilha = [i];
    while (pilha.length) for (const f of filhos[pilha.pop()!]!) { out.push(f); pilha.push(f); }
    return (cache[i] = out);
  };
  const diaN = new Float64Array(n);
  for (let i = 0; i < n; i++) diaN[i] = dia(ents[i]!.dia);

  // ---- as frentes do anel: as raízes e, se tiverem notas, a Entrada e o pseudo-raiz ----
  const raizes = b.raizFrentes.map(id => idx.get(id)).filter((i): i is number => i !== undefined);
  const extras: number[] = [];
  for (let i = 0; i < n; i++) if (kind[i] === K_RAIZ && !raizes.includes(i)) extras.push(i);
  const item = (i: number): boolean => kind[i] === K_NOTA || kind[i] === K_PESSOA;
  // Uma frente sem nota nenhuma não tem arco: fica fora do anel.
  const frentes = [...raizes, ...extras].filter(r => desc(r).some(item));
  const NF = frentes.length, fDe = new Int32Array(n).fill(-1);
  frentes.forEach((r, f) => { fDe[r] = f; for (const d of desc(r)) fDe[d] = f; });

  // ---- grupos: o projeto da nota; sem projeto, a subfrente mais próxima; sem as duas, as soltas da frente ----
  const subDe = (i: number): number => { let c = casa[i]!, g = 0; while (c >= 0 && g++ < 20) { if (kind[c] === K_SUB && casa[c]! >= 0) return c; if (kind[c] === K_RAIZ) return -1; c = casa[c]!; } return -1; };
  const porDia = (a: number, c: number): number => diaN[a]! - diaN[c]! || a - c;
  const sItem = new Float32Array(n).fill(-1), grupos: Grupo[] = [], unidades = new Float32Array(NF), nItens = new Int32Array(NF);
  const grupoDoItem = new Int32Array(n).fill(-1), grupoDaEnt = new Map<number, number>();
  const porFrenteItens: number[][] = frentes.map(() => []);
  let N = 0;
  frentes.forEach((r, f) => {
    const d = desc(r), itens = d.filter(item), projs = d.filter(x => kind[x] === K_PROJ);
    N += itens.length;
    const por = new Map<number, number[]>(projs.map(p => [p, []])), soltas: number[] = [];
    for (const i of itens) {
      const p = projDe[i]!;
      if (p >= 0 && por.has(p)) { por.get(p)!.push(i); continue; }
      const s = subDe(i);
      if (s >= 0) { if (!por.has(s)) por.set(s, []); por.get(s)!.push(i); } else soltas.push(i);
    }
    const chaves = [...por.keys()].sort(porDia);
    const base = (ent: number, its: number[]): Grupo => ({ gi: 0, f, ent, proj: ent >= 0 && kind[ent] === K_PROJ, itens: its.sort(porDia), u0: 0, u1: 0, s0: 0, s1: 0, ultimo: 0, y0: 0, y1: 0, x: 0, z: 0, rj: 0, noGalho: false });
    const grs = chaves.map(e => base(e, por.get(e)!));
    if (soltas.length) grs.push(base(-1, soltas));
    let u = MARGEM;
    grs.forEach((g, k) => {
      if (k) u += GAP_GRUPO;
      g.u0 = u; g.itens.forEach((i, j) => { sItem[i] = u + j + 0.5; }); u += Math.max(g.itens.length, g.itens.length ? 0 : 1.2); g.u1 = u;
      g.gi = grupos.length; grupos.push(g); if (g.ent >= 0) grupoDaEnt.set(g.ent, g.gi);
      for (const i of g.itens) grupoDoItem[i] = g.gi;
    });
    u += MARGEM; unidades[f] = u; nItens[f] = itens.length; porFrenteItens[f] = itens;
    for (const g of grs) { for (const i of g.itens) sItem[i] = sItem[i]! / u; g.s0 = g.u0 / u; g.s1 = g.u1 / u; }
  });
  for (const g of grupos) g.ultimo = Math.max(0, ...g.itens.map(i => diaN[i]!), g.ent >= 0 ? diaN[g.ent]! : 0);

  // ---- ângulos de relógio (do topo, sentido horário): o 100% do anel é a soma das notas ----
  const util = TAU - NF * GAP_FR;
  const ext0 = new Float32Array(NF), ini0 = new Float32Array(NF);
  { let a = GAP_FR / 2; for (let f = 0; f < NF; f++) { ext0[f] = N ? util * nItens[f]! / N : 0; ini0[f] = a; a += ext0[f]! + GAP_FR; } }

  // ---- alturas: links + citações; o p98 vira o topo ----
  const grauT = new Float32Array(n); for (let i = 0; i < n; i++) grauT[i] = viz[i]!.length + cit[i]!.length;
  const grausItens = [...Array(n).keys()].filter(i => item(i) && fDe[i]! >= 0).map(i => grauT[i]!).sort((x, y) => x - y);
  const p98 = Math.max(4, grausItens[Math.floor(grausItens.length * 0.98)] || 4);
  const altura = (i: number): number => 2.4 + (30 - 2.4) * Math.min(1, Math.sqrt(grauT[i]! / p98));

  // ---- tempo: a altura da árvore ----
  let dT0 = Infinity, dT1 = -Infinity;
  for (let i = 0; i < n; i++) if ((item(i) || kind[i] === K_PROJ) && fDe[i]! >= 0 && diaN[i]) { dT0 = Math.min(dT0, diaN[i]!); dT1 = Math.max(dT1, diaN[i]!); }
  if (!(dT1 > dT0)) { dT0 = 0; dT1 = 1; }
  const yDe = (d: number): number => Y_T0 + (Y_T1 - Y_T0) * cl((d - dT0) / (dT1 - dT0), 0, 1);

  // ---- árvore: galho da frente no raio R1, raminho do grupo no raio R2, cada um do primeiro ao último dia ----
  const rnd = semente(20261211);
  const gauss = (): number => { let u = 0; while (u === 0) u = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * rnd()); };
  const dirA = (a: number): [number, number] => [Math.sin(a), -Math.cos(a)]; // o anel deitado: y vira -z
  const galho = frentes.map((r, f) => {
    let s = Infinity, e = -Infinity;
    for (const i of porFrenteItens[f]!) { s = Math.min(s, diaN[i]!); e = Math.max(e, diaN[i]!); }
    if (!(e >= s)) s = e = diaN[r] || dT0;
    const a = ini0[f]! + ext0[f]! / 2, [dx, dz] = dirA(a);
    return { a, dx, dz, y0: yDe(s), y1: yDe(e) };
  });
  const p3 = new Float32Array(n * 3).fill(NaN);
  for (let f = 0; f < NF; f++) {
    const gs = grupos.filter(g => g.f === f), G = galho[f]!, outros = gs.filter(g => g.ent >= 0).length;
    gs.forEach((g, k) => {
      let s = Infinity, e = -Infinity;
      for (const i of g.itens) { s = Math.min(s, diaN[i]!); e = Math.max(e, diaN[i]!); }
      if (g.ent >= 0 && diaN[g.ent]) { s = Math.min(s, diaN[g.ent]!); if (!(e >= s)) e = s; }
      if (!(e >= s)) s = e = dT0;
      g.y0 = cl(yDe(s), G.y0, G.y1); g.y1 = Math.max(g.y0, yDe(e));
      g.noGalho = g.ent < 0 && outros > 0; // as soltas de uma frente com grupos ficam no próprio galho
      const a = g.noGalho ? G.a : ini0[f]! + (g.s0 + g.s1) / 2 * ext0[f]!, [dx, dz] = dirA(a), rr = g.noGalho ? R1 : R2 + (gs.length > 1 ? (k % 2 ? 9 : -5) : 0);
      g.x = dx * rr; g.z = dz * rr; g.rj = 1.1 + 0.24 * Math.sqrt(g.itens.length);
      for (const i of g.itens) { const ang = rnd() * TAU, rad = Math.abs(gauss()) * g.rj * 0.55; p3[i * 3] = g.x + Math.cos(ang) * rad; p3[i * 3 + 1] = yDe(diaN[i]!); p3[i * 3 + 2] = g.z + Math.sin(ang) * rad; }
      if (g.ent >= 0) p3.set([g.x, g.y1 + 2.5, g.z], g.ent * 3);
    });
    p3.set([G.dx * R1, G.y1 + 3, G.dz * R1], frentes[f]! * 3);
  }
  for (let i = 0; i < n; i++) if (Number.isNaN(p3[i * 3]!) && fDe[i]! >= 0) { const G = galho[fDe[i]!]!; p3.set([G.dx * R1, G.y1, G.dz * R1], i * 3); }

  // ---- feixes: links e citações pela hierarquia (nota, grupo, frente, centro), como em Holten (2006) ----
  const subir = (e: number): Passo[] => {
    const c: Passo[] = [];
    if (item(e)) { c.push([0, e]); const gi = grupoDoItem[e]!; if (gi >= 0 && grupos[gi]!.ent >= 0) c.push([1, gi]); }
    else if (grupoDaEnt.has(e)) c.push([1, grupoDaEnt.get(e)!]);
    c.push([2, fDe[e]!]);
    return c;
  };
  const caminho = (a: number, c: number): Passo[] | null => {
    const A = subir(a), B = subir(c);
    for (let i = 0; i < A.length; i++) {
      const j = B.findIndex(x => x[0] === A[i]![0] && x[1] === A[i]![1]);
      if (j >= 0) { const p = A.slice(0, i + 1).concat(B.slice(0, j).reverse()); return p.length < 2 ? null : p; }
    }
    return A.concat([[3, 0]], B.slice().reverse());
  };
  const lig: Lig[] = [];
  const entra = (a: number, c: number, trac: number): void => {
    if (a === c || fDe[a]! < 0 || fDe[c]! < 0) return;
    const p = caminho(a, c);
    if (!p) return;
    const cruza = fDe[a] !== fDe[c], mesmo = !cruza && grupoDoItem[a]! >= 0 && grupoDoItem[a] === grupoDoItem[c];
    lig.push({ a, b: c, trac, alfa: trac ? 0.045 : cruza ? 0.3 : mesmo ? 0.07 : 0.15, caminho: p, cruza });
  };
  for (const [a, c] of links) entra(a, c, 0);
  for (const [a, c] of impl) entra(a, c, 1);
  const ligsDe: number[][] = Array.from({ length: n }, () => []);
  lig.forEach((l, k) => { ligsDe[l.a]!.push(k); ligsDe[l.b]!.push(k); });

  return { ents, n, idx, kind, casa, viz, cit, citTipo, grau: viz.map(v => v.length), nNotas, links, impl, dia: diaN, projDe, desc, frentes, fDe, nItens, unidades, porFrenteItens, grupos, sItem, grupoDoItem, grupoDaEnt, util, ini0, ext0, N, grauT, altura, dT0, dT1, yDe, galho, p3, lig, ligsDe };
}

// ---------- o que o painel e a dica mostram ----------

export const nomeGrupo = (o: Oraculo, g: Grupo): string =>
  g.ent >= 0 ? o.ents[g.ent]!.titulo
    : o.grupos.some(x => x.f === g.f && x !== g) ? fmt(tt().oraculo.soltasDe, { frente: o.ents[o.frentes[g.f]!]!.titulo })
      : o.ents[o.frentes[g.f]!]!.titulo;

// Quem mora numa frente: pessoas (a frente Pessoas) ou notas.
export const unidadeDe = (o: Oraculo, f: number): 'pessoas' | 'notas' => { const i = o.porFrenteItens[f]?.[0]; return i !== undefined && o.kind[i] === K_PESSOA ? 'pessoas' : 'notas'; };

// Com quem o grupo conversa: as ligações que saem dele, por grupo de destino (ou por frente, se o destino não tem grupo), da maior à menor.
export function grupoLigados(o: Oraculo, g: Grupo): { tipo: 'g' | 'f'; id: number; n: number }[] {
  const dentro = new Set([...g.itens, g.ent]), conta = new Map<string, { tipo: 'g' | 'f'; id: number; n: number }>();
  for (const i of dentro) {
    if (i < 0) continue;
    for (const l of o.ligsDe[i]!) {
      const x = o.lig[l]!, outro = x.a === i ? x.b : x.a;
      if (dentro.has(outro)) continue;
      const go = o.grupoDoItem[outro]! >= 0 ? o.grupoDoItem[outro]! : o.grupoDaEnt.get(outro) ?? -1;
      const tipo = go >= 0 ? 'g' : 'f', id = go >= 0 ? go : o.fDe[outro]!, k = tipo + id;
      const c = conta.get(k) ?? { tipo, id, n: 0 };
      c.n++; conta.set(k, c);
    }
  }
  return [...conta.values()].sort((a, b) => b.n - a.n);
}

// A trilha de um grupo ou de uma nota: frente › subfrentes › projeto.
export function trilhaDe(o: Oraculo, i: number, g: Grupo | null): string {
  const partes = [o.ents[o.frentes[g ? g.f : o.fDe[i]!]!]!.titulo];
  if (g) {
    let c = g.ent >= 0 ? o.casa[g.ent]! : -1, k = 0;
    const sobe: string[] = [];
    while (c >= 0 && o.kind[c] !== K_RAIZ && k++ < 10) { sobe.unshift(o.ents[c]!.titulo); c = o.casa[c]!; }
    partes.push(...sobe);
  } else { const gi = o.grupoDoItem[i]!; if (gi >= 0 && o.grupos[gi]!.ent >= 0) partes.push(o.ents[o.grupos[gi]!.ent]!.titulo); }
  return partes.join(' › ');
}

export const somaEstados = (o: Oraculo, lista: number[]): Record<Estado, number> | null => {
  const tot: Record<Estado, number> = { firme: 0, incerto: 0, conflito: 0, entregue: 0 };
  let alguma = false;
  for (const x of lista) { const es = x >= 0 ? o.ents[x]?.estados : undefined; if (es) { alguma = true; for (const e of ESTADOS) tot[e] += es[e] || 0; } }
  return alguma ? tot : null;
};

// Datas: "12/03/2026" em português, "03/12/2026" em inglês; a curta tem o ano com dois dígitos. O dia vem em UTC, sem horário.
const fmtData = (ano: 'numeric' | '2-digit', iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat(localeAtual(), { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: ano }).format(d);
};
export const dataLonga = (iso: string): string => fmtData('numeric', iso);
export const dataCurta = (iso: string): string => fmtData('2-digit', iso);
// "jan 2025", a partir de um dia (em dias desde 1970).
export const mesAno = (d: number): string => { const x = new Date(d * 864e5); return `${tt().oraculo.meses[x.getUTCMonth()] ?? ''} ${x.getUTCFullYear()}`; };

// O modelo de uma base, calculado uma vez por versão dela (a tela se redesenha a cada passo do mouse, o modelo não).
const guardados = new WeakMap<Base, Oraculo>();
export function oraculoDe(b: Base): Oraculo {
  let o = guardados.get(b);
  if (!o) { o = construirOraculo(b); guardados.set(b, o); }
  return o;
}
