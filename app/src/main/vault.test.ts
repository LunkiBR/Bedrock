import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import type { Base, Entidade } from '@contrato/base';
import { baseVazia } from './armazem';
import { exportar, importarVault } from './vault';

let dir = '', origem = '', destino = '';
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'bedrock-vault-'));
  origem = join(dir, 'vault'); destino = join(dir, 'saida');
  await mkdir(destino, { recursive: true });
});
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

const agora = new Date().toISOString();
const ent = (id: string, tipo: Entidade['tipo'], titulo: string, extra: Partial<Entidade> = {}): Entidade =>
  ({ id, tipo, titulo, filhos: [], itens: [], criadaEm: agora, mudouEm: agora, ...extra });

async function escrever(arquivos: Record<string, string>): Promise<void> {
  for (const [cam, texto] of Object.entries(arquivos)) { await mkdir(dirname(join(origem, cam)), { recursive: true }); await writeFile(join(origem, cam), texto, 'utf8'); }
}

// Caminho -> conteúdo de tudo que existe sob a pasta, para provar que nada mudou.
async function foto(raiz: string, rel = ''): Promise<Record<string, string>> {
  const r: Record<string, string> = {};
  for (const e of await readdir(join(raiz, rel), { withFileTypes: true })) {
    const c = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) Object.assign(r, await foto(raiz, c));
    else r[c] = (await readFile(join(raiz, c))).toString('latin1') + '|' + (await stat(join(raiz, c))).mtimeMs;
  }
  return r;
}

const VAULT = {
  'Projetos/alfa/sub/funda.md': '# Funda\n\nTexto da funda.\n',
  'Projetos/alfa/nota.md': '# Nota\n\nPrimeira frase.\n',
  'Projetos/alfa/imagem.png': 'não é imagem de verdade',
  'Projetos/beta/nota.md': '# Nota\n\nOutra nota com o mesmo nome.\n'
};

test('importar traz notas e subpastas, nome repetido em pastas diferentes e ignora o que não é .md', async () => {
  await escrever(VAULT);
  const r = await importarVault(origem, baseVazia());
  const notas = Object.values(r.base.entidades).filter(e => e.tipo === 'nota');
  const corpos = notas.map(n => n.conteudo?.replace(/^---\n[\s\S]*?\n---\n/, ''));
  expect(corpos.sort()).toEqual(['# Funda\n\nTexto da funda.\n', '# Nota\n\nOutra nota com o mesmo nome.\n', '# Nota\n\nPrimeira frase.\n']);
  expect(new Set(notas.map(n => n.id)).size).toBe(3);
  expect(notas.some(n => n.titulo === 'imagem' || n.arquivo?.endsWith('.png'))).toBe(false);
  expect(r.notas).toBe(3);
});

test('importar nunca escreve na origem e, rodando de novo, não duplica', async () => {
  await escrever(VAULT);
  const antes = await foto(origem);
  const um = await importarVault(origem, baseVazia());
  const dois = await importarVault(origem, um.base);
  expect(await foto(origem)).toEqual(antes);
  expect(Object.keys(dois.base.entidades).sort()).toEqual(Object.keys(um.base.entidades).sort());
  expect(dois.base.raizProjetos).toEqual(um.base.raizProjetos);
});

function baseComNotas(): Base {
  const b = baseVazia();
  return {
    ...b, raizFrentes: ['obra'], entidades: {
      ...b.entidades,
      obra: ent('obra', 'frente', 'Obra', { filhos: ['obra/a', 'obra/b', 'obra/sub'] }),
      'obra/a': ent('obra/a', 'nota', 'Plano', { arquivo: 'plano.md', conteudo: '# A\n' }),
      'obra/b': ent('obra/b', 'nota', 'Plano', { arquivo: 'PLANO.md', conteudo: '# B\n' }),
      'obra/sub': ent('obra/sub', 'projeto', 'Fundo: a/b?', { filhos: ['obra/sub/c'] }),
      'obra/sub/c': ent('obra/sub/c', 'nota', 'Sem arquivo')
    }
  };
}

test('exportar grava cada nota na pasta da casa, com nome seguro, e nomes repetidos não se apagam', async () => {
  const { pasta, notas } = await exportar(baseComNotas(), destino);
  expect(notas).toBe(3);
  const f = await foto(pasta);
  const por = (c: string): string | undefined => f[c]?.split('|')[0];
  expect(por('Obra/plano.md')).toBe('# A\n');
  expect(por('Obra/PLANO 2.md')).toBe('# B\n');
  expect(por('Obra/Fundo- a-b-/Sem arquivo.md')).toBe('# Sem arquivo\n');
  // Nenhum resto da gravação atômica.
  expect(Object.keys(f).some(c => /\/\.[^/]*\.tmp|\.tmp$/i.test(c))).toBe(false);
});

test('exportar escreve só dentro do destino e deixa o que já existe lá', async () => {
  await writeFile(join(destino, 'meu.txt'), 'meu', 'utf8');
  const { pasta } = await exportar(baseComNotas(), destino);
  expect(dirname(pasta)).toBe(destino);
  expect(await readFile(join(destino, 'meu.txt'), 'utf8')).toBe('meu');
});

test('reexportar no mesmo dia usa outra pasta e não sobrescreve o que foi editado', async () => {
  const um = await exportar(baseComNotas(), destino);
  await writeFile(join(um.pasta, 'Obra', 'plano.md'), 'editado', 'utf8');
  const dois = await exportar(baseComNotas(), destino);
  expect(dois.pasta).not.toBe(um.pasta);
  expect(dirname(dois.pasta)).toBe(destino);
  expect(await readFile(join(um.pasta, 'Obra', 'plano.md'), 'utf8')).toBe('editado');
  expect(await readFile(join(dois.pasta, 'Obra', 'plano.md'), 'utf8')).toBe('# A\n');
});
