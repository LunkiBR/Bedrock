import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { Base } from '@contrato/base';
import { hojeLocal, pendenciasDaBase } from './pendencias';

const AGORA = '2026-12-01T12:00:00.000Z';
const ent = (id: string, tipo: string, titulo: string, extra: Record<string, unknown> = {}): Record<string, unknown> =>
  ({ id, tipo, titulo, criadaEm: AGORA, mudouEm: AGORA, ...extra });
const base = Base.parse({
  versao: 1, raizFrentes: [], raizProjetos: ['bedrock', 'prime'], fontes: {},
  entidades: Object.fromEntries([
    ent('bedrock', 'projeto', 'Bedrock'),
    ent('prime', 'projeto', 'Forno Pizzaria'),
    ent('marina', 'pessoa', 'Marina Duarte', { apelidos: ['Mari'], papeis: { pessoal: 'Dono e único usuário' } }),
    ent('julia', 'pessoa', 'Júlia Souza', { apelidos: ['Ju'] }),
    ent('nota-bedrock', 'nota', 'Migração')
  ].map(e => [e.id, e]))
});
const af = (id: string, texto: string, extra: Record<string, unknown> = {}): Record<string, unknown> =>
  ({ id, tipo: 'intencao', texto, quemDisse: 'Mari', firmeza: 'dito', origem: 'lido', data: '2026-12-01', validaAte: null, ...extra });
const estado = (projeto: string, emAberto: Record<string, unknown>[]): Record<string, unknown> =>
  ({ versao: 1, projeto, titulo: projeto, atualizado: '2026-12-08', resumo: 'x', emAberto });

async function pasta(): Promise<string> {
  const interna = await mkdtemp(join(tmpdir(), 'bedrock-pend-'));
  await mkdir(join(interna, 'estado'), { recursive: true });
  await writeFile(join(interna, 'estado', 'bedrock.json'), JSON.stringify(estado('bedrock', [
    af('livre', 'Medir o tempo do estado com 100 projetos', { data: '2026-12-08' }),
    af('atrasada', 'Testar o tema claro até 05/12'),
    af('sexta', 'Decidir o que entra até sexta', { fonte: { caminho: 'Produtos/Bedrock/Migracao.md' }, data: '2026-12-09' }),
    af('dono', 'A Mari ainda não decidiu o nome do pacote'),
    af('fechada', 'Escolher o provedor até 11/12', { validaAte: '2026-12-09' }),
    af('deduzida', 'Talvez trocar o ícone', { origem: 'inferido', confianca: 'media' })
  ])));
  await writeFile(join(interna, 'estado', 'prime.json'), JSON.stringify(estado('prime', [
    af('espera', 'Aguardando a Júlia revisar o cardápio.', { data: '2026-11-24' })
  ])));
  await writeFile(join(interna, 'estado', 'sumiu.json'), JSON.stringify(estado('sumiu', [af('x', 'Projeto que saiu da base até 11/12')])));
  await writeFile(join(interna, 'estado', 'quebrado.json'), '{"versao": 2');
  return interna;
}

test('agrupa pela regra do MCP: esta semana pelo prazo, aguardando alguém e sem prazo', async () => {
  const r = await pendenciasDaBase(await pasta(), base, rel => (rel === 'Produtos/Bedrock/Migracao.md' ? 'nota-bedrock' : undefined), '2026-12-10');
  expect(r.itens.map(i => i.grupo + ':' + i.id)).toEqual(['semana:atrasada', 'semana:sexta', 'aguardando:espera', 'sem-prazo:livre', 'sem-prazo:dono', 'sem-prazo:deduzida']);
});

test('a atrasada diz o prazo, a espera diz com quem, o dono da base não conta como outra pessoa', async () => {
  const r = await pendenciasDaBase(await pasta(), base, () => undefined, '2026-12-10');
  const por = (id: string) => r.itens.find(i => i.id === id)!;
  expect(por('atrasada')).toMatchObject({ prazo: '2026-12-05', atrasada: true, grupo: 'semana' });
  expect(por('sexta')).toMatchObject({ prazo: '2026-12-11', atrasada: false });
  expect(por('espera')).toMatchObject({ grupo: 'aguardando', projeto: 'prime', espera: true, com: [{ id: 'julia', titulo: 'Júlia Souza' }] });
  expect(por('dono')).toMatchObject({ grupo: 'sem-prazo', com: [] });
});

test('deixa de fora a fechada, o projeto que saiu da base e o estado quebrado', async () => {
  const r = await pendenciasDaBase(await pasta(), base, () => undefined, '2026-12-10');
  expect(r.itens.map(i => i.id)).not.toContain('fechada');
  expect(r.itens.map(i => i.id)).not.toContain('x');
  expect(r.itens).toHaveLength(6);
});

test('a nota de origem vira o id da entidade; a dedução do agente sem certeza fica incerta', async () => {
  const r = await pendenciasDaBase(await pasta(), base, rel => (rel === 'Produtos/Bedrock/Migracao.md' ? 'nota-bedrock' : undefined), '2026-12-10');
  expect(r.itens.find(i => i.id === 'sexta')?.nota).toBe('nota-bedrock');
  expect(r.itens.find(i => i.id === 'livre')?.nota).toBeUndefined();
  expect(r.itens.find(i => i.id === 'deduzida')?.estado).toBe('incerto');
  expect(r.itens.find(i => i.id === 'espera')?.titulo).toBe('Aguardando a Júlia revisar o cardápio');
  expect(r.itens.find(i => i.id === 'livre')?.estado).toBe('firme');
});

test('sem pasta de estados a lista vem vazia', async () => {
  expect((await pendenciasDaBase(join(tmpdir(), 'bedrock-nao-existe'), base, () => undefined, '2026-12-10')).itens).toEqual([]);
});

test('hoje é o dia do relógio local, não o de UTC', () => {
  expect(hojeLocal(new Date(2026, 11, 10, 23, 30))).toBe('2026-12-10');
  expect(hojeLocal(new Date(2026, 11, 11, 0, 10))).toBe('2026-12-11');
});
