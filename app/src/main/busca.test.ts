import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { EstadoProjeto } from '@contrato/estado';
import { afirmacoes, afirmacoesDoEstado } from './busca';

const af = (id: string, texto: string, extra: Record<string, unknown> = {}): Record<string, unknown> =>
  ({ id, tipo: 'decisao', texto, quemDisse: 'Mari', firmeza: 'decidido', origem: 'lido', data: '2026-12-01', ...extra });
const estado = (projeto: string, extra: Record<string, unknown> = {}): Record<string, unknown> =>
  ({ versao: 1, projeto, titulo: projeto, atualizado: '2026-12-08', resumo: 'x', ...extra });

test('a substituída leva o texto da que a trocou; pendências e fatos entram com o tipo deles', () => {
  const e = EstadoProjeto.parse(estado('pac', {
    decisoes: [af('d1', 'Radix nos menus', { validaAte: '2026-12-05' }), af('d2', 'Ark UI nos menus', { substitui: 'd1', data: '2026-12-05' })],
    emAberto: [af('p1', 'Testar no Firefox', { tipo: 'intencao' })],
    agora: [af('f1', 'O autocad-mcp fica no PC da sala', { tipo: 'fato' })]
  }));
  expect(afirmacoesDoEstado(e)).toEqual([
    { id: 'd1', entidade: 'pac', tipo: 'decisao', texto: 'Radix nos menus', data: '2026-12-01', quemDisse: 'Mari', substituida: true, trocadaPor: 'Ark UI nos menus' },
    { id: 'd2', entidade: 'pac', tipo: 'decisao', texto: 'Ark UI nos menus', data: '2026-12-05', quemDisse: 'Mari', substituida: false },
    { id: 'p1', entidade: 'pac', tipo: 'em_aberto', texto: 'Testar no Firefox', data: '2026-12-01', quemDisse: 'Mari', substituida: false },
    { id: 'f1', entidade: 'pac', tipo: 'fato', texto: 'O autocad-mcp fica no PC da sala', data: '2026-12-01', quemDisse: 'Mari', substituida: false }
  ]);
});

test('lê os estados da pasta, inclusive os de subpasta, e deixa de fora o que não casa com o contrato', async () => {
  const interna = await mkdtemp(join(tmpdir(), 'bedrock-busca-'));
  await mkdir(join(interna, 'estado', 'coletivo'), { recursive: true });
  await writeFile(join(interna, 'estado', 'bedrock.json'), JSON.stringify(estado('bedrock', { decisoes: [af('b1', 'Electron')] })));
  await writeFile(join(interna, 'estado', 'coletivo', 'site.json'), JSON.stringify(estado('coletivo/site', { emAberto: [af('s1', 'Domínio')] })));
  await writeFile(join(interna, 'estado', 'quebrado.json'), '{"versao": 2');
  const r = await afirmacoes(interna);
  expect(r.map(a => a.entidade + ':' + a.id).sort()).toEqual(['bedrock:b1', 'coletivo/site:s1']);
  expect(await afirmacoes(join(interna, 'nao-existe'))).toEqual([]);
});
