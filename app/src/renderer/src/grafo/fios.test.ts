import { expect, test } from 'vitest';
import { fio, type Ponta } from './fios';

const ponta = (x: number, y: number, w = 200): Ponta => ({ cartao: { x, y: 0, w, h: 300 }, linha: { x: x + 8, y, w: w - 16, h: 40 } });

test('entre colunas o fio sai da direita de um cartão e entra pela esquerda do outro, em qualquer ordem', () => {
  const a = ponta(0, 100), b = ponta(260, 40);
  expect(fio(a, b, 460).pontas).toEqual([[200, 120], [260, 60]]);
  expect(fio(b, a, 460)).toEqual(fio(a, b, 460));
});

test('na mesma coluna o fio dá a volta por fora, do lado que tem espaço', () => {
  const dir = fio(ponta(0, 20), ponta(0, 200), 460), esq = fio(ponta(260, 20), ponta(260, 200), 460);
  expect(dir.pontas).toEqual([[200, 40], [200, 220]]);
  expect(dir.d).toContain('218.0');
  expect(esq.pontas).toEqual([[260, 40], [260, 220]]);
  expect(esq.d).toContain('242.0');
});

test('um cartão da largura toda não manda o fio para fora da mesa', () => {
  const { d } = fio(ponta(0, 20, 460), ponta(260, 200), 460);
  expect(Math.min(...[...d.matchAll(/-?\d+\.\d/g)].map(m => Number(m[0])))).toBeGreaterThanOrEqual(-18);
});
