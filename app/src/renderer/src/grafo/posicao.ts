// Onde a dica do grafo fica: ao lado da peça, no lugar que cobre menos do que está aceso.
export interface Ret { x: number; y: number; w: number; h: number }

const area = (a: Ret, b: Ret): number => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const preso = (v: number, min: number, max: number): number => Math.max(min, Math.min(v, max));

// Testa a direita da peça, a esquerda, embaixo e em cima (nessa ordem, que decide o empate) e fica com o de menor cobertura.
// `acesos` são as peças que continuam à vista, sem a própria peça; a dica sempre cabe na janela.
// `cartao` é o cartão que guarda a peça: quando os quatro lados cobririam algo aceso, a dica pode descer ou subir para fora dele, pagando pela distância.
export function melhorPosicao(alvo: Ret, dica: { w: number; h: number }, acesos: Ret[], janela: { x?: number; y?: number; w: number; h: number }, folga = 10, cartao?: Ret): { x: number; y: number } {
  const { x: jx = 0, y: jy = 0 } = janela;
  const meioY = alvo.y + alvo.h / 2 - dica.h / 2, meioX = alvo.x + alvo.w / 2 - dica.w / 2;
  const candidatos: [number, number, number][] = [[alvo.x + alvo.w + folga, meioY, 0], [alvo.x - folga - dica.w, meioY, 0], [meioX, alvo.y + alvo.h + folga, 0], [meioX, alvo.y - folga - dica.h, 0]];
  if (cartao) candidatos.push([cartao.x, cartao.y + cartao.h + folga, cartao.y + cartao.h - alvo.y - alvo.h], [cartao.x, cartao.y - folga - dica.h, alvo.y - cartao.y]);
  let melhor = { x: 0, y: 0 }, menor = Infinity;
  for (const [cx, cy, longe] of candidatos) {
    const r = { x: preso(cx, jx + folga, jx + janela.w - dica.w - folga), y: preso(cy, jy + folga, jy + janela.h - dica.h - folga), w: dica.w, h: dica.h };
    // Empurrada para dentro da janela, a dica pode acabar em cima da própria peça: isso pesa mais do que cobrir outras.
    const custo = acesos.reduce((t, a) => t + area(r, a), 0) + 4 * area(r, alvo) + 12 * longe;
    if (custo < menor) { menor = custo; melhor = { x: r.x, y: r.y }; }
  }
  return melhor;
}
