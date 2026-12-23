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
  it('respeita uma área que não começa no canto da janela', () => {
    const p = melhorPosicao(r(260, 300), dica, [r(370, 250, 300, 160), r(200, 350, 300, 200)], { x: 250, y: 60, w: 700, h: 600 });
    expect(p.x).toBeGreaterThanOrEqual(260); expect(p.y).toBeGreaterThanOrEqual(70);
  });
  it('sai do cartão quando qualquer lado da peça cobriria o que se liga a ela: por cima se está livre, por baixo se ali está o título', () => {
    const cartao = r(100, 100, 200, 160), vizinhos = [r(110, 200, 180, 50), r(320, 100, 200, 160)];
    expect(melhorPosicao(r(110, 140, 180, 50), dica, vizinhos, janela, 10, cartao)).toEqual({ x: 100, y: 30 });
    expect(melhorPosicao(r(110, 140, 180, 50), dica, [...vizinhos, r(100, 20, 400, 60)], janela, 10, cartao)).toEqual({ x: 100, y: 270 });
  });
  it('mantém a dica dentro da janela', () => {
    const p = melhorPosicao(r(900, 650), dica, [], janela);
    expect(p.x).toBeGreaterThanOrEqual(10); expect(p.x + dica.w).toBeLessThanOrEqual(990);
    expect(p.y).toBeGreaterThanOrEqual(10); expect(p.y + dica.h).toBeLessThanOrEqual(690);
  });
});
