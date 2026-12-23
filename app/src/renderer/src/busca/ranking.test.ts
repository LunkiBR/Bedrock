import { expect, test } from 'vitest';
import type { Base, Entidade, Fonte } from '@contrato/base';
import type { AfirmacaoBusca } from '@contrato/busca';
import { grupoDecisoes, grupoFontes, grupoNotas, dobrar, limpar, marcas, resultadosBusca, termosDe } from './ranking';

const AGORA = '2026-12-04T10:00:00.000Z';
const ent = (id: string, tipo: Entidade['tipo'], titulo: string, extra: Partial<Entidade> = {}): Entidade =>
  ({ id, tipo, titulo, filhos: [], itens: [], criadaEm: AGORA, mudouEm: AGORA, ...extra });
const fonte = (id: string, entidade: string, texto: string, extra: Partial<Fonte> = {}): Fonte =>
  ({ id, nome: id + '.pdf', mime: 'application/pdf', hash: 'a'.repeat(64), bytes: 10, criadaEm: AGORA, entidade, estado: 'pronta', paginas: 1, metodo: [], texto, segredosRemovidos: 0, ...extra });

const base: Base = {
  versao: 1,
  raizFrentes: ['coletivo', 'tese'],
  raizProjetos: ['bedrock'],
  entidades: {
    entrada: ent('entrada', 'frente', 'Entrada'),
    coletivo: ent('coletivo', 'frente', 'Coletivo de IA', { filhos: ['ata'] }),
    tese: ent('tese', 'frente', 'Tese', { filhos: ['leitura', 'ana'] }),
    bedrock: ent('bedrock', 'projeto', 'Bedrock'),
    ata: ent('ata', 'nota', 'Ata do coletivo', { conteudo: '# Ata do coletivo\nFalamos de atenção e dos coletivos da Tese.' }),
    leitura: ent('leitura', 'nota', 'Leitura do artigo', { conteudo: '# Leitura\nO modelo de atenção aparece na seção 3, bem no fim de uma linha muito comprida que passa de quarenta caracteres.' }),
    ana: ent('ana', 'pessoa', 'Ana Coletivo')
  },
  fontes: {
    f1: fonte('f1', 'tese', 'Capítulo 1\nA GENERALIZAÇÃO do método é discutida aqui.\nFim.'),
    f2: fonte('f2', 'bedrock', 'generalização também', { estado: 'lendo' }),
    f3: fonte('f3', 'sumiu', 'generalização órfã')
  }
};

test('dobrar tira acento e caixa sem mudar o comprimento', () => {
  expect(dobrar('Ação Ünica')).toBe('acao unica');
  expect(dobrar('Ação Ünica')).toHaveLength('Ação Ünica'.length);
});

test('limpar tira a marcação do Markdown', () => {
  expect(limpar('  veja [[Tese]] e **isto** `agora` ')).toBe('veja Tese e isto agora');
});

test('sem busca: os abertos há pouco, ou as frentes e os projetos', () => {
  expect(resultadosBusca(base, '  ', ['leitura', 'nao-existe', 'ana'])).toEqual([
    { id: 'leitura', grupo: 'Abertos há pouco' }, { id: 'ana', grupo: 'Abertos há pouco' }
  ]);
  expect(resultadosBusca(base, '', []).map(r => [r.id, r.grupo])).toEqual([
    ['coletivo', 'Frentes e projetos'], ['tese', 'Frentes e projetos'], ['bedrock', 'Frentes e projetos']
  ]);
});

test('títulos primeiro, agrupados por tipo e com o achado mais cedo antes', () => {
  const r = resultadosBusca(base, 'COLETIVO', []);
  expect(r.slice(0, 3).map(x => [x.id, x.grupo])).toEqual([['coletivo', 'Frentes'], ['ata', 'Notas'], ['ana', 'Pessoas']]);
});

test('a Entrada nunca aparece nos títulos', () => {
  expect(resultadosBusca(base, 'entrada', [])).toEqual([]);
});

test('o texto das notas vem depois, sem repetir quem já saiu pelo título', () => {
  const r = resultadosBusca(base, 'atencao', []);
  expect(r.map(x => [x.id, x.grupo])).toEqual([['ata', grupoNotas()], ['leitura', grupoNotas()]]);
  expect(r[0]?.trecho).toBe('Falamos de atenção e dos coletivos da Tese.');
  expect(resultadosBusca(base, 'coletivo', []).filter(x => x.grupo === grupoNotas())).toEqual([]);
});

test('o trecho de uma linha longa começa com reticências um pouco antes da palavra', () => {
  expect(resultadosBusca(base, 'quarenta', [])[0]?.trecho).toBe('…muito comprida que passa de quarenta caracteres.');
});

test('o texto das fontes prontas abre a entidade dona, com o nome do arquivo', () => {
  const r = resultadosBusca(base, 'generalizacao', []);
  expect(r).toEqual([{ id: 'tese', grupo: grupoFontes(), fonte: 'f1.pdf', trecho: 'A GENERALIZAÇÃO do método é discutida aqui.' }]);
});

test('sem achado, a lista vem vazia (a tela oferece criar a nota)', () => {
  expect(resultadosBusca(base, 'zzzz', [])).toEqual([]);
});

// O PAC do protótipo: apelidos, uma nota com seções e decisões com vigente e substituída.
const pac: Base = {
  versao: 1,
  raizFrentes: ['pac', 'coletivo'],
  raizProjetos: [],
  fontes: {},
  entidades: {
    pac: ent('pac', 'frente', 'PAC', { apelidos: ['Gancho Solto', 'AutoCAD MCP'], filhos: ['pac/visao'] }),
    'pac/visao': ent('pac/visao', 'nota', 'Visão geral', { conteudo: '# Visão geral\nIntro solta.\n## Onde fica o autocad-mcp\n- Roda no PC da sala, com o AutoCAD 2027 aberto.\n## Entregas\n- Layout As Is em PDF.', mudouEm: '2026-11-01T10:00:00.000Z' }),
    coletivo: ent('coletivo', 'frente', 'Coletivo de IA')
  }
};
const dec = (id: string, texto: string, extra: Partial<AfirmacaoBusca> = {}): AfirmacaoBusca =>
  ({ id, entidade: 'pac', tipo: 'decisao', texto, data: '2026-12-01', quemDisse: 'Mari', substituida: false, ...extra });
const afirmacoes = [
  dec('a1', 'O autocad-mcp roda no PC da sala', { data: '2026-11-20', substituida: true, trocadaPor: 'O autocad-mcp roda no notebook' }),
  dec('a2', 'O autocad-mcp roda no notebook', { data: '2026-12-02' }),
  dec('a3', 'Validar a elétrica antes do layout', { tipo: 'em_aberto' })
];
const ctx = { afirmacoes, agente: null, agora: new Date(AGORA) };

test('as palavras vazias saem, e hífen e sublinhado separam palavras', () => {
  expect(termosDe('onde fica o autocad-mcp')).toEqual(['autocad', 'mcp']);
  expect(termosDe('o que')).toEqual(['o', 'que']);
});

test('marca cada palavra achada, e o hífen entre duas marcas junto', () => {
  expect(marcas('Fica no autocad-mcp.', ['autocad', 'mcp'])).toEqual([['Fica no ', false], ['autocad-mcp', true], ['.', false]]);
});

test('decisões primeiro, a vigente antes da que ela trocou; pelo apelido, a frente; e a seção da nota', () => {
  const r = resultadosBusca(pac, 'onde fica o autocad-mcp', [], undefined, ctx);
  expect(r.map(x => [x.grupo, x.a?.id ?? x.id])).toEqual([
    [grupoDecisoes(), 'a2'], [grupoDecisoes(), 'a1'], ['Frentes', 'pac'], [grupoNotas(), 'pac/visao']
  ]);
  expect(r[2]?.apelido).toBe('AutoCAD MCP');
  expect(r[3]).toMatchObject({ secao: 'Onde fica o autocad-mcp', trecho: 'Roda no PC da sala, com o AutoCAD 2027 aberto.' });
});

test('todas as palavras precisam aparecer; o nome da entidade não basta para uma decisão', () => {
  expect(resultadosBusca(pac, 'autocad zzz', [], undefined, ctx)).toEqual([]);
  expect(resultadosBusca(pac, 'gancho', [], undefined, ctx).map(x => x.id)).toEqual(['pac']);
});

test('filtros: só decisões, só notas, dentro de um lugar e o que mudou esta semana, mesmo sem palavras', () => {
  const ids = (f: Parameters<typeof resultadosBusca>[3], q = ''): string[] => resultadosBusca(pac, q, [], f, ctx).map(x => x.a?.id ?? x.id);
  // Sem palavras: as vigentes mais novas primeiro, a substituída por último.
  expect(ids({ tipo: 'decisoes', em: null, semana: false })).toEqual(['a2', 'a3', 'a1']);
  expect(ids({ tipo: 'notas', em: null, semana: false }, 'sala')).toEqual(['pac/visao']);
  expect(ids({ tipo: 'tudo', em: 'coletivo', semana: false }, 'autocad')).toEqual([]);
  expect(ids({ tipo: 'tudo', em: null, semana: true })).toEqual(['a2', 'a3', 'pac', 'coletivo']);
});

test('o motor do agente completa as notas pelo radical; o que veio só pelo sentido fica de fora', () => {
  const base2: Base = { ...pac, entidades: { ...pac.entidades, mae: ent('mae', 'nota', 'Mãe', { conteudo: '# Mãe\nLigar no domingo.' }) } };
  const agente = [
    { entidade: 'pac/visao', secao: 'Entregas', trecho: '## Entregas\n- Layout As Is em PDF.' },
    { entidade: 'mae', secao: 'Mãe', trecho: 'Ligar no domingo.' },
    { entidade: 'sumiu', secao: '', trecho: 'entregue' }
  ];
  // "entregue" não está em "Entregas": o ranking local não acha, o radical "entreg" acha.
  expect(resultadosBusca(base2, 'entregue', [], undefined, ctx)).toEqual([]);
  const r = resultadosBusca(base2, 'entregue', [], undefined, { ...ctx, agente });
  expect(r).toEqual([{ id: 'pac/visao', grupo: grupoNotas(), secao: 'Entregas', trecho: 'Layout As Is em PDF.' }]);
});

test('as notas que o ranking local acha vêm antes das do agente, e a seção igual ao título some', () => {
  const agente = [{ entidade: 'pac/visao', secao: 'Visão geral', trecho: 'Intro solta.' }];
  const r = resultadosBusca(pac, 'sala', [], undefined, { ...ctx, agente });
  expect(r.filter(x => x.grupo === grupoNotas())).toEqual([{ id: 'pac/visao', grupo: grupoNotas(), secao: 'Onde fica o autocad-mcp', trecho: 'Roda no PC da sala, com o AutoCAD 2027 aberto.' }]);
  const so = resultadosBusca(pac, 'solta', [], undefined, { ...ctx, agente: [{ entidade: 'pac/visao', secao: 'Visão geral', trecho: 'Intro solta.' }] });
  expect(so.filter(x => x.grupo === grupoNotas())).toEqual([{ id: 'pac/visao', grupo: grupoNotas(), trecho: 'Intro solta.' }]);
});
