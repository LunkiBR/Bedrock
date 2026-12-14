// Peças isométricas no molde da biblioteca de peças: mesma projeção, caixa de três faces e a forma no quadrado do topo.
import type { CSSProperties, ReactElement } from 'react';
import { HUE, type Cor } from '@contrato/base';

type Pt = [number, number];
interface Item { f: string; polys: Pt[][]; furo?: boolean }
type Forma = { p?: Pt[]; r?: [number, number, number, number]; c?: [number, number, number]; l?: [number, number, number, number, number]; furo?: boolean };

const C30 = 0.8660254;
const P = (x: number, y: number, z: number): Pt => [(x - y) * C30, (x + y) * 0.5 - z];
const caixa = (x: number, y: number, z: number, a: number, b: number, h: number): Item[] => [
  { f: 'l', polys: [[P(x, y + b, z), P(x + a, y + b, z), P(x + a, y + b, z + h), P(x, y + b, z + h)]] },
  { f: 'r', polys: [[P(x + a, y, z), P(x + a, y + b, z), P(x + a, y + b, z + h), P(x + a, y, z + h)]] },
  { f: 't', polys: [[P(x, y, z + h), P(x + a, y, z + h), P(x + a, y + b, z + h), P(x, y + b, z + h)]] }
];
const engr = (): Forma[] => {
  const s: Forma[] = [{ c: [0.5, 0.5, 0.27] }];
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4, ca = Math.cos(a), sa = Math.sin(a), w = 0.07;
    const p = (r: number, o: number): Pt => [0.5 + r * ca - o * sa, 0.5 + r * sa + o * ca];
    s.push({ p: [p(0.22, -w), p(0.38, -w), p(0.38, w), p(0.22, w)] });
  }
  s.push({ c: [0.5, 0.5, 0.1], furo: true });
  return s;
};
const FORMAS: Record<string, Forma[]> = {
  brilho: [{ p: [[0.5, 0.14], [0.585, 0.415], [0.86, 0.5], [0.585, 0.585], [0.5, 0.86], [0.415, 0.585], [0.14, 0.5], [0.415, 0.415]] }],
  linhas: [{ r: [0.2, 0.22, 0.6, 0.09] }, { r: [0.2, 0.42, 0.6, 0.09] }, { r: [0.2, 0.62, 0.4, 0.09] }],
  muitas: [0.12, 0.24, 0.36, 0.48, 0.6, 0.72, 0.84].map((v, i) => ({ r: [0.15, v, [0.7, 0.55, 0.65, 0.5, 0.7, 0.45, 0.6][i] ?? 0.6, 0.05] as [number, number, number, number] })),
  pasta: [{ p: [[0.16, 0.28], [0.42, 0.28], [0.5, 0.37], [0.84, 0.37], [0.84, 0.76], [0.16, 0.76]] }],
  fluxo: [{ l: [0.27, 0.5, 0.72, 0.27, 0.06] }, { l: [0.27, 0.5, 0.72, 0.73, 0.06] }, { c: [0.27, 0.5, 0.11] }, { c: [0.72, 0.27, 0.11] }, { c: [0.72, 0.73, 0.11] }],
  pessoa: [{ c: [0.5, 0.33, 0.14] }, { p: [[0.24, 0.82], [0.28, 0.62], [0.4, 0.53], [0.6, 0.53], [0.72, 0.62], [0.76, 0.82]] }],
  dupla: [{ c: [0.33, 0.36, 0.11] }, { p: [[0.12, 0.8], [0.15, 0.63], [0.24, 0.55], [0.42, 0.55], [0.51, 0.63], [0.54, 0.8]] }, { c: [0.67, 0.36, 0.11] }, { p: [[0.46, 0.8], [0.49, 0.63], [0.58, 0.55], [0.76, 0.55], [0.85, 0.63], [0.88, 0.8]] }],
  engrenagem: engr(),
  prompts: [{ p: [[0.2, 0.3], [0.48, 0.5], [0.2, 0.7], [0.2, 0.58], [0.34, 0.5], [0.2, 0.42]] }, { r: [0.52, 0.62, 0.3, 0.09] }],
  alerta: [{ p: [[0.5, 0.14], [0.88, 0.84], [0.12, 0.84]] }, { r: [0.465, 0.38, 0.07, 0.26], furo: true }, { c: [0.5, 0.73, 0.045], furo: true }],
  coracao: [{ p: [[0.5, 0.84], [0.2, 0.54], [0.15, 0.38], [0.22, 0.24], [0.37, 0.2], [0.5, 0.32], [0.63, 0.2], [0.78, 0.24], [0.85, 0.38], [0.8, 0.54]] }],
  fatia: [{ p: [[0.5, 0.16], [0.84, 0.8], [0.16, 0.8]] }, { c: [0.46, 0.6, 0.07], furo: true }, { c: [0.6, 0.68, 0.055], furo: true }],
  grafico: [{ r: [0.2, 0.56, 0.14, 0.26] }, { r: [0.43, 0.4, 0.14, 0.42] }, { r: [0.66, 0.24, 0.14, 0.58] }],
  chave: [{ c: [0.3, 0.5, 0.17] }, { c: [0.3, 0.5, 0.07], furo: true }, { r: [0.42, 0.45, 0.44, 0.1] }, { r: [0.72, 0.55, 0.07, 0.13] }, { r: [0.82, 0.55, 0.07, 0.17] }]
};
export const NOMES_FORMAS = Object.keys(FORMAS);

function formaNoTopo(forma: string, x0: number, y0: number, z: number, lado: number): Item[] {
  const m = (u: number, v: number): Pt => P(x0 + u * lado, y0 + v * lado, z);
  const out: Item[] = [];
  for (const s of FORMAS[forma] ?? []) {
    let pl: Pt[] = [];
    if (s.p) pl = s.p.map(([u, v]) => m(u, v));
    if (s.r) { const [u, v, w, h] = s.r; pl = [m(u, v), m(u + w, v), m(u + w, v + h), m(u, v + h)]; }
    if (s.c) { const [cu, cv, r] = s.c; pl = Array.from({ length: 36 }, (_, i) => m(cu + r * Math.cos((i / 36) * 2 * Math.PI), cv + r * Math.sin((i / 36) * 2 * Math.PI))); }
    if (s.l) {
      const [u1, v1, u2, v2, w] = s.l, dx = u2 - u1, dy = v2 - v1, L = Math.hypot(dx, dy), nx = (-dy / L) * w / 2, ny = (dx / L) * w / 2;
      pl = [m(u1 + nx, v1 + ny), m(u2 + nx, v2 + ny), m(u2 - nx, v2 - ny), m(u1 - nx, v1 - ny)];
    }
    const ultimo = out[out.length - 1];
    if (s.furo && ultimo) { ultimo.polys.push(pl); ultimo.furo = true; } else out.push({ f: 'ic', polys: [pl] });
  }
  return out;
}

// Peça de cada ícone conhecido: tipo (cubo, folha, laje ou pilha de folhas) e a forma do topo.
export const PECAS: Record<string, [string, string]> = {
  pessoal: ['cubo', 'pessoa'], coletivo: ['cubo', 'brilho'], faculdade: ['pilha', 'linhas'], clientes: ['cubo', 'pasta'], pessoas: ['cubo', 'dupla'], familia: ['cubo', 'coracao'], nucleo: ['cubo', 'fluxo'], perfil: ['cubo', 'pessoa'], eu: ['folha', 'pessoa'], trabalhar: ['cubo', 'engrenagem'], pac: ['cubo', 'engrenagem'], ot: ['folha', 'linhas'], empreender: ['pilha', 'muitas'], calendario: ['cubo', 'prompts'],
  tese: ['folha', 'linhas'], leituras: ['pilha', 'muitas'], orientacao: ['cubo', 'fluxo'], empresa: ['cubo', 'engrenagem'], time: ['cubo', 'dupla'],
  reunioes: ['cubo', 'prompts'], prazos: ['cubo', 'alerta'], grupos: ['cubo', 'fluxo'], estagio: ['cubo', 'chave'], saude: ['cubo', 'coracao'],
  bedrock: ['laje', 'muitas'], 'novo-projeto': ['laje', 'brilho'], entrada: ['laje', 'prompts'], pizzaria: ['laje', 'fatia'], estudio: ['laje', 'brilho'], financas: ['laje', 'grafico']
};

const fx = (v: number): string => v.toFixed(1);
const caminho = (it: Item): string => it.polys.map(pl => pl.map(([x, y], i) => (i ? 'L' : 'M') + fx(x) + ' ' + fx(y)).join('') + 'Z').join('');

function itensDa(chave: string | undefined, projeto: boolean): Item[] {
  if (chave === 'nova') return caixa(0, 0, 0, 100, 100, 100).map(f => ({ ...f, f: 'v' }));
  // Ícone desconhecido: frente vira cubo com brilho, projeto vira laje.
  const [tipo, forma] = (chave && PECAS[chave]) || (projeto ? ['laje', 'brilho'] : ['cubo', 'brilho']);
  if (tipo === 'folha') return [...caixa(5, -5, 0, 90, 110, 10), ...formaNoTopo(forma, 10, 5, 10, 80)];
  if (tipo === 'laje') return [...caixa(0, 0, 35, 104, 104, 34), ...formaNoTopo(forma, 8, 8, 69, 88)];
  if (tipo === 'pilha') return [0, 18, 36].flatMap(z => caixa(5, -5, z, 90, 110, 10)).concat(formaNoTopo(forma, 10, 5, 46, 80));
  return [...caixa(0, 0, 0, 100, 100, 100), ...formaNoTopo(forma, 0, 0, 100, 100)];
}

export function Peca({ chave, cor, projeto = false, className }: { chave?: string | undefined; cor?: Cor | undefined; projeto?: boolean; className?: string }): ReactElement {
  const itens = itensDa(chave, projeto);
  const estilo = { '--h': cor ? HUE[cor] : 282 } as CSSProperties;
  return (
    <svg className={'iso' + (chave === 'nova' ? ' vazia' : '') + (className ? ' ' + className : '')} viewBox="-92 -106 184 212" aria-hidden="true" style={estilo}>
      {itens.map((it, i) => <path key={i} className={it.f} d={caminho(it)} {...(it.furo ? { fillRule: 'evenodd' as const } : {})} />)}
    </svg>
  );
}
