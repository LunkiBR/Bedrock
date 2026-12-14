import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Base, EntidadeGuardada, Registro } from '../contrato/base';
import { EstadoProjeto, PassoLinha } from '../contrato/estado';
import { importarVault } from '../main/vault';
import { lerDono } from './dono';
import { MANIFESTO, migrar } from './migrar';
import { comId, definirNomesDono, dividir, extrairLinha, inferirTipo, linksDoIndice } from './obsidian';

// O mini-vault é escrito pelo teste: o segredo falso não fica no repositório.
const SEGREDO = 'sk-ant-' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4';
const VAULT: Record<string, string> = {
  '.obsidian/app.json': '{}',
  '.trash/velha.md': '# lixo',
  'Sistema/projetos.md': [
    '# Registro', '',
    '| slug | aliases | pasta | repo | uma linha |',
    '|---|---|---|---|---|',
    '| alfa | Alfa; Projeto A | Projetos/alfa | D:\\alfa | Projeto de teste da migração |',
    '| fantasma | Fantasma | Projetos/fantasma | - | Não existe |'
  ].join('\n'),
  'Projetos/alfa/ESTADO-ATUAL.md': [
    '---', 'tipo: estado-atual', 'etapa: em_andamento', 'atualizado: 2026-12-02', '---', '',
    '# Alfa - Estado atual', '',
    '## Resumo', '', 'Alfa é o projeto de teste.', 'Serve para provar a migração.', '',
    '## Situação', '',
    '- 2026-11-30: protótipo pronto e publicado.',
    '- 2026-12-01: repo criado. Falta a Mari revisar o nome.',
    '',
    '## Decisões vigentes', '',
    '- **Stack:** TypeScript estrito. Decidido em 2026-11-29.',
    '  Refinado depois para zod 4.',
    '',
    '## Pendências', '', '- [ ] Escrever os testes.', '- [x] Montar o mini-vault.', '',
    '## 2026-12-02 - Rodada final', '',
    '- **Formato.** O estado vira JSON.',
    'Cada linha da captura vira um passo.',
    '- Próximo: rodar no vault real.',
    '',
    '## Ver também', '', '- [[Projetos/alfa/nota-com-link]]'
  ].join('\n'),
  'Projetos/alfa/INDEX.md': [
    '---', 'tipo: index', '---', '# Alfa - índice', '',
    '- [[Projetos/alfa/ESTADO-ATUAL]] - resumo e situação',
    '- [[Projetos/alfa/nota-com-link]] - a nota que cita outra',
    '| Nota | O que tem |', '|---|---|', '| [[Projetos/alfa/sub/funda\\|Funda]] | uma nota numa subpasta |',
    '- [[Projetos/alfa/sumida]] - link quebrado'
  ].join('\n'),
  'Projetos/alfa/capturas.md': [
    '---', 'tipo: nota', '---', '# Capturas', '', 'Linhas cruas, sem data.', '',
    '- 2026-12-01: A Mari quer a migração idempotente.',
    '- 2026-12-02 (tarde): Segredos saem pelo filtro.',
    '', '## 2026-12-03', '', '- Item sob título datado.'
  ].join('\n'),
  'Projetos/alfa/nota-com-link.md': ['---', 'tipo: nota', 'tags: [alfa]', 'atualizado: 2026-12-01', '---', '', '# Nota', '', 'Veja [[outra nota|a outra]] e [[Projetos/alfa/sub/funda]].'].join('\n'),
  'Projetos/alfa/segredo.md': '# Chaves\n\napi_key = ' + SEGREDO + '\n',
  'Projetos/alfa/sub/funda.md': '# Funda\n',
  'Projetos/alfa/imagem.png': 'não é imagem de verdade',
  'Arquivo/velha.md': '---\nstatus: deprecated\n---\n# Velha\n',
  '+Inbox/solta.md': '# Solta\n',
  'INDEX.md': '# Índice do vault\n',
  // Pasta na raiz com o mesmo nome de um projeto do registro: não pode tomar o id dele.
  'Alfa/qualquer.md': '# Qualquer\n'
};

let raiz: string, origem: string, destino: string;
const ler = (f: string): Promise<string> => readFile(join(destino, f), 'utf8');

async function hashDaPasta(dir: string): Promise<string> {
  const h = createHash('sha256');
  for (const e of (await readdir(dir, { recursive: true, withFileTypes: true })).filter(e => e.isFile()).sort((a, b) => join(a.parentPath, a.name).localeCompare(join(b.parentPath, b.name)))) {
    h.update(join(e.parentPath, e.name)).update(await readFile(join(e.parentPath, e.name)));
  }
  return h.digest('hex');
}

beforeAll(async () => {
  raiz = await mkdtemp(join(tmpdir(), 'bedrock-migracao-'));
  origem = join(raiz, 'vault');
  destino = join(raiz, 'Bedrock');
  for (const [cam, texto] of Object.entries(VAULT)) {
    await mkdir(dirname(join(origem, cam)), { recursive: true });
    await writeFile(join(origem, cam), texto, 'utf8');
  }
});
afterAll(() => rm(raiz, { recursive: true, force: true }));

describe('migração do Obsidian', () => {
  it('o ensaio só relata, sem gravar nada', async () => {
    const r = await migrar({ origem, destino, ensaio: true });
    expect(r.ensaio).toBe(true);
    expect(r.notas).toBe(7);
    expect(r.escrita.novos).toBeGreaterThan(6);
    await expect(readdir(destino)).rejects.toThrow();
  });

  it('migra notas, registro, estado, índice e linha do tempo sem tocar na origem', async () => {
    const antes = await hashDaPasta(origem);
    const r = await migrar({ origem, destino, dono: { nome: 'Mari', nomes: ['Mari'] } });
    expect(await hashDaPasta(origem)).toBe(antes);

    // Notas: id no frontmatter, resto preservado, wikilinks intactos, segredo fora, Arquivo marcado.
    const nota = await ler('Projetos/alfa/nota-com-link.md');
    expect(nota).toMatch(/^---\nid: projetos\/alfa\/nota-com-link\ntipo: nota\ntags: \[alfa\]\natualizado: 2026-12-01\n---\n/);
    expect(nota).toContain('Veja [[outra nota|a outra]] e [[Projetos/alfa/sub/funda]].');
    const segredo = await ler('Projetos/alfa/segredo.md');
    expect(segredo).not.toContain(SEGREDO);
    expect(segredo).toContain('[segredo removido]');
    expect(r.segredos.arquivos).toBe(1);
    expect(await ler('Arquivo/velha.md')).toMatch(/^---\nid: arquivo\/velha\nvigencia: arquivado\nstatus: deprecated\n---/);
    expect(await ler('Entrada/solta.md')).toContain('# Solta');
    expect(await ler('Entrada/INDEX.md')).toContain('# Índice do vault');
    // O que é convertido não vira nota; o que não é nota fica de fora com o motivo.
    await expect(ler('Projetos/alfa/ESTADO-ATUAL.md')).rejects.toThrow();
    await expect(ler('Projetos/alfa/imagem.png')).rejects.toThrow();
    expect(r.fora.map(f => f.caminho)).toEqual(expect.arrayContaining(['.obsidian', '.trash', 'Projetos/alfa/imagem.png']));
    expect(r.avisos.some(a => a.motivo.includes('fantasma'))).toBe(true);

    // Registro de entidades.
    const ent = JSON.parse(await ler('.bedrock/entidades.json')) as { raizProjetos: string[]; raizFrentes: string[]; entidades: Record<string, Record<string, unknown>> };
    // O armazém lê este arquivo: tem de passar no Registro, sem campo que ele descartaria.
    expect(() => Registro.parse(ent)).not.toThrow();
    for (const x of Object.values(ent.entidades)) expect(() => EntidadeGuardada.strict().parse(x)).not.toThrow();
    expect(ent.entidades['projetos/alfa/nota-com-link']).toMatchObject({ arquivo: 'nota-com-link.md', caminho: 'Projetos/alfa/nota-com-link.md' });
    expect(ent.entidades.entrada).toMatchObject({ icone: 'entrada', cor: 'azul', caminho: 'Entrada' });
    const alfa = ent.entidades.alfa as { criadaEm: string; mudouEm: string };
    expect(alfa.criadaEm <= alfa.mudouEm).toBe(true);
    expect(ent.raizProjetos).toEqual(['alfa']);
    expect(ent.entidades.alfa).toMatchObject({ tipo: 'projeto', titulo: 'Alfa', caminho: 'Projetos/alfa', apelidos: ['Alfa', 'Projeto A'], escopo: 'Projeto de teste da migração', repo: 'D:\\alfa' });
    expect(ent.entidades.alfa?.filhos).toEqual(['projetos/alfa/sub', 'projetos/alfa/nota-com-link', 'projetos/alfa/segredo']);
    expect(ent.entidades.arquivo).toMatchObject({ facetas: { vigencia: ['arquivado'] } });
    expect(ent.entidades['alfa-2']).toMatchObject({ tipo: 'frente', caminho: 'Alfa', filhos: ['alfa/qualquer'] });
    expect(ent.entidades.entrada?.filhos).toEqual(['entrada/solta', 'entrada/index']);

    // Estado: válido no contrato, com afirmações lidas e inferidas nos lugares certos.
    const e = EstadoProjeto.parse(JSON.parse(await ler('.bedrock/estado/alfa.json')));
    expect(e).toMatchObject({ projeto: 'alfa', titulo: 'Alfa', etapa: 'em_andamento', atualizado: '2026-12-02', resumo: 'Alfa é o projeto de teste.\nServe para provar a migração.' });
    const por = (lista: typeof e.agora, trecho: string): (typeof e.agora)[number] | undefined => lista.find(a => a.texto.includes(trecho));
    expect(por(e.agora, 'protótipo pronto')).toMatchObject({ tipo: 'fato', origem: 'inferido', confianca: 'media', firmeza: 'executado', data: '2026-11-30' });
    expect(por(e.agora, 'repo criado')?.texto).toBe('repo criado.');
    expect(por(e.emAberto, 'Falta a Mari revisar')).toMatchObject({ tipo: 'intencao', origem: 'inferido', data: '2026-12-01' });
    const stack = por(e.decisoes, 'TypeScript estrito');
    expect(stack).toMatchObject({ tipo: 'decisao', origem: 'lido', firmeza: 'decidido', data: '2026-11-29', fonte: { caminho: 'Projetos/alfa/ESTADO-ATUAL.md' } });
    expect(stack?.texto).toContain('Refinado depois para zod 4.');
    expect(stack?.confianca).toBeUndefined();
    expect(por(e.emAberto, 'Escrever os testes')).toMatchObject({ origem: 'lido', data: '2026-12-02' });
    expect(por(e.agora, 'Montar o mini-vault')).toMatchObject({ origem: 'lido', firmeza: 'executado' });
    expect(por(e.agora, 'O estado vira JSON')?.texto).toBe('**Formato.** O estado vira JSON. Cada linha da captura vira um passo.');
    expect(por(e.emAberto, 'rodar no vault real')).toMatchObject({ confianca: 'alta', data: '2026-12-02' });
    expect(e.livre).toContain('## Ver também');
    expect(e.indice.notas.map(n => [n.id, n.titulo])).toEqual([
      ['projetos/alfa/nota-com-link', 'nota-com-link: a nota que cita outra'],
      ['projetos/alfa/sub/funda', 'funda: uma nota numa subpasta'],
      ['projetos/alfa/segredo', 'segredo']
    ]);
    expect(e.indice.notas[0]?.atualizado).toBe('2026-12-01');
    expect(r.indice).toEqual({ doIndex: 2, foraDoIndex: 1, linksSemNota: 1 });

    // Linha do tempo: um passo por item datado; a linha sem data fica de fora e conta no relatório.
    const passos = (await ler('.bedrock/linha/alfa.jsonl')).trim().split('\n').map(l => PassoLinha.parse(JSON.parse(l)));
    expect(passos.map(p => [p.data, p.texto])).toEqual([
      ['2026-12-01', 'A Mari quer a migração idempotente.'],
      ['2026-12-02', 'Segredos saem pelo filtro.'],
      ['2026-12-03', 'Item sob título datado.']
    ]);
    expect(passos[0]).toMatchObject({ quemDisse: 'Mari', fonte: { caminho: 'Projetos/alfa/capturas.md' } });
    expect(r.linha).toEqual({ entidades: 1, passos: 3, semData: 1 });
  });

  it('rodar de novo não duplica, e o que mudou no destino não é sobrescrito', async () => {
    const r = await migrar({ origem, destino });
    expect(r.escrita).toEqual({ novos: 0, atualizados: 0, iguais: r.escrita.iguais, conflitos: 0 });
    expect((await ler('.bedrock/linha/alfa.jsonl')).trim().split('\n')).toHaveLength(3);

    // O app acrescenta um passo e o dono edita uma nota; a origem muda outra nota.
    await writeFile(join(destino, '.bedrock/linha/alfa.jsonl'), (await ler('.bedrock/linha/alfa.jsonl')) + JSON.stringify({ data: '2026-12-04', texto: 'Passo do app.', quemDisse: 'Mari' }) + '\n');
    await writeFile(join(destino, 'Projetos/alfa/segredo.md'), 'editada no Bedrock\n');
    await writeFile(join(origem, 'Projetos/alfa/sub/funda.md'), '# Funda\n\nNova linha no Obsidian.\n');
    const r2 = await migrar({ origem, destino });
    expect(r2.escrita.conflitos).toBe(1);
    expect(r2.conflitos).toEqual(['Projetos/alfa/segredo.md']);
    expect(await ler('Projetos/alfa/segredo.md')).toBe('editada no Bedrock\n');
    expect(await ler('Projetos/alfa/sub/funda.md')).toContain('Nova linha no Obsidian.');
    expect((await ler('.bedrock/linha/alfa.jsonl')).trim().split('\n')).toHaveLength(4);
    expect(JSON.parse(await ler(MANIFESTO))).toHaveProperty('arquivos');
  });

  it('com prefixo, o estado do vault fica num arquivo só e o manifesto guarda a frente', async () => {
    const outro = join(raiz, 'Bedrock-prefixo');
    await migrar({ origem, destino: outro, prefixo: 'Vault X' });
    const man = JSON.parse(await readFile(join(outro, '.bedrock', 'migracao', 'vault-x.json'), 'utf8')) as { prefixo?: string };
    expect(man.prefixo).toBe('Vault X');
    const estados = await readdir(join(outro, '.bedrock', 'estado'), { withFileTypes: true });
    expect(estados.length).toBeGreaterThan(0);
    expect(estados.every(e => e.isFile() && e.name.startsWith('vault-x-'))).toBe(true);
  });

  it('o que a fonte tem e o estado não (data, horário, pendência) vira candidato: o ensaio conta, o importar grava à parte', async () => {
    const vault = join(raiz, 'vault-viagem'), base = join(raiz, 'Bedrock-viagem');
    const notas: Record<string, string> = {
      'Projetos/viagem/ESTADO-ATUAL.md': '---\natualizado: 2026-12-02\n---\n# Viagem\n\n## Situação\n\n- Viagem a Amsterdã marcada para janeiro.\n- Falta comprar o seguro.\n',
      'Projetos/viagem/Voo.md': '# Voo\n\n## Chegada\n\nChegada em Amsterdã em 14/01 às 09h40. Aguardando resposta do upgrade.\n'
    };
    for (const [cam, texto] of Object.entries(notas)) { await mkdir(dirname(join(vault, cam)), { recursive: true }); await writeFile(join(vault, cam), texto, 'utf8'); }
    const ensaio = await migrar({ origem: vault, destino: base, ensaio: true, prefixo: 'Viagens' });
    expect(ensaio.lacunas).toBe(2);
    await expect(readdir(base)).rejects.toThrow();
    const r = await migrar({ origem: vault, destino: base, prefixo: 'Viagens' });
    expect(r.lacunas).toBe(2);
    const f = JSON.parse(await readFile(join(base, '.bedrock', 'lacunas', 'viagens.json'), 'utf8')) as { prefixo: string; candidatos: { projeto: string; tipo: string; sinais: string[]; caminho: string; secao: string }[] };
    expect(f.prefixo).toBe('Viagens');
    expect(f.candidatos.map(c => [c.projeto, c.tipo, c.caminho, c.secao])).toEqual([
      ['viagens/projetos/viagem', 'data', 'Viagens/Projetos/viagem/Voo.md', 'Chegada'],
      ['viagens/projetos/viagem', 'pendencia', 'Viagens/Projetos/viagem/Voo.md', 'Chegada']
    ]);
    expect(f.candidatos[0]?.sinais).toEqual(['14/01', '09:40']);
  });

  it('recusa gravar dentro da origem', async () => {
    await expect(migrar({ origem, destino: join(origem, 'Bedrock') })).rejects.toThrow(/só leitura/);
  });

  it('a importação do app parte do mesmo plano e não duplica ao importar de novo', async () => {
    const vazia = Base.parse({ versao: 1, raizFrentes: [], raizProjetos: [], entidades: {
      entrada: { id: 'entrada', tipo: 'frente', titulo: 'Entrada', filhos: [], criadaEm: '2026-12-04T00:00:00.000Z', mudouEm: '2026-12-04T00:00:00.000Z' }
    } });
    const um = await importarVault(origem, vazia);
    const dois = await importarVault(origem, Base.parse(um.base));
    expect(Object.keys(dois.base.entidades).sort()).toEqual(Object.keys(um.base.entidades).sort());
    expect(dois.base.raizProjetos).toEqual(['alfa']);
    expect(dois.base.entidades.alfa).toMatchObject({ tipo: 'projeto', casa: 'projetos', frase: 'Projeto de teste da migração' });
    expect(dois.base.entidades['projetos/alfa/segredo']?.conteudo).not.toContain(SEGREDO);
    expect(dois.base.entidades.entrada?.filhos).toEqual(['entrada/solta', 'entrada/index']);
    expect(um.notas).toBe(7);
  });
});

describe('dono da base', () => {
  const dirs: string[] = [];
  const config = async (conteudo?: string): Promise<string> => {
    const d = await mkdtemp(join(tmpdir(), 'bedrock-dono-'));
    dirs.push(d);
    if (conteudo !== undefined) await writeFile(join(d, 'dono.json'), conteudo);
    return d;
  };
  afterAll(async () => { for (const d of dirs) await rm(d, { recursive: true, force: true }); });

  it('sem arquivo ou com JSON inválido, o dono é "dono"', async () => {
    expect(lerDono(await config())).toEqual({ nome: 'dono', nomes: [] });
    expect(lerDono(await config('{ nao é json'))).toEqual({ nome: 'dono', nomes: [] });
    expect(lerDono(await config(JSON.stringify({ nome: '', nomes: [] })))).toEqual({ nome: 'dono', nomes: [] });
    expect(lerDono(await config(JSON.stringify({ nome: 'Ana', nomes: Array(11).fill('x') })))).toEqual({ nome: 'dono', nomes: [] });
    expect(lerDono(await config(JSON.stringify({ nome: 'Ana', nomes: ['Ana', 'Ana B'] })))).toEqual({ nome: 'Ana', nomes: ['Ana', 'Ana B'] });
    expect(lerDono(await config(JSON.stringify({ nome: 'Ana' })))).toEqual({ nome: 'Ana', nomes: [] });
    expect(lerDono(await config(JSON.stringify({ nome: 'Ana', nomes: 'Ana' })))).toEqual({ nome: 'dono', nomes: [] });
  });

  it('a linha do tempo migrada leva o nome configurado, e "dono" sem configuração', async () => {
    const lerQuem = async (dest: string): Promise<string[]> => (await readFile(join(dest, '.bedrock/linha/alfa.jsonl'), 'utf8')).trim().split('\n').map(l => (JSON.parse(l) as { quemDisse: string }).quemDisse);
    const com = await config(JSON.stringify({ nome: 'Rita', nomes: ['Rita'] }));
    const d1 = await mkdtemp(join(tmpdir(), 'bedrock-dono-d-')); dirs.push(d1);
    await migrar({ origem, destino: d1, dono: lerDono(com) });
    expect(new Set(await lerQuem(d1))).toEqual(new Set(['Rita']));
    const d2 = await mkdtemp(join(tmpdir(), 'bedrock-dono-d-')); dirs.push(d2);
    await migrar({ origem, destino: d2, dono: lerDono(await config()) });
    expect(new Set(await lerQuem(d2))).toEqual(new Set(['dono']));
  });

  it('"para o <nome>" é pendência só para quem está na configuração', () => {
    const tipo = (): string => inferirTipo('Para a Rita: revisar o nome.').tipo;
    definirNomesDono(['Rita']);
    expect(tipo()).toBe('intencao');
    expect(inferirTipo('Para mim: revisar.').tipo).toBe('intencao');
    definirNomesDono(['dono']);
    expect(tipo()).not.toBe('intencao');
  });
});

describe('leitura do Markdown', () => {
  it('põe o id no frontmatter sem mexer no resto, inclusive com CRLF', () => {
    expect(comId('# Sem frontmatter\n', 'a/b', false)).toBe('---\nid: a/b\n---\n# Sem frontmatter\n');
    expect(comId('---\r\ntipo: nota\r\n---\r\ncorpo', 'x', true)).toBe('---\r\nid: x\r\nvigencia: arquivado\r\ntipo: nota\r\n---\r\ncorpo');
    expect(comId('---\nid: x\n---\ncorpo', 'x', false)).toBe('---\nid: x\n---\ncorpo');
    expect(comId('---\nvigencia: ativa\n---\ncorpo', 'x', false)).toBe('---\nid: x\nvigencia: ativa\n---\ncorpo');
  });

  it('separa o que falta de um item misto e não confunde "falta de" com pendência', () => {
    expect(dividir('Grafo (#21): quatro formas. Falta a Mari comparar.').map(p => [p.tipo, p.texto])).toEqual([
      ['fato', 'Grafo (#21): quatro formas.'], ['intencao', 'Grafo (#21): Falta a Mari comparar.']
    ]);
    expect(dividir('39% citam falta de expertise como obstáculo.')[0]?.tipo).toBe('fato');
  });

  it('lê links de lista e de tabela, com pipe escapado', () => {
    expect(linksDoIndice('| [[a/b\\|B]] | descrição |\n- [[c]] - outra')).toEqual([{ alvo: 'a/b', descricao: 'descrição' }, { alvo: 'c', descricao: 'outra' }]);
  });

  it('linha do tempo aceita a data em negrito e conta o que não tem data', () => {
    const { passos, semData } = extrairLinha('- **2026-11-04** - Feito.\n- sem data\n', 'x.md', 'Mari');
    expect(passos).toEqual([{ data: '2026-11-04', texto: 'Feito.', quemDisse: 'Mari', fonte: { caminho: 'x.md' } }]);
    expect(semData).toBe(1);
  });
});
