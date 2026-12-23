import { expect, test } from 'vitest';
import { fitasDe } from './oraculo-fitas';

const l = (a: number, b: number, trac = 0): { a: number; b: number; trac: number; cruza: boolean } => ({ a, b, trac, cruza: a !== b });
const dono = [0, 1, 2, 3], arco = [1.5, 1.5, 1.5, 1.5];

test('soma as ligações de um par de frentes numa fita só, nos dois sentidos', () => {
  const f = fitasDe([l(0, 2), l(2, 0), l(0, 1)], dono, arco);
  expect(f.map(x => [x.a, x.b, x.peso])).toEqual([[0, 2, 2], [0, 1, 1]]);
  expect(f[0]!.a1 - f[0]!.a0).toBeCloseTo(2 * (f[1]!.a1 - f[1]!.a0));
});

test('citação sem link e ligação dentro da própria frente não viram fita', () => {
  expect(fitasDe([l(1, 1), l(0, 1, 1)], dono, arco)).toEqual([]);
});

test('as fitas de uma frente ficam lado a lado, dentro do arco dela, sem se cruzar', () => {
  const muitas = [1, 2, 3].flatMap(g => Array.from({ length: 80 }, () => l(0, g)));
  const f = fitasDe(muitas, dono, arco), em = (g: number): [number, number] => { const x = f.find(y => y.b === g)!; return [x.a0, x.a1]; };
  const [antes, meio, depois] = [em(3), em(2), em(1)];
  expect(antes[0]).toBeGreaterThanOrEqual(0); expect(depois[1]).toBeLessThanOrEqual(1);
  expect(antes[1]).toBeCloseTo(meio[0]); expect(meio[1]).toBeCloseTo(depois[0]);
});
