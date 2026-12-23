import { expect, test } from 'vitest';
import type { Pendencia } from '@contrato/pendencias';
import { idade, primeiroNome, quandoLinha, quandoPrazo, quemRegistrou, prazoExtenso, restoDoTexto } from './pendencias';

const HOJE = '2026-12-10'; // quinta-feira
const p = (extra: Partial<Pendencia>): Pendencia => ({ id: 'a', projeto: 'bedrock', titulo: 't', texto: 't', data: '2026-12-01', quemDisse: 'Mari', estado: 'firme', grupo: 'sem-prazo', prazo: '', atrasada: false, com: [], espera: false, ...extra });

test('há quanto tempo foi registrada', () => {
  expect([HOJE, '2026-12-09', '2026-12-05', '2026-11-26', '2026-10-01', '2026-07-02', '2024-12-01'].map(d => idade(d, HOJE)))
    .toEqual(['hoje', 'ontem', 'há 5 dias', 'há 2 semanas', 'há 2 meses', 'há 5 meses', 'há 2 anos']);
});

test('o prazo na lista: atrasada, hoje, amanhã e dia da semana', () => {
  expect([quandoPrazo('2026-12-05', HOJE), quandoPrazo('2026-12-09', HOJE), quandoPrazo(HOJE, HOJE), quandoPrazo('2026-12-11', HOJE), quandoPrazo('2026-12-14', HOJE)])
    .toEqual(['há 5 dias', 'ontem', 'hoje', 'amanhã', 'seg, 14']);
});

test('o prazo por extenso no painel', () => {
  expect(prazoExtenso('2026-12-05', HOJE)).toBe('Atrasada há 5 dias · 05/12');
  expect(prazoExtenso('2026-12-09', HOJE)).toBe('Atrasada desde ontem · 09/12');
  expect(prazoExtenso(HOJE, HOJE)).toBe('Hoje · 10/12');
  expect(prazoExtenso('2026-12-11', HOJE)).toBe('Amanhã · sexta-feira, 11/12');
  expect(prazoExtenso('2026-12-15', HOJE)).toBe('Terça-feira, 15/12 · em 5 dias');
});

test('a coluna da direita por grupo', () => {
  expect(quandoLinha(p({ grupo: 'semana', prazo: '2026-12-11' }), HOJE)).toBe('amanhã');
  expect(quandoLinha(p({ grupo: 'semana' }), HOJE)).toBe('esta semana');
  expect(quandoLinha(p({ grupo: 'aguardando', data: '2026-11-24', com: [{ id: 'j', titulo: 'Júlia Souza' }] }), HOJE)).toBe('Júlia · há 2 semanas');
  expect(quandoLinha(p({ grupo: 'aguardando', data: '2026-11-24', com: [{ id: 'j', titulo: 'Júlia Souza' }, { id: 'c', titulo: 'Caio' }] }), HOJE)).toBe('Júlia +1 · há 2 semanas');
  expect(quandoLinha(p({ grupo: 'aguardando', data: '2026-12-08', espera: true }), HOJE)).toBe('há 2 dias');
  expect(quandoLinha(p({ data: '2026-12-09' }), HOJE)).toBe('ontem');
});

test('o primeiro nome pula o tratamento e o parêntese', () => {
  expect([primeiroNome('Júlia Souza'), primeiroNome('Prof. Ana Lima'), primeiroNome('Caio (cliente)')]).toEqual(['Júlia', 'Ana', 'Caio']);
});

test('quem registrou: você, o agente ou o que está no estado', () => {
  const meus = ['Marina', 'Mari'];
  expect([quemRegistrou('Mari (agente)', meus), quemRegistrou('dono (agente)', meus), quemRegistrou('Rafa (agente)', meus)]).toEqual(['você', 'você', 'Rafa']);
  expect([quemRegistrou('Mari', meus), quemRegistrou('Mári', ['Mari']), quemRegistrou('agente', meus), quemRegistrou('pesquisa de 2026-08-14', meus)]).toEqual(['você', 'você', 'o agente', 'pesquisa de 2026-08-14']);
});

test('o resto do texto abaixo do título', () => {
  expect(restoDoTexto('Medir o tempo do estado.', 'Medir o tempo do estado.')).toBe('');
  expect(restoDoTexto('Medir o tempo do estado.', 'Medir o tempo do estado')).toBe('');
  expect(restoDoTexto('Medir o tempo do estado com 100 projetos. Se passar de 200 ms, trocar o leitor.', 'Medir o tempo do estado com 100 projetos.')).toBe('Se passar de 200 ms, trocar o leitor.');
  expect(restoDoTexto('2026-12-09: Medir o tempo do estado com 100 projetos e ver se o leitor aguenta o volume inteiro.', 'Medir o tempo do estado com 100 projetos e ver se o leitor...')).toBe('2026-12-09: Medir o tempo do estado com 100 projetos e ver se o leitor aguenta o volume inteiro.');
});
