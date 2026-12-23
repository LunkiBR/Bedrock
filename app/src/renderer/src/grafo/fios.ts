// O traçado de um fio entre dois projetos: sai da borda do cartão, na altura da linha do projeto, e entra na borda do outro. Função pura.
import type { Ret } from './posicao';

export interface Ponta { linha: Ret; cartao: Ret }
// Quanto o fio se afasta do cartão quando os dois estão na mesma coluna: cabe no vão entre as colunas.
const ALCA = 18;

export function fio(a: Ponta, b: Ponta, largura: number): { d: string; pontas: [number, number][] } {
  const [e, d] = a.cartao.x <= b.cartao.x ? [a, b] : [b, a];
  const y1 = e.linha.y + e.linha.h / 2, y2 = d.linha.y + d.linha.h / 2;
  const x1 = e.cartao.x + e.cartao.w, x2 = d.cartao.x;
  const n = (v: number): string => v.toFixed(1);
  if (x2 > x1) {
    // Colunas diferentes: uma curva que sai e chega na horizontal.
    const k = Math.max(16, (x2 - x1) / 2);
    return { d: `M${n(x1)} ${n(y1)}C${n(x1 + k)} ${n(y1)} ${n(x2 - k)} ${n(y2)} ${n(x2)} ${n(y2)}`, pontas: [[x1, y1], [x2, y2]] };
  }
  // A mesma coluna, ou um cartão da largura toda: uma alça pelo lado que tiver espaço.
  const direita = Math.max(x1, d.cartao.x + d.cartao.w) + ALCA <= largura;
  const xa = direita ? x1 : e.cartao.x, xb = direita ? d.cartao.x + d.cartao.w : x2, fora = direita ? Math.max(xa, xb) + ALCA : Math.min(xa, xb) - ALCA;
  return { d: `M${n(xa)} ${n(y1)}C${n(fora)} ${n(y1)} ${n(fora)} ${n(y2)} ${n(xb)} ${n(y2)}`, pontas: [[xa, y1], [xb, y2]] };
}
