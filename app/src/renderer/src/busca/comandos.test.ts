import { expect, test } from 'vitest';
import { comandosPara, type Comando } from './comandos';

const c = (id: string, titulo: string, outras = ''): Comando => ({ id, titulo, outras, icone: '', rodar: () => undefined });
const TODOS = [c('nota', 'Nova nota', 'criar escrever'), c('tema', 'Usar o tema claro', 'aparência light'), c('grafo', 'Ir para o grafo', 'abrir ligações')];
const ids = (q: string): string[] => comandosPara(q, TODOS).map(x => x.id);

test('acha pelo título, pelas outras formas de pedir e sem acento', () => {
  expect(ids('nova')).toEqual(['nota']);
  expect(ids('criar no')).toEqual(['nota']);
  expect(ids('aparencia')).toEqual(['tema']);
  expect(ids('ligacoes')).toEqual(['grafo']);
});
test('toda palavra digitada precisa bater, e só no começo de uma palavra', () => {
  expect(ids('nova pizza')).toEqual([]);
  expect(ids('ota')).toEqual([]);
});
test('sem texto mostra os primeiros', () => expect(ids('')).toEqual(['nota', 'tema', 'grafo']));
