import { appendFile, cp, mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { Base, Registro, type Entidade } from '@contrato/base';
import { Armazem, type Chegou } from './armazem';
import { separarId } from './pasta';
import { historicoDe } from './registro';
import exemplo from './exemplo.json';

let dir = '', raiz = '';
const abertos: Armazem[] = [];
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'bedrock-armazem-')); raiz = join(dir, 'Bedrock'); });
afterEach(async () => { for (const a of abertos.splice(0)) await a.fechar(); await rm(dir, { recursive: true, force: true }); });

const agora = new Date().toISOString();
const ent = (id: string, tipo: Entidade['tipo'], titulo: string, extra: Partial<Entidade> = {}): Entidade =>
  ({ id, tipo, titulo, filhos: [], itens: [], criadaEm: agora, mudouEm: agora, ...extra });
const ler = (rel: string): Promise<string> => readFile(join(raiz, ...rel.split('/')), 'utf8');

async function abrir(legado?: string, aoMudar?: (b: Base, c?: Chegou) => void, vigiar = false): Promise<Armazem> {
  const a = new Armazem(raiz, aoMudar);
  abertos.push(a);
  await a.abrir(legado, vigiar);
  return a;
}

// Uma frente "Obra" com a nota "Plano", criadas pela interface.
async function comObra(a: Armazem): Promise<void> {
  await a.mudar({ rotulo: 'Criou Obra', entidades: { obra: ent('obra', 'frente', 'Obra', { filhos: ['obra/plano'] }), 'obra/plano': ent('obra/plano', 'nota', 'Plano', { arquivo: 'plano.md', conteudo: '# Plano\n' }) }, raizFrentes: ['obra'] });
}

test('criar pela interface grava a pasta e o .md com id; o registro guarda o resto, sem o texto', async () => {
  const a = await abrir();
  await comObra(a);
  expect(existsSync(join(raiz, 'Entrada'))).toBe(true);
  expect(existsSync(join(raiz, 'Projetos'))).toBe(true);
  expect(await ler('obra/plano.md')).toBe('---\nid: obra/plano\n---\n# Plano\n');
  const r = Registro.parse(JSON.parse(await ler('.bedrock/entidades.json')));
  expect(r.raizFrentes).toEqual(['obra']);
  expect(r.entidades['obra/plano']).toMatchObject({ caminho: 'obra/plano.md', titulo: 'Plano' });
  expect('conteudo' in (r.entidades['obra/plano'] ?? {})).toBe(false);
  // Abrir de novo lê o texto do arquivo e devolve a mesma base.
  await a.fechar();
  const b = await abrir();
  expect(b.atual().entidades['obra/plano']?.conteudo).toBe('# Plano\n');
  expect(b.atual().raizFrentes).toEqual(['obra']);
});

test('editar, criar e apagar pelo Explorador aparece na base, com histórico', async () => {
  const a = await abrir();
  await comObra(a);
  await writeFile(join(raiz, 'obra', 'plano.md'), '---\nid: obra/plano\n---\n# Plano\nNovo parágrafo.\n');
  await writeFile(join(raiz, 'obra', 'Ata da reunião.md'), '# Ata\n');
  expect(await a.lerPasta()).toBe(true);
  const b = a.atual();
  expect(b.entidades['obra/plano']?.conteudo).toBe('# Plano\nNovo parágrafo.\n');
  const ata = Object.values(b.entidades).find(e => e.titulo === 'Ata da reunião');
  expect(ata).toMatchObject({ tipo: 'nota', arquivo: 'Ata da reunião.md', conteudo: '# Ata\n' });
  expect(b.entidades.obra?.filhos).toEqual(['obra/plano', ata?.id]);
  // A nota nova ganhou o id no próprio arquivo.
  expect(separarId(await ler('obra/Ata da reunião.md'))).toEqual({ id: ata?.id, conteudo: '# Ata\n' });
  expect((await historicoDe(a.historico, 'obra/plano'))[0]).toMatchObject({ acao: 'mudou', campos: ['conteudo'], rotulo: 'Mudou na pasta do Bedrock' });

  await rm(join(raiz, 'obra', 'plano.md'));
  expect(await a.lerPasta()).toBe(true);
  expect(a.atual().entidades['obra/plano']).toBeUndefined();
  expect(a.atual().entidades.obra?.filhos).toEqual([ata?.id]);
  // Nada mudou: ler de novo não mexe na base.
  expect(await a.lerPasta()).toBe(false);
});

test('o id da nota sobrevive a renomear e mover pelo Explorador; a cópia ganha id novo', async () => {
  const a = await abrir();
  await comObra(a);
  await rename(join(raiz, 'obra', 'plano.md'), join(raiz, 'Entrada', 'plano de obra.md'));
  await a.lerPasta();
  let b = a.atual();
  expect(b.entidades['obra/plano']).toMatchObject({ titulo: 'plano de obra', arquivo: 'plano de obra.md', conteudo: '# Plano\n' });
  expect(b.entidades.obra?.filhos).toEqual([]);
  expect(b.entidades.entrada?.filhos).toEqual(['obra/plano']);
  expect((await historicoDe(a.historico, 'obra/plano')).length).toBe(2);

  await cp(join(raiz, 'Entrada', 'plano de obra.md'), join(raiz, 'obra', 'copia.md'));
  await a.lerPasta();
  b = a.atual();
  const copia = Object.values(b.entidades).find(e => e.arquivo === 'copia.md');
  expect(copia?.id).not.toBe('obra/plano');
  expect(b.entidades['obra/plano']?.arquivo).toBe('plano de obra.md');
  expect(separarId(await ler('obra/copia.md')).id).toBe(copia?.id);
});

test('pasta renomeada pelo Explorador continua a mesma entidade', async () => {
  const a = await abrir();
  await comObra(a);
  await rename(join(raiz, 'obra'), join(raiz, 'Obra da casa'));
  await a.lerPasta();
  const b = a.atual();
  expect(b.entidades.obra).toMatchObject({ titulo: 'Obra da casa', filhos: ['obra/plano'] });
  expect(b.raizFrentes).toEqual(['obra']);
  expect(a.caminhoDe('obra/plano')).toBe(join(raiz, 'Obra da casa', 'plano.md'));
  // A interface grava de novo sem levar a pasta de volta ao nome antigo.
  await a.mudar({ rotulo: 'Escreveu', entidades: { 'obra/plano': { ...(b.entidades['obra/plano'] as Entidade), conteudo: '# Plano\nmais\n' } } });
  expect(await readFile(join(raiz, 'Obra da casa', 'plano.md'), 'utf8')).toContain('mais');
});

test('renomear, mover e apagar pela interface mexem no disco de verdade, e Desfazer volta', async () => {
  const a = await abrir();
  await comObra(a);
  const b0 = a.atual();
  const plano = b0.entidades['obra/plano'] as Entidade, obra = b0.entidades.obra as Entidade;

  await a.mudar({ rotulo: 'Renomeou', entidades: { 'obra/plano': { ...plano, titulo: 'Plano de obra' } } });
  expect(await readdir(join(raiz, 'obra'))).toEqual(['plano-de-obra.md']);
  await a.mudar({ rotulo: 'Renomeou a frente', entidades: { obra: { ...obra, titulo: 'Reforma' } } });
  expect(existsSync(join(raiz, 'reforma', 'plano-de-obra.md'))).toBe(true);
  expect(existsSync(join(raiz, 'obra'))).toBe(false);

  const b1 = a.atual();
  const { desfazer } = await a.mudar({
    rotulo: 'Moveu',
    entidades: { obra: { ...(b1.entidades.obra as Entidade), filhos: [] }, entrada: { ...(b1.entidades.entrada as Entidade), filhos: ['obra/plano'] } }
  });
  expect(existsSync(join(raiz, 'Entrada', 'plano-de-obra.md'))).toBe(true);
  await a.desfazer(desfazer);
  expect(await readdir(join(raiz, 'reforma'))).toEqual(['plano-de-obra.md']);

  const b2 = a.atual();
  const apagar = await a.mudar({ rotulo: 'Apagou', entidades: { 'obra/plano': null, obra: { ...(b2.entidades.obra as Entidade), filhos: [] } } });
  expect(await readdir(join(raiz, 'reforma'))).toEqual([]);
  // Apagar não some com o arquivo: ele vai para a lixeira.
  expect((await readdir(join(raiz, '.bedrock', 'lixeira'))).some(n => n.endsWith('plano-de-obra.md'))).toBe(true);
  await a.desfazer(apagar.desfazer);
  expect(await ler('reforma/plano-de-obra.md')).toBe('---\nid: obra/plano\n---\n# Plano\n');
});

test('a base antiga (base.json) vira a pasta uma vez, e o original fica como cópia', async () => {
  const legado = join(dir, 'dados');
  await mkdir(join(legado, 'fontes'), { recursive: true });
  const hash = 'a'.repeat(64);
  const base = { ...exemplo, fontes: { 'fonte-x': { id: 'fonte-x', nome: 'contrato.pdf', mime: 'application/pdf', hash, bytes: 3, criadaEm: agora, estado: 'pronta', texto: 'texto lido' } } };
  await writeFile(join(legado, 'base.json'), JSON.stringify(base));
  await writeFile(join(legado, 'fontes', hash + '.gz'), 'gz');
  await writeFile(join(legado, 'historico.jsonl'), JSON.stringify({ quando: agora, rotulo: 'Antigo', antes: null, depois: { x: 1 } }) + '\n');

  const a = await abrir(legado);
  const esperado = Base.parse(exemplo);
  expect(Object.keys(a.atual().entidades).sort()).toEqual(Object.keys(esperado.entidades).sort());
  for (const e of Object.values(esperado.entidades)) expect(a.atual().entidades[e.id]?.conteudo).toBe(e.conteudo);
  expect(a.atual().fontes['fonte-x']?.texto).toBe('texto lido');
  expect(await ler('Projetos/bedrock/ligar-ao-github.md')).toContain('id: bedrock/github');
  // forno está em Clientes como atalho: no disco, só em Projetos.
  expect(existsSync(join(raiz, 'Projetos', 'forno-bom-pizzaria', 'pesquisa.md'))).toBe(true);
  expect(existsSync(join(raiz, 'clientes', 'forno-bom-pizzaria'))).toBe(false);
  expect(existsSync(join(raiz, '.bedrock', 'fontes', hash + '.gz'))).toBe(true);
  expect(existsSync(join(legado, 'fontes', hash + '.gz'))).toBe(true);
  expect(await readFile(a.historico, 'utf8')).toContain('Antigo');
  expect(existsSync(join(legado, 'base.json'))).toBe(false);
  expect((await readdir(legado)).some(n => /^base\.convertida-.*\.json$/.test(n))).toBe(true);

  // Abrir de novo não converte outra vez nem duplica arquivo.
  await a.fechar();
  const b = await abrir(legado);
  expect(Object.keys(b.atual().entidades).length).toBe(Object.keys(esperado.entidades).length);
  expect(await readdir(join(raiz, 'Projetos', 'bedrock'))).toHaveLength(4);
});

test('o app vigia a pasta: uma edição por fora chega sozinha', async () => {
  let avisada: Base | null = null;
  const a = await abrir(undefined, b => { avisada = b; }, true);
  await comObra(a);
  await writeFile(join(raiz, 'obra', 'plano.md'), '---\nid: obra/plano\n---\n# Plano\nDo Explorador.\n');
  for (let i = 0; i < 50 && !(avisada as Base | null)?.entidades['obra/plano']?.conteudo?.includes('Explorador'); i++) await new Promise(r => setTimeout(r, 100));
  expect((avisada as Base | null)?.entidades['obra/plano']?.conteudo).toBe('# Plano\nDo Explorador.\n');
});

test('trocar .bedrock/entidades.json por fora recarrega frentes, itens e notas sem reiniciar', async () => {
  let avisada: Base | null = null;
  const a = await abrir(undefined, b => { avisada = b; }, true);
  await comObra(a);

  // Simula um agente/script gravando uma nova frente e atualizando o registro por fora.
  await mkdir(join(raiz, 'Nova Frente'), { recursive: true });
  await writeFile(join(raiz, 'Nova Frente', 'nota.md'), '---\nid: nova-frente/nota\n---\n# Nota externa\nConteúdo novo.\n');
  const reg = Registro.parse(JSON.parse(await ler('.bedrock/entidades.json')));
  reg.raizFrentes.push('nova-frente');
  reg.entidades['nova-frente'] = {
    id: 'nova-frente', tipo: 'frente', titulo: 'Nova Frente', cor: 'pinho', icone: 'coletivo',
    filhos: ['nova-frente/nota'], itens: [['firme', 'Criada por fora']], criadaEm: agora, mudouEm: agora, caminho: 'Nova Frente'
  };
  reg.entidades['nova-frente/nota'] = {
    id: 'nova-frente/nota', tipo: 'nota', titulo: 'Nota externa', arquivo: 'nota.md',
    filhos: [], itens: [], casa: 'nova-frente', criadaEm: agora, mudouEm: agora, caminho: 'Nova Frente/nota.md'
  };
  await writeFile(join(raiz, '.bedrock', 'entidades.json'), JSON.stringify(reg, null, 1));

  for (let i = 0; i < 40 && !(avisada as Base | null)?.entidades['nova-frente']; i++) await new Promise(r => setTimeout(r, 100));
  expect((avisada as Base | null)?.entidades['nova-frente']).toMatchObject({ titulo: 'Nova Frente', cor: 'pinho', icone: 'coletivo', itens: [['firme', 'Criada por fora']] });
  expect((avisada as Base | null)?.entidades['nova-frente/nota']?.conteudo).toBe('# Nota externa\nConteúdo novo.\n');
});

test('substituir a pasta inteira com o app aberto reata o vigia e recarrega tudo ao vivo', async () => {
  let avisada: Base | null = null;
  const a = await abrir(undefined, b => { avisada = b; }, true);
  await comObra(a);

  // Simula a transferência/restauração apagando e recriando a pasta raiz inteira.
  const outra = join(dir, 'staging');
  await mkdir(join(outra, '.bedrock'), { recursive: true });
  await mkdir(join(outra, 'Entrada'), { recursive: true });
  await mkdir(join(outra, 'Coletivo'), { recursive: true });
  await writeFile(join(outra, 'Coletivo', 'mapa.md'), '---\nid: coletivo/mapa\n---\n# Mapa real\n');
  await writeFile(join(outra, '.bedrock', 'entidades.json'), JSON.stringify({
    versao: 1,
    raizFrentes: ['coletivo'],
    raizProjetos: [],
    entidades: {
      entrada: { id: 'entrada', tipo: 'frente', titulo: 'Entrada', filhos: [], itens: [], criadaEm: agora, mudouEm: agora, caminho: 'Entrada' },
      coletivo: { id: 'coletivo', tipo: 'frente', titulo: 'Coletivo', cor: 'anil', icone: 'coletivo', filhos: ['coletivo/mapa'], itens: [], criadaEm: agora, mudouEm: agora, caminho: 'Coletivo' },
      'coletivo/mapa': { id: 'coletivo/mapa', tipo: 'nota', titulo: 'Mapa', arquivo: 'mapa.md', filhos: [], itens: [], casa: 'coletivo', criadaEm: agora, mudouEm: agora, caminho: 'Coletivo/mapa.md' }
    }
  }));
  await rm(raiz, { recursive: true, force: true });
  await cp(outra, raiz, { recursive: true });

  // Mesmo sem reiniciar, sincronizar() (e o fallback do vigia) detecta a troca e religa o watcher.
  await a.sincronizar();
  expect((avisada as Base | null)?.raizFrentes).toEqual(['coletivo']);
  expect((avisada as Base | null)?.entidades['coletivo/mapa']?.conteudo).toBe('# Mapa real\n');

  // E depois da troca, o vigia continua vivo para novas edições no disco!
  avisada = null;
  await writeFile(join(raiz, 'Coletivo', 'mapa.md'), '---\nid: coletivo/mapa\n---\n# Mapa atualizado depois da troca\n');
  for (let i = 0; i < 40 && !(avisada as Base | null)?.entidades['coletivo/mapa']?.conteudo?.includes('depois da troca'); i++) await new Promise(r => setTimeout(r, 100));
  expect((avisada as Base | null)?.entidades['coletivo/mapa']?.conteudo).toBe('# Mapa atualizado depois da troca\n');
});

// Uma linha como as que o MCP acrescenta em .bedrock/atividade.jsonl a cada escrita (mcp/atividade.mjs).
const linhaDoAgente = (entidade: string, resumo: string, extra: object = {}): string =>
  JSON.stringify({ quando: new Date().toISOString().replace('Z', '+00:00'), ferramenta: 'editar', entidade, titulo: 'Plano', tipo: 'nota', resumo, origem: 'claude-code', ...extra }) + '\n';
const atividade = (): string => join(raiz, '.bedrock', 'atividade.jsonl');

test('o que o agente grava pelo MCP chega com origem e entra no histórico como dele', async () => {
  const chegadas: (Chegou | undefined)[] = [];
  const a = await abrir(undefined, (_b, c) => chegadas.push(c));
  await comObra(a);
  await writeFile(join(raiz, 'obra', 'plano.md'), '---\nid: obra/plano\n---\n# Plano\nDo agente.\n');
  await appendFile(atividade(), linhaDoAgente('obra/plano', 'Nota editada: Plano') + linhaDoAgente('obra', 'Obra começa em março.', { ferramenta: 'anotar', tipo: 'fato', titulo: 'Obra' }));
  expect(await a.sincronizar()).toBe(true);
  expect(chegadas.at(-1)).toMatchObject({ origem: 'agente', ids: ['obra/plano', 'obra'] });
  expect(chegadas.at(-1)?.linhas.map(l => l.resumo)).toEqual(['Nota editada: Plano', 'Obra começa em março.']);
  expect((await historicoDe(a.historico, 'obra/plano'))[0]).toMatchObject({ acao: 'mudou', campos: ['conteudo'], rotulo: 'O agente: Nota editada: Plano' });
  // A frente não mudou na pasta (só o estado dela), mas o fato salvo nela aparece no histórico.
  expect((await historicoDe(a.historico, 'obra'))[0]).toMatchObject({ acao: 'mudou', campos: [], rotulo: 'O agente salvou um fato: Obra começa em março.' });
  // Uma linha pela metade espera a próxima leitura.
  await appendFile(atividade(), linhaDoAgente('obra', 'Outra').slice(0, 30));
  expect(await a.sincronizar()).toBe(false);
  expect(chegadas.length).toBe(1);
});

test('com o vigia, a mudança da pasta espera a linha do agente que vem depois dela', async () => {
  const chegadas: (Chegou | undefined)[] = [];
  const a = await abrir(undefined, (_b, c) => chegadas.push(c), true);
  await comObra(a);
  await writeFile(join(raiz, 'obra', 'plano.md'), '---\nid: obra/plano\n---\n# Plano\nDo agente, devagar.\n');
  await a.sincronizar();
  expect(a.atual().entidades['obra/plano']?.conteudo).toContain('devagar');
  expect(chegadas.some(c => c)).toBe(false);
  await appendFile(atividade(), linhaDoAgente('obra/plano', 'Nota editada: Plano'));
  await a.sincronizar();
  expect(chegadas.find(c => c)).toMatchObject({ origem: 'agente', ids: ['obra/plano'] });
  expect((await historicoDe(a.historico, 'obra/plano')).map(p => p.rotulo)).toEqual(['O agente: Nota editada: Plano', 'Criou Obra']);
});

test('o que o agente fez com o app fechado entra como dele na abertura; a atividade de antes do app não', async () => {
  await mkdir(join(raiz, '.bedrock'), { recursive: true });
  await writeFile(atividade(), linhaDoAgente('obra/plano', 'De antes do app'));
  const a = await abrir();
  await comObra(a);
  await a.fechar();
  await writeFile(join(raiz, 'obra', 'plano.md'), '---\nid: obra/plano\n---\n# Plano\nCom o app fechado.\n');
  await appendFile(atividade(), linhaDoAgente('obra/plano', 'Nota editada: Plano'));
  const b = await abrir();
  expect(b.atual().entidades['obra/plano']?.conteudo).toContain('app fechado');
  expect((await historicoDe(b.historico, 'obra/plano')).map(p => p.rotulo)).toEqual(['O agente: Nota editada: Plano', 'Criou Obra']);
  expect(await readFile(b.historico, 'utf8')).not.toContain('De antes do app');
});
