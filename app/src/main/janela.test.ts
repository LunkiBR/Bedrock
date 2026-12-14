import { expect, test } from 'vitest';
import { lugarInicial, MINIMO } from './janela';

const notebook = { x: 0, y: 0, width: 1366, height: 720 };
const externo = { x: 1366, y: -200, width: 2560, height: 1400 };

test('primeira vez: cabe na tela principal, centrada', () => {
  expect(lugarInicial(null, [notebook])).toEqual({ x: 69, y: 36, width: 1229, height: 648, maximizada: false, cheia: false });
  expect(lugarInicial(null, [{ x: 0, y: 0, width: 2560, height: 1400 }])).toMatchObject({ width: 1320, height: 900 });
});

test('volta ao lugar salvo no monitor externo, maximizada', () => {
  const salvo = { x: 1500, y: 0, width: 1600, height: 1000, maximizada: true, cheia: false };
  expect(lugarInicial(salvo, [notebook, externo])).toEqual({ ...salvo });
});

test('se o monitor externo saiu, abre na principal', () => {
  const salvo = { x: 1500, y: 0, width: 1600, height: 1000, maximizada: false, cheia: false };
  expect(lugarInicial(salvo, [notebook])).toMatchObject({ x: 69, y: 36, maximizada: false });
});

test('maior que o monitor encolhe; nunca abaixo do mínimo', () => {
  expect(lugarInicial({ x: 10, y: 10, width: 3000, height: 2000, maximizada: false, cheia: false }, [notebook])).toMatchObject({ width: 1366, height: 720 });
  expect(lugarInicial({ x: 10, y: 10, width: 100, height: 100, maximizada: false, cheia: false }, [notebook])).toMatchObject(MINIMO);
});
