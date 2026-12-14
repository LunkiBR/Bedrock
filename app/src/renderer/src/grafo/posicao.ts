// Onde a dica do grafo fica: ao lado da peça, no lugar que cobre menos do que está aceso.
export interface Ret { x: number; y: number; w: number; h: number }

const area = (a: Ret, b: Ret): number => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const preso = (v: number, min: number, max: number): number => Math.max(min, Math.min(v, max));

// Testa a direita da peça, a esquerda, embaixo e em cima (nessa ordem, que decide o empate) e fica com o de menor cobertura.
// `acesos` são as peças que continuam à vista, sem a própria peça; a dica sempre cabe na janela.
export function melhorPosicao(alvo: Ret, dica: { w: number; h: number }, acesos: Ret[], janela: { w: number; h: number }, folga = 10): { x: number; y: number } {
  const meioY = alvo.y + alvo.h / 2 - dica.h / 2, meioX = alvo.x + alvo.w / 2 - dica.w / 2;
  const candidatos = [[alvo.x + alvo.w + folga, meioY], [alvo.x - folga - dica.w, meioY], [meioX, alvo.y + alvo.h + folga], [meioX, alvo.y - folga - dica.h]] as const;
  let melhor = { x: 0, y: 0 }, menor = Infinity;
  for (const [cx, cy] of candidatos) {
    const r = { x: preso(cx, folga, janela.w - dica.w - folga), y: preso(cy, folga, janela.h - dica.h - folga), w: dica.w, h: dica.h };
    // Empurrada para dentro da janela, a dica pode acabar em cima da própria peça: isso pesa mais do que cobrir outras.
    const custo = acesos.reduce((t, a) => t + area(r, a), 0) + 4 * area(r, alvo);
    if (custo < menor) { menor = custo; melhor = { x: r.x, y: r.y }; }
  }
  return melhor;
}
