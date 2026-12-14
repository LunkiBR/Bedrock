// O contrato entre o processo principal (dono dos dados) e a interface.
// Tudo que cruza o IPC passa por estes esquemas; quando o servidor do VPS existir, ele fala o mesmo contrato.
import { z } from 'zod';

export const ESTADOS = ['firme', 'incerto', 'conflito', 'entregue'] as const;
export const Estado = z.enum(ESTADOS);
export type Estado = z.infer<typeof Estado>;

export const HUE = { azul: 245, anil: 270, roxo: 300, ameixa: 330, vinho: 355, ferrugem: 30, ocre: 70, musgo: 135, pinho: 165, agua: 200 } as const;
export const Cor = z.enum(Object.keys(HUE) as [keyof typeof HUE, ...(keyof typeof HUE)[]]);
export type Cor = z.infer<typeof Cor>;

export const TipoEntidade = z.enum(['frente', 'projeto', 'nota', 'pessoa']);
export type TipoEntidade = z.infer<typeof TipoEntidade>;

const Id = z.string().min(1).max(200).regex(/^[a-z0-9][a-z0-9/_.-]*$/, 'id em minúsculas, sem espaço');
const Data = z.iso.datetime();

export const Entidade = z.object({
  id: Id,
  tipo: TipoEntidade,
  titulo: z.string().min(1).max(200),
  frase: z.string().max(400).optional(),
  // Chave da peça isométrica (frente e projeto) e a cor dela.
  icone: z.string().max(60).optional(),
  cor: Cor.optional(),
  filhos: z.array(Id).default([]),
  // Onde a entidade mora; em outro lugar ela aparece como atalho. 'projetos' é a raiz de Projetos.
  casa: z.string().max(200).optional(),
  itens: z.array(z.tuple([Estado, z.string().max(300)])).default([]),
  conta: z.string().max(60).optional(),
  atividade: z.enum(['hoje', 'semana', 'parado']).optional(),
  hierarquia: z.boolean().optional(),
  chefe: Id.optional(),
  arquivo: z.string().max(200).optional(),
  // Markdown da nota (nota e pessoa).
  conteudo: z.string().max(2_000_000).optional(),
  repo: z.string().max(200).optional(),
  // Do registro da pasta (.bedrock/entidades.json): outros nomes, identidades equivalentes (sameAs), papéis por escopo e facetas.
  apelidos: z.array(z.string().max(100)).optional(),
  sameAs: z.array(z.string().max(200)).optional(),
  papeis: z.record(z.string(), z.string().max(160)).optional(),
  escopo: z.string().max(4000).optional(),
  facetas: z.record(z.string(), z.array(z.string().max(200))).optional(),
  criadaEm: Data,
  mudouEm: Data
});
export type Entidade = z.infer<typeof Entidade>;

export const MetodoLeitura = z.enum(['camada-de-texto', 'docling', 'texto']);
export const Fonte = z.object({
  id: Id,
  nome: z.string().max(300),
  mime: z.string().max(100),
  hash: z.string().regex(/^[a-f0-9]{64}$/),
  bytes: z.number().int().nonnegative(),
  criadaEm: Data,
  entidade: Id.optional(),
  estado: z.enum(['lendo', 'pronta', 'falhou']),
  // Andamento da leitura, para a interface (página atual de quantas).
  andamento: z.object({ feitas: z.number().int(), total: z.number().int() }).optional(),
  paginas: z.number().int().nonnegative().default(0),
  metodo: z.array(MetodoLeitura).default([]),
  texto: z.string().max(20_000_000).default(''),
  segredosRemovidos: z.number().int().nonnegative().default(0),
  erro: z.string().max(2000).optional()
});
export type Fonte = z.infer<typeof Fonte>;

export const Base = z.object({
  versao: z.literal(1),
  raizFrentes: z.array(Id),
  raizProjetos: z.array(Id),
  entidades: z.record(z.string(), Entidade),
  fontes: z.record(z.string(), Fonte).default({})
});
export type Base = z.infer<typeof Base>;

// O registro da pasta do Bedrock (.bedrock/entidades.json): a base sem o texto das notas, que mora nos .md,
// e com o caminho de cada entidade relativo à pasta (separado por /). As fontes ficam em .bedrock/fontes/<hash>.json.
export const EntidadeGuardada = Entidade.omit({ conteudo: true }).extend({ caminho: z.string().max(2000).optional() });
export type EntidadeGuardada = z.infer<typeof EntidadeGuardada>;
export const Registro = z.object({
  versao: z.literal(1),
  raizFrentes: z.array(Id),
  raizProjetos: z.array(Id),
  entidades: z.record(z.string(), EntidadeGuardada)
});
export type Registro = z.infer<typeof Registro>;

// Uma mudança: as entidades tocadas no estado novo (null apaga) e as raízes, se mudaram.
// O principal guarda o inverso de cada mudança no histórico; desfazer é aplicar o inverso.
export const Mudanca = z.object({
  entidades: z.record(z.string(), Entidade.nullable()).default({}),
  raizFrentes: z.array(Id).optional(),
  raizProjetos: z.array(Id).optional(),
  rotulo: z.string().max(200)
});
export type Mudanca = z.infer<typeof Mudanca>;
export type MudancaEntrada = z.input<typeof Mudanca>;

export const Ajustes = z.object({
  // sistema acompanha o claro ou escuro do Windows; abissal é o escuro, rasa o claro.
  tema: z.enum(['sistema', 'abissal', 'rasa']).default('sistema'),
  // Idioma da interface: sistema segue o do sistema operacional (português se começar por pt, senão inglês).
  idioma: z.enum(['sistema', 'pt', 'en']).default('sistema'),
  corpo: z.number().int().min(14).max(22).default(16),
  // Entrelinha do texto (o painel Leitura); 1,6 é o padrão do protótipo.
  entrelinha: z.number().min(1.4).max(1.9).default(1.6),
  // Endereço do leitor de documentos (Granite-Docling), no PC ou no VPS. Vazio: só a camada de texto dos PDFs.
  leitorUrl: z.union([z.literal(''), z.url({ protocol: /^https?$/ })]).default(''),
  sessoesLendo: z.boolean().default(true),
  // Um cartão no chat do Claude a cada escrita do agente. Mora em ~/.config/bedrock/chat.json, onde o MCP lê (main/chat.ts).
  cartoesEscrita: z.boolean().default(false),
  // Receber também as versões beta (a cada push na main); desligado, só as estáveis (por tag). Lido por main/atualizacao.ts.
  receberBeta: z.boolean().default(false),
  // A pasta do Bedrock. Vazio: %USERPROFILE%\Bedrock. Só o principal troca (pelo seletor de pastas).
  pasta: z.string().max(1000).default('')
});
export type Ajustes = z.infer<typeof Ajustes>;

export const ResultadoMudanca = z.object({ base: Base, desfazer: z.string() });
export type ResultadoMudanca = z.infer<typeof ResultadoMudanca>;
