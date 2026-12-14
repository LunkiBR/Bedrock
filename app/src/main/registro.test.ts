import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import type { Entidade, Fonte } from '@contrato/base';
import { Armazem } from './armazem';
import { Avisos, historicoDe } from './registro';

let pasta = '';
beforeEach(async () => { pasta = await mkdtemp(join(tmpdir(), 'bedrock-registro-')); });
afterEach(async () => { await rm(pasta, { recursive: true, force: true }); });

const agora = new Date().toISOString();
const nota = (titulo: string): Entidade => ({ id: 'n1', tipo: 'nota', titulo, filhos: [], itens: [], criadaEm: agora, mudouEm: new Date().toISOString() });

test('o histórico de uma entidade conta criar, mudar, desfazer, ler fonte e apagar, do mais novo ao mais velho', async () => {
  const a = new Armazem(pasta);
  await a.abrir();
  const entrada = a.atual().entidades.entrada as Entidade;
  await a.mudar({ rotulo: 'Criou Plano', entidades: { n1: nota('Plano'), entrada: { ...entrada, filhos: ['n1'] } } });
  const { desfazer } = await a.mudar({ rotulo: 'Renomeou Plano', entidades: { n1: nota('Plano de obra') } });
  await a.desfazer(desfazer);
  const fonte: Fonte = { id: 'fonte-1', nome: 'contrato.pdf', mime: 'application/pdf', hash: 'h', bytes: 10, criadaEm: agora, entidade: 'n1', estado: 'lendo', paginas: 1, metodo: [], texto: '', segredosRemovidos: 0 };
  await a.guardarFonte(fonte);
  await a.guardarFonte({ ...fonte, estado: 'pronta' });
  await a.guardarFonte({ ...fonte, estado: 'pronta' });
  await a.mudar({ rotulo: 'Apagou Plano', entidades: { n1: null, entrada } });

  const passos = await historicoDe(a.historico, 'n1');
  expect(passos.map(p => [p.acao, p.rotulo])).toEqual([
    ['apagou', 'Apagou Plano'],
    ['fonte', 'Leu a fonte contrato.pdf'],
    ['mudou', 'Desfazer: Renomeou Plano'],
    ['mudou', 'Renomeou Plano'],
    ['criou', 'Criou Plano']
  ]);
  expect(passos[2]?.campos).toEqual(['titulo']);
  // A Entrada só mudou nos filhos.
  expect((await historicoDe(a.historico, 'entrada')).map(p => p.campos)).toEqual([['filhos'], ['filhos']]);
  expect(await historicoDe(join(pasta, 'nao-existe.jsonl'), 'n1')).toEqual([]);
});

test('os avisos ficam guardados, do mais novo ao mais velho, e se marcam como lidos', async () => {
  const arq = join(pasta, 'avisos.json');
  const av = new Avisos(arq);
  await av.abrir();
  await av.adicionar({ tipo: 'fonte', titulo: 'Leu contrato.pdf', entidade: 'n1' });
  await av.adicionar({ tipo: 'fonte', titulo: 'Não leu foto.png', erro: true });
  const [segundo, primeiro] = av.todos();
  expect(segundo?.titulo).toBe('Não leu foto.png');
  await av.marcarLidos([primeiro?.id ?? '']);
  const outra = new Avisos(arq);
  expect((await outra.abrir()).map(n => n.lida)).toEqual([false, true]);
  expect((await outra.marcarLidos(null)).every(n => n.lida)).toBe(true);
});
