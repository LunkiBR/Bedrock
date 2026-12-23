// O desenho das peças, sem React: o bloco isométrico (grande) e a mesma forma vista de cima (pequena).
// O bloco é pedra: silhueta arredondada por baixo, que aparece nas arestas como luz, três faces por cima, veios nos lados e a forma gravada no topo.
type Pt = [number, number];
type Forma = ({ p: Pt[]; r: number } | { c: [number, number, number] } | { l: [number, number, number, number, number] } | { dentes: [number, number, number, number, number] }) & { furo?: boolean };
// Classe da face (b borda, l e r lados, t topo, v veio, fu fundo da forma, ic forma) e o caminho dela.
export type Face = [classe: string, d: string];

const C30 = 0.8660254;
const iso = (x: number, y: number, z: number): Pt => [(x - y) * C30, (x + y) * 0.5 - z];
const ret = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const fx = (v: number): string => String(Math.round(v * 100) / 100);

// As formas moram num quadrado de 0 a 1, grossas e com canto redondo, para ler tanto em 84 px quanto em 16 px.
const FORMAS: Record<string, Forma[]> = {
  camadas: [{ p: [[0.5, 0.12], [0.9, 0.34], [0.5, 0.56], [0.1, 0.34]], r: 0.06 }, { p: [[0.1, 0.52], [0.5, 0.74], [0.9, 0.52], [0.9, 0.64], [0.5, 0.86], [0.1, 0.64]], r: 0.04 }],
  linhas: [{ p: ret(0.16, 0.19, 0.68, 0.14), r: 0.06 }, { p: ret(0.16, 0.43, 0.68, 0.14), r: 0.06 }, { p: ret(0.16, 0.67, 0.42, 0.14), r: 0.06 }],
  muitas: [{ p: ret(0.16, 0.14, 0.68, 0.11), r: 0.05 }, { p: ret(0.16, 0.34, 0.5, 0.11), r: 0.05 }, { p: ret(0.16, 0.54, 0.68, 0.11), r: 0.05 }, { p: ret(0.16, 0.74, 0.34, 0.11), r: 0.05 }],
  pasta: [{ p: [[0.12, 0.2], [0.42, 0.2], [0.53, 0.32], [0.88, 0.32], [0.88, 0.8], [0.12, 0.8]], r: 0.07 }],
  fluxo: [{ l: [0.25, 0.5, 0.76, 0.24, 0.08] }, { l: [0.25, 0.5, 0.76, 0.76, 0.08] }, { c: [0.25, 0.5, 0.16] }, { c: [0.76, 0.24, 0.13] }, { c: [0.76, 0.76, 0.13] }],
  pessoa: [{ c: [0.5, 0.31, 0.18] }, { p: [[0.16, 0.88], [0.16, 0.7], [0.32, 0.56], [0.68, 0.56], [0.84, 0.7], [0.84, 0.88]], r: 0.1 }],
  dupla: [{ c: [0.35, 0.33, 0.155] }, { p: [[0.07, 0.84], [0.07, 0.69], [0.21, 0.56], [0.49, 0.56], [0.63, 0.69], [0.63, 0.84]], r: 0.09 }, { c: [0.74, 0.37, 0.115] }, { p: [[0.72, 0.56], [0.83, 0.56], [0.94, 0.67], [0.94, 0.84], [0.72, 0.84]], r: 0.06 }],
  coracao: [{ p: [[0.5, 0.88], [0.1, 0.5], [0.1, 0.27], [0.28, 0.14], [0.5, 0.29], [0.72, 0.14], [0.9, 0.27], [0.9, 0.5]], r: 0.13 }],
  engrenagem: [{ dentes: [0.5, 0.5, 0.41, 0.3, 8] }, { c: [0.5, 0.5, 0.14], furo: true }],
  prompts: [{ l: [0.2, 0.27, 0.45, 0.5, 0.13] }, { l: [0.45, 0.5, 0.2, 0.73, 0.13] }, { p: ret(0.52, 0.67, 0.34, 0.13), r: 0.055 }],
  alerta: [{ p: [[0.5, 0.1], [0.94, 0.88], [0.06, 0.88]], r: 0.12 }, { p: ret(0.45, 0.36, 0.1, 0.26), r: 0.04, furo: true }, { c: [0.5, 0.74, 0.06], furo: true }],
  fatia: [{ p: [[0.1, 0.24], [0.5, 0.12], [0.9, 0.24], [0.5, 0.93]], r: 0.08 }, { c: [0.4, 0.37, 0.08], furo: true }, { c: [0.62, 0.41, 0.07], furo: true }, { c: [0.5, 0.63, 0.065], furo: true }],
  grafico: [{ p: ret(0.13, 0.54, 0.2, 0.33), r: 0.05 }, { p: ret(0.4, 0.35, 0.2, 0.52), r: 0.05 }, { p: ret(0.67, 0.13, 0.2, 0.74), r: 0.05 }],
  chave: [{ c: [0.29, 0.5, 0.21] }, { c: [0.29, 0.5, 0.09], furo: true }, { p: ret(0.46, 0.435, 0.44, 0.13), r: 0.04 }, { p: ret(0.75, 0.5, 0.13, 0.22), r: 0.04 }],
  livro: [{ p: [[0.08, 0.2], [0.45, 0.28], [0.45, 0.84], [0.08, 0.76]], r: 0.05 }, { p: [[0.55, 0.28], [0.92, 0.2], [0.92, 0.76], [0.55, 0.84]], r: 0.05 }],
  casa: [{ p: [[0.5, 0.1], [0.92, 0.46], [0.8, 0.5], [0.8, 0.88], [0.2, 0.88], [0.2, 0.5], [0.08, 0.46]], r: 0.05 }, { p: ret(0.41, 0.58, 0.18, 0.31), r: 0.03, furo: true }],
  calendario: [{ p: ret(0.12, 0.18, 0.76, 0.7), r: 0.1 }, { p: ret(0.22, 0.4, 0.56, 0.38), r: 0.03, furo: true }, { p: ret(0.28, 0.08, 0.11, 0.2), r: 0.04 }, { p: ret(0.61, 0.08, 0.11, 0.2), r: 0.04 }, { p: ret(0.52, 0.55, 0.17, 0.15), r: 0.03 }],
  balao: [{ p: [[0.1, 0.16], [0.9, 0.16], [0.9, 0.7], [0.5, 0.7], [0.26, 0.92], [0.26, 0.7], [0.1, 0.7]], r: 0.09 }],
  codigo: [{ l: [0.34, 0.26, 0.12, 0.5, 0.12] }, { l: [0.12, 0.5, 0.34, 0.74, 0.12] }, { l: [0.66, 0.26, 0.88, 0.5, 0.12] }, { l: [0.88, 0.5, 0.66, 0.74, 0.12] }, { l: [0.56, 0.2, 0.44, 0.8, 0.1] }],
  alvo: [{ c: [0.5, 0.5, 0.41] }, { c: [0.5, 0.5, 0.29], furo: true }, { c: [0.5, 0.5, 0.16] }],
  mala: [{ p: ret(0.33, 0.14, 0.34, 0.22), r: 0.07 }, { p: ret(0.42, 0.22, 0.16, 0.14), r: 0.02, furo: true }, { p: ret(0.08, 0.32, 0.84, 0.52), r: 0.09 }, { p: ret(0.42, 0.5, 0.16, 0.13), r: 0.03, furo: true }],
  raio: [{ p: [[0.6, 0.07], [0.18, 0.56], [0.45, 0.56], [0.38, 0.93], [0.82, 0.42], [0.54, 0.42]], r: 0.04 }],
  bandeira: [{ p: ret(0.17, 0.1, 0.12, 0.82), r: 0.05 }, { p: [[0.34, 0.15], [0.88, 0.15], [0.75, 0.37], [0.88, 0.59], [0.34, 0.59]], r: 0.05 }]
};

// O contorno de uma forma: os pontos e o raio dos cantos.
function contorno(f: Forma): { pts: Pt[]; r: number } {
  if ('p' in f) return { pts: f.p, r: f.r };
  if ('c' in f) { const [x, y, r] = f.c; return { pts: Array.from({ length: 28 }, (_, i): Pt => [x + r * Math.cos((i / 28) * 2 * Math.PI), y + r * Math.sin((i / 28) * 2 * Math.PI)]), r: 0 }; }
  if ('l' in f) {
    const [x1, y1, x2, y2, w] = f.l, n = Math.hypot(x2 - x1, y2 - y1), tx = ((x2 - x1) / n) * w / 2, ty = ((y2 - y1) / n) * w / 2;
    return { pts: [[x1 - ty - tx, y1 + tx - ty], [x2 - ty + tx, y2 + tx + ty], [x2 + ty + tx, y2 - tx + ty], [x1 + ty - tx, y1 - tx - ty]], r: w / 2 };
  }
  const [cx, cy, fora, dentro, n] = f.dentes, pts: Pt[] = [];
  for (let i = 0; i < n; i++) for (const [k, raio] of [[-0.3, dentro], [-0.19, fora], [0.19, fora], [0.3, dentro]] as Pt[]) { const a = ((i + k) / n) * 2 * Math.PI; pts.push([cx + raio * Math.cos(a), cy + raio * Math.sin(a)]); }
  return { pts, r: 0.025 };
}

// Um polígono com cantos redondos (o raio pode mudar de canto para canto). O canto se faz antes de projetar, então sai certo na perspectiva.
function tracar(pts: Pt[], raio: number | number[], m: (p: Pt) => Pt = p => p): string {
  const n = pts.length;
  let d = '';
  pts.forEach((b, i) => {
    const r = Array.isArray(raio) ? (raio[i] ?? 0) : raio;
    const junto = (o: Pt): Pt => { const l = Math.hypot(o[0] - b[0], o[1] - b[1]) || 1, k = Math.min(r, l / 2) / l; return m([b[0] + (o[0] - b[0]) * k, b[1] + (o[1] - b[1]) * k]); };
    const cab = i ? 'L' : 'M', q = m(b);
    if (!r) { d += cab + fx(q[0]) + ' ' + fx(q[1]); return; }
    const p = junto(pts[(i + n - 1) % n] as Pt), s = junto(pts[(i + 1) % n] as Pt);
    d += cab + fx(p[0]) + ' ' + fx(p[1]) + 'Q' + fx(q[0]) + ' ' + fx(q[1]) + ' ' + fx(s[0]) + ' ' + fx(s[1]);
  });
  return d + 'Z';
}

// Cada forma vira um caminho; o furo entra no caminho da anterior (preenchimento par-ímpar).
function caminhos(nome: string, m: (p: Pt) => Pt): string[] {
  const out: string[] = [];
  for (const f of FORMAS[nome] ?? []) {
    const { pts, r } = contorno(f), d = tracar(pts, r, m);
    if (f.furo && out.length) out[out.length - 1] += d; else out.push(d);
  }
  return out;
}

// Encolhe a face um fio em direção ao centro dela: a silhueta clara por baixo aparece como a aresta iluminada.
function recuar(pts: Pt[], k: number): Pt[] {
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  return pts.map(([x, y]) => { const l = Math.hypot(x - cx, y - cy) || 1; return [cx + (x - cx) * (1 - k / l), cy + (y - cy) * (1 - k / l)]; });
}

// Um bloco no chão z, com a altura h. Veio: [altura relativa, onde começa à esquerda, até onde vai à direita].
function bloco(x: number, y: number, z: number, a: number, h: number, raio: number, veios: [number, number, number][] = []): Face[] {
  const T: Pt[] = [iso(x, y, z + h), iso(x + a, y, z + h), iso(x + a, y + a, z + h), iso(x, y + a, z + h)];
  const L: Pt[] = [iso(x, y + a, z + h), iso(x + a, y + a, z + h), iso(x + a, y + a, z), iso(x, y + a, z)];
  const R: Pt[] = [iso(x + a, y, z + h), iso(x + a, y + a, z + h), iso(x + a, y + a, z), iso(x + a, y, z)];
  const c = Math.min(raio, h / 2.2), lado = [c * 0.7, 3, c * 0.7, c];
  return [
    ['b', tracar([T[0] as Pt, T[1] as Pt, R[3] as Pt, L[2] as Pt, L[3] as Pt, T[3] as Pt], raio)],
    ['l', tracar(recuar(L, 1.6), lado)], ['r', tracar(recuar(R, 1.6), lado)], ['t', tracar(recuar(T, 1.6), [raio, raio * 0.7, 5, raio * 0.7])],
    ...veios.map(([v, de, ate]): Face => {
      const zz = z + h * v, p = [iso(x + de * a, y + a, zz), iso(x + a, y + a, zz), iso(x + a, y + a - ate * a, zz)];
      return ['v', p.map((q, i) => (i ? 'L' : 'M') + fx(q[0]) + ' ' + fx(q[1])).join('')];
    })
  ];
}

// A forma gravada no topo: primeiro o fundo dela, um pouco abaixo, depois a forma.
function gravada(nome: string, z: number): Face[] {
  const em = (alto: number) => (p: Pt): Pt => iso(8 + p[0] * 88, 8 + p[1] * 88, alto);
  return [['fu', caminhos(nome, em(z - 3.4)).join('')], ...caminhos(nome, em(z)).map((d): Face => ['ic', d])];
}

const guardadas = new Map<string, Face[]>();
// As faces de uma peça: cubo (frente), laje (projeto), folha ou pilha de folhas. viewBox -100 -104 200 208.
export function facesDa(tipo: string, forma: string): Face[] {
  const chave = tipo + ':' + forma;
  let f = guardadas.get(chave);
  if (!f) {
    if (tipo === 'folha') f = [...bloco(2, 2, 0, 100, 14, 10), ...gravada(forma, 14)];
    else if (tipo === 'laje') f = [...bloco(0, 0, 18, 104, 38, 12, [[0.5, 0.34, 0.6]]), ...gravada(forma, 56)];
    else if (tipo === 'pilha') f = [...bloco(2, 2, 0, 100, 15, 9), ...bloco(2, 2, 21, 100, 15, 9), ...bloco(2, 2, 42, 100, 15, 9), ...gravada(forma, 57)];
    else f = [...bloco(0, 0, 0, 103, 86, 12, [[0.68, 0.46, 0.28], [0.4, 0.16, 0.7]]), ...gravada(forma, 86)];
    guardadas.set(chave, f);
  }
  return f;
}
// O bloco que ainda não existe: só o contorno, tracejado.
export const contornoVazio = (): Face[] => bloco(0, 0, 0, 103, 86, 12).filter(([c]) => c !== 'b').map(([, d]): Face => ['v', d]);
// A forma vista de cima, para a ficha pequena (viewBox 0 0 16 16).
export const formaPlana = (nome: string): string[] => caminhos(nome, p => [3 + p[0] * 10, 3 + p[1] * 10]);

// Peça de cada ícone conhecido: tipo (cubo, folha, laje ou pilha de folhas) e a forma do topo.
export const PECAS: Record<string, [string, string]> = {
  pessoal: ['cubo', 'pessoa'], coletivo: ['cubo', 'camadas'], faculdade: ['pilha', 'linhas'], clientes: ['cubo', 'pasta'], pessoas: ['cubo', 'dupla'], familia: ['cubo', 'coracao'], nucleo: ['cubo', 'fluxo'], perfil: ['cubo', 'pessoa'], eu: ['folha', 'pessoa'], trabalhar: ['cubo', 'engrenagem'], pac: ['cubo', 'engrenagem'], ot: ['folha', 'linhas'], empreender: ['pilha', 'muitas'], calendario: ['cubo', 'calendario'],
  tese: ['folha', 'livro'], leituras: ['pilha', 'livro'], orientacao: ['cubo', 'fluxo'], empresa: ['cubo', 'mala'], time: ['cubo', 'dupla'],
  reunioes: ['cubo', 'balao'], prazos: ['cubo', 'alerta'], grupos: ['cubo', 'fluxo'], estagio: ['cubo', 'chave'], saude: ['cubo', 'coracao'],
  bedrock: ['laje', 'camadas'], 'novo-projeto': ['laje', 'camadas'], entrada: ['laje', 'prompts'], pizzaria: ['laje', 'fatia'], estudio: ['laje', 'raio'], financas: ['laje', 'grafico'],
  // Os desenhos que só se escolhem no painel de propriedades, um por tipo de peça.
  ...Object.fromEntries(['livro', 'casa', 'grafico', 'codigo', 'alvo', 'raio', 'bandeira', 'prompts', 'linhas'].map(f => ['cubo-' + f, ['cubo', f]])),
  ...Object.fromEntries(['pessoa', 'dupla', 'pasta', 'livro', 'casa', 'calendario', 'balao', 'codigo', 'alvo', 'mala', 'bandeira', 'coracao', 'chave', 'engrenagem', 'fluxo', 'linhas'].map(f => ['laje-' + f, ['laje', f]])),
  ...Object.fromEntries(['camadas', 'muitas', 'balao', 'alvo'].map(f => ['folha-' + f, ['folha', f]])),
  ...Object.fromEntries(['camadas', 'pasta', 'alvo'].map(f => ['pilha-' + f, ['pilha', f]]))
};
// Ícone desconhecido: frente vira cubo, projeto vira laje, com as camadas de rocha.
export const pecaDe = (chave: string | undefined, projeto: boolean): [string, string] => (chave && PECAS[chave]) || [projeto ? 'laje' : 'cubo', 'camadas'];
