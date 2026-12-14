import { describe, expect, it } from 'vitest';
import { melhorPosicao, type Ret } from './posicao';

const janela = { w: 1000, h: 700 }, dica = { w: 200, h: 100 };
const r = (x: number, y: number, w = 100, h = 40): Ret => ({ x, y, w, h });

describe('melhorPosicao', () => {
  it('prefere a direita da peça quando nada atrapalha', () => {
    expect(melhorPosicao(r(100, 300), dica, [], janela)).toEqual({ x: 210, y: 270 });
  });
  it('passa para a esquerda quando a direita cobriria uma peça acesa', () => {
    const p = melhorPosicao(r(400, 300), dica, [r(520, 290, 150, 60)], janela);
    expect(p.x).toBe(190); // 400 - 10 - 200
  });
  it('desce ou sobe quando os dois lados estão ocupados', () => {
    const p = melhorPosicao(r(400, 300), dica, [r(520, 290, 150, 60), r(150, 290, 200, 60)], janela);
    expect(p.y === 350 || p.y === 190).toBe(true);
  });
  it('mantém a dica dentro da janela', () => {
    const p = melhorPosicao(r(900, 650), dica, [], janela);
    expect(p.x).toBeGreaterThanOrEqual(10); expect(p.x + dica.w).toBeLessThanOrEqual(990);
    expect(p.y).toBeGreaterThanOrEqual(10); expect(p.y + dica.h).toBeLessThanOrEqual(690);
  });
});
