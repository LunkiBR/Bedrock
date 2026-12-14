import { expect, test } from 'vitest';
import { Base, type Entidade } from '@contrato/base';
import { baseVazia } from './armazem';
import { casas, comId, layout, reconciliar, separarId } from './pasta';
import exemplo from './exemplo.json';

const agora = '2026-12-04T10:00:00.000Z';
const ent = (id: string, tipo: Entidade['tipo'], titulo: string, filhos: string[] = [], extra: Partial<Entidade> = {}): Entidade =>
  ({ id, tipo, titulo, filhos, itens: [], criadaEm: agora, mudouEm: agora, ...extra });

test('o id entra no frontmatter e sai dele sem mexer no resto do arquivo', () => {
  for (const texto of ['# Plano\n', '', '---\ntags: [a]\n---\n# Plano\n', '---\r\ntags: x\r\n---\r\ncorpo\r\n', 'sem quebra no fim']) {
    const arquivo = comId(texto, 'proj/plano');
    expect(separarId(arquivo)).toEqual({ id: 'proj/plano', conteudo: texto });
  }
  expect(comId('# Plano\n', 'a')).toBe('---\nid: a\n---\n# Plano\n');
  expect(comId('---\ntags: x\n---\nc', 'a')).toBe('---\nid: a\ntags: x\n---\nc');
  // Um id inválido (maiúscula, espaço) não vale; o arquivo segue igual sem ele.
  expect(separarId('---\nid: Não Vale\n---\nc')).toEqual({ conteudo: 'c' });
  expect(separarId('---\nid: "x-1"\n---\nc').id).toBe('x-1');
});

test('frentes e projetos viram pastas pela casa; atalhos não viram cópia', () => {
  const b = Base.parse(exemplo);
  const c = layout(b, {});
  expect(c.entrada).toBe('Entrada');
  expect(c['entrada/ideia-podcast']).toBe('Entrada/ideia-podcast.md');
  expect(c.bedrock).toBe('Projetos/bedrock');
  expect(c['bedrock/github']).toBe('Projetos/bedrock/ligar-ao-github.md');
  // forno está em Clientes como atalho, mas mora em Projetos.
  expect(c.forno).toBe('Projetos/forno-bom-pizzaria');
  // nucleo-coletivo aparece no Coletivo e em Pessoas; a casa é Pessoas.
  expect(c['nucleo-coletivo']).toBe('pessoal/pessoas/nucleo-do-coletivo');
  expect(c.marcos).toMatch(/^pessoal\/pessoas\/nucleo-do-coletivo\/[^/]+\.md$/);
  expect(c['marina/dados']).toBe('pessoal/perfil/marina/dados-pessoais.md');
  // Cada entidade tem um caminho só, e nenhum se repete.
  expect(Object.keys(c).length).toBe(Object.keys(b.entidades).length);
  expect(new Set(Object.values(c).map(x => x.toLowerCase())).size).toBe(Object.keys(c).length);
});

test('nomes repetidos ganham sufixo, e quem já tinha o nome fica com ele', () => {
  const b: Base = {
    ...baseVazia(), raizFrentes: ['f'],
    entidades: { ...baseVazia().entidades, f: ent('f', 'frente', 'Obra', ['a', 'b']), a: ent('a', 'nota', 'Plano'), b: ent('b', 'nota', 'plano') }
  };
  expect(layout(b, {})).toMatchObject({ f: 'obra', a: 'obra/plano.md', b: 'obra/plano 2.md' });
  expect(layout(b, { f: 'obra', b: 'obra/plano.md' })).toMatchObject({ a: 'obra/plano 2.md', b: 'obra/plano.md' });
  // A pasta renomeada à mão para um nome que ainda bate com o título continua com ele.
  expect(layout(b, { f: 'Obra' }).f).toBe('Obra');
});

test('uma casa que aponta para dentro de si mesma não trava o mapeamento', () => {
  const b: Base = {
    ...baseVazia(), raizFrentes: ['f'],
    entidades: { ...baseVazia().entidades, f: ent('f', 'frente', 'F', ['g'], { casa: 'g' }), g: ent('g', 'frente', 'G') }
  };
  expect(casas(b).get('f')).toBe('#raiz');
  expect(layout(b, {})).toMatchObject({ f: 'f', g: 'f/g' });
});

test('pasta renomeada e movida é reconhecida pelos ids das notas de dentro', () => {
  const b: Base = {
    ...baseVazia(), raizFrentes: ['coletivo'],
    entidades: {
      ...baseVazia().entidades,
      coletivo: ent('coletivo', 'frente', 'Coletivo', ['nucleo']),
      nucleo: ent('nucleo', 'frente', 'Núcleo', ['n1', 'vazia']),
      vazia: ent('vazia', 'frente', 'Vazia'),
      n1: ent('n1', 'nota', 'Reunião', [], { arquivo: 'reuniao.md', conteudo: 'x' })
    }
  };
  const antes = { entrada: 'Entrada', coletivo: 'coletivo', nucleo: 'coletivo/nucleo', vazia: 'coletivo/nucleo/vazia', n1: 'coletivo/nucleo/reuniao.md' };
  const r = reconciliar(b, antes, {
    pastas: ['Entrada', 'Coletivo de IA', 'Coletivo de IA/Pessoas', 'Coletivo de IA/Pessoas/vazia'],
    arquivos: [{ caminho: 'Coletivo de IA/Pessoas/reuniao.md', id: 'n1', mudouEm: agora, criadoEm: agora }]
  });
  expect(r.caminhos).toMatchObject({ coletivo: 'Coletivo de IA', nucleo: 'Coletivo de IA/Pessoas', vazia: 'Coletivo de IA/Pessoas/vazia', n1: 'Coletivo de IA/Pessoas/reuniao.md' });
  // Nenhuma entidade nova nem apagada; só os títulos que o nome novo trocou.
  expect(Object.values(r.entidades).every(e => e !== null)).toBe(true);
  expect(Object.keys(r.entidades).sort()).toEqual(['coletivo', 'nucleo']);
  expect(r.entidades.coletivo?.titulo).toBe('Coletivo de IA');
  expect(r.entidades.nucleo?.titulo).toBe('Pessoas');
  expect(r.ids).toEqual([]);
});
