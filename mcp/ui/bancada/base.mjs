// Base sintética da bancada: o formato da pasta real do Bedrock (entidades.json, estado, notas .md), sem dado pessoal.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const AGORA = '2026-12-09T14:20:00.000Z';

const ent = (id, tipo, titulo, extra = {}) => ({ id, tipo, titulo, filhos: [], itens: [], criadaEm: AGORA, mudouEm: AGORA, ...extra });

const ENTIDADES = {
  versao: 1,
  raizFrentes: ['academico', 'produtos', 'negocios', 'pessoas'],
  raizProjetos: [],
  entidades: {
    entrada: ent('entrada', 'frente', 'Entrada', { cor: 'azul', caminho: 'Entrada' }),
    academico: ent('academico', 'frente', 'Acadêmico', { cor: 'ocre', filhos: ['layout-fabrica'], caminho: 'Acadêmico' }),
    'layout-fabrica': ent('layout-fabrica', 'projeto', 'Layout da Fábrica', {
      cor: 'agua',
      casa: 'academico',
      filhos: ['layout-fabrica/memorial', 'layout-fabrica/memorial-v1', 'pessoas/ana'],
      itens: [
        ['conflito', 'O AS IS parte da planta de 2024 ou da planta revisada de 2025?'],
        ['incerto', 'As folhas finais podem sair sem o carimbo da universidade.'],
      ],
      apelidos: ['Layout', 'Projeto de layout', 'Fábrica'],
      caminho: 'Acadêmico/Layout da Fábrica',
    }),
    'layout-fabrica/memorial': ent('layout-fabrica/memorial', 'nota', 'Memorial descritivo', { casa: 'layout-fabrica', arquivo: 'Memorial descritivo.md', caminho: 'Acadêmico/Layout da Fábrica/Memorial descritivo.md' }),
    'layout-fabrica/memorial-v1': ent('layout-fabrica/memorial-v1', 'nota', 'Memorial v1', { casa: 'layout-fabrica', arquivo: 'Memorial v1.md', caminho: 'Acadêmico/Layout da Fábrica/Memorial v1.md' }),
    produtos: ent('produtos', 'frente', 'Produtos & Experimentos', { cor: 'azul', filhos: ['atlas', 'farol'], caminho: 'Produtos & Experimentos' }),
    atlas: ent('atlas', 'projeto', 'Atlas', {
      cor: 'anil',
      casa: 'produtos',
      filhos: ['atlas/arquitetura', 'pessoas/ana', 'pessoas/pedro-alves'],
      itens: [['incerto', 'Definir o orçamento mensal do servidor do Atlas.']],
      apelidos: ['Projeto Atlas', 'Sistema Atlas'],
      caminho: 'Produtos & Experimentos/Atlas',
    }),
    'atlas/arquitetura': ent('atlas/arquitetura', 'nota', 'Arquitetura', { casa: 'atlas', arquivo: 'Arquitetura.md', caminho: 'Produtos & Experimentos/Atlas/Arquitetura.md' }),
    farol: ent('farol', 'projeto', 'Farol', { cor: 'ferrugem', casa: 'produtos', caminho: 'Produtos & Experimentos/Farol' }),
    negocios: ent('negocios', 'frente', 'Negócios & Clientes', { cor: 'pinho', filhos: ['clinica-sol'], caminho: 'Negócios & Clientes' }),
    'clinica-sol': ent('clinica-sol', 'projeto', 'Clínica Sol', { cor: 'musgo', casa: 'negocios', filhos: ['clinica-sol/proposta'], caminho: 'Negócios & Clientes/Clínica Sol' }),
    'clinica-sol/proposta': ent('clinica-sol/proposta', 'nota', 'Proposta comercial', { casa: 'clinica-sol', arquivo: 'Proposta comercial.md', caminho: 'Negócios & Clientes/Clínica Sol/Proposta comercial.md' }),
    pessoas: ent('pessoas', 'frente', 'Pessoas', { cor: 'ameixa', filhos: ['pessoas/ana', 'pessoas/pedro-alves', 'pessoas/pedro-silva'], caminho: 'Pessoas' }),
    'pessoas/ana': ent('pessoas/ana', 'pessoa', 'Ana Costa', {
      casa: 'pessoas', arquivo: 'Ana Costa.md', apelidos: ['Ana'], papeis: { atlas: 'Líder técnica', 'layout-fabrica': 'Colega de grupo' }, caminho: 'Pessoas/Ana Costa.md',
    }),
    'pessoas/pedro-alves': ent('pessoas/pedro-alves', 'pessoa', 'Pedro Alves Mendes', {
      casa: 'pessoas', arquivo: 'Pedro Alves Mendes.md', apelidos: ['Pedro Alves', 'PA'], papeis: { atlas: 'Backend' }, caminho: 'Pessoas/Pedro Alves Mendes.md',
    }),
    'pessoas/pedro-silva': ent('pessoas/pedro-silva', 'pessoa', 'Pedro Silva Rocha', {
      casa: 'pessoas', arquivo: 'Pedro Silva Rocha.md', apelidos: ['Pedro Silva'], caminho: 'Pessoas/Pedro Silva Rocha.md',
    }),
  },
};

const estado = (projeto, titulo, extra) => ({
  versao: 1, projeto, titulo, apelidos: [projeto], frentes: [], atualizado: '2026-12-08', resumo: '',
  agora: [], decisoes: [], emAberto: [], ligadoA: [], indice: { notas: [], fontes: [], prs: [] }, livre: '', ...extra,
});
const item = (id, tipo, texto, data, quemDisse = 'Marina') => ({ id, tipo, texto, quemDisse, firmeza: tipo === 'decisao' ? 'decidido' : 'dito', origem: 'lido', data, validaAte: null });

const ESTADOS = {
  'layout-fabrica': estado('layout-fabrica', 'Layout da Fábrica', {
    resumo: 'Projeto de layout de uma fábrica-escola: AS IS, TO BE e memorial em folhas técnicas.',
    decisoes: [
      item('layout-dec-base', 'decisao', 'Base do TO BE = Fábrica Reconfigurável, adaptada ao novo AS IS.', '2026-11-28'),
      item('layout-dec-folhas', 'decisao', 'As folhas saem em A3 com legenda em português e escala 1:100.', '2026-11-30'),
    ],
    agora: [item('layout-fato-grupo', 'fato', 'O grupo entrega o memorial e as folhas juntos, em PDF único.', '2026-12-02', 'Ana Costa')],
    emAberto: [item('layout-ab-a3', 'intencao', 'Confirmar com a professora se o memorial vai em A3 ou A4.', '2026-12-03')],
  }),
  atlas: estado('atlas', 'Atlas', {
    resumo: 'O Atlas usa filas locais e SQLite FTS5.',
    agora: [item('atlas-fato-workers', 'fato', 'O Atlas roda com 2 workers ativos.', '2026-12-01', 'Ana Costa')],
    emAberto: [item('atlas-ab-api', 'intencao', 'Alinhar o contrato da API com Pedro na quinta-feira.', '2026-12-05', 'Ana Costa')],
  }),
};

const nota = (fm, corpo) => `---\n${Object.entries(fm).map(([k, v]) => `${k}: ${Array.isArray(v) ? `[${v.join(', ')}]` : v}`).join('\n')}\n---\n${corpo}`;

const NOTAS = {
  'Acadêmico/Layout da Fábrica/Memorial descritivo.md': nota(
    { id: 'layout-fabrica/memorial', tipo: 'nota', entidade: 'layout-fabrica', vigencia: 'vigente', atualizado: '2026-12-08', resumo: 'Memorial do layout: premissas, setores, máquinas e o que muda do AS IS para o TO BE.' },
    `# Memorial descritivo

## Hoje
O TO BE parte das **Estações de aprendizagem por competência** (v32), com 24 lugares e 10 setores.
A comparação com o AS IS fica na tabela de máquinas; a revisão final é com [[Ana Costa]].

## Decisões
- Manter 6 máquinas, retirar 13 e comprar 7.
- A circulação principal passa a 1,5 m, como pede a norma de acessibilidade.
- Cada setor ganha um quadro de ferramentas próprio.

## Máquinas
| Setor | AS IS | TO BE |
| --- | --- | --- |
| Usinagem | 5 | 3 |
| Montagem | 4 | 6 |
| Inspeção | 2 | 2 |

## Pendências
1. Medir de novo a sala 05 antes de fechar a planta.
2. Conferir a legenda das folhas com o modelo da disciplina.
`,
  ),
  'Acadêmico/Layout da Fábrica/Memorial v1.md': nota(
    { id: 'layout-fabrica/memorial-v1', tipo: 'nota', entidade: 'layout-fabrica', vigencia: 'substituida', substituida_por: 'layout-fabrica/memorial', atualizado: '2026-12-01', resumo: 'Primeira versão do memorial, com a Fábrica Reconfigurável como base.' },
    `> [!warning] Substituída por [[Memorial descritivo]] em 2026-12-01.

# Memorial v1

## Hoje
A base do TO BE era a Fábrica Reconfigurável, com 18 lugares e 8 setores.
`,
  ),
  'Produtos & Experimentos/Atlas/Arquitetura.md': nota(
    { id: 'atlas/arquitetura', tipo: 'nota', entidade: 'atlas', vigencia: 'vigente', atualizado: '2026-12-06', resumo: 'Decisões técnicas do motor do Atlas.' },
    `# Arquitetura

## Hoje
O motor usa SQLite FTS5 e a fila local Cristal-101, com 2 workers.

## Decisões
- Nada de serviço externo de busca: tudo roda na máquina.
- O índice é refeito por arquivo, nunca inteiro.

## Pendências
Confirmar a revisão do esquema com Pedro antes do lançamento.
`,
  ),
  'Negócios & Clientes/Clínica Sol/Proposta comercial.md': nota(
    { id: 'clinica-sol/proposta', tipo: 'nota', entidade: 'clinica-sol', vigencia: 'vigente', atualizado: '2026-11-20', resumo: 'Proposta de agenda online para a Clínica Sol.' },
    `# Proposta comercial

## Hoje
Agenda online com lembrete por mensagem, em três meses de piloto.
`,
  ),
  'Pessoas/Ana Costa.md': nota({ id: 'pessoas/ana', tipo: 'pessoa', vigencia: 'vigente', atualizado: '2026-12-01', apelidos: ['Ana'] }, '# Ana Costa\n\n## Hoje\n- Líder técnica do [[Atlas]] e colega de grupo no [[Layout da Fábrica]].\n'),
  'Pessoas/Pedro Alves Mendes.md': nota({ id: 'pessoas/pedro-alves', tipo: 'pessoa', vigencia: 'vigente', atualizado: '2026-12-01', apelidos: ['Pedro Alves', 'PA'] }, '# Pedro Alves Mendes\n\n## Hoje\n- Engenheiro backend no Atlas.\n'),
  'Pessoas/Pedro Silva Rocha.md': nota({ id: 'pessoas/pedro-silva', tipo: 'pessoa', vigencia: 'vigente', atualizado: '2026-12-01', apelidos: ['Pedro Silva'] }, '# Pedro Silva Rocha\n\n## Hoje\n- Design partner convidado.\n'),
};

export function montarBase(pasta) {
  const gravar = (rel, txt) => {
    const abs = join(pasta, rel);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, txt, 'utf8');
  };
  for (const e of Object.values(ENTIDADES.entidades)) mkdirSync(join(pasta, e.caminho.endsWith('.md') ? dirname(e.caminho) : e.caminho), { recursive: true });
  gravar('.bedrock/entidades.json', JSON.stringify(ENTIDADES, null, 2));
  for (const [id, j] of Object.entries(ESTADOS)) gravar(`.bedrock/estado/${id}.json`, JSON.stringify(j, null, 2));
  for (const [rel, txt] of Object.entries(NOTAS)) gravar(rel, txt);
}
