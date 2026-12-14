// O estado de um projeto em JSON, no lugar do ESTADO-ATUAL.md e do INDEX.md.
// Um arquivo por projeto em <pasta do Bedrock>/.bedrock/estado/<id>.json (sem subpastas: "a/b" vira a-b.json, nomeArquivo em
// estado/index.ts), lido por script sem abrir o app nem varrer notas.
// As partes seguem o container do modelo de conhecimento (design/modelo-de-conhecimento.md, seção 3).
import { z } from 'zod';

const Id = z.string().min(1).max(200).regex(/^[a-z0-9][a-z0-9/_.-]*$/, 'id em minúsculas, sem espaço');
const Dia = z.iso.date();

export const Afirmacao = z.object({
  id: Id,
  tipo: z.enum(['fato', 'decisao', 'intencao', 'preferencia', 'opiniao']),
  texto: z.string().min(1).max(2000),
  quemDisse: z.string().max(200),
  firmeza: z.enum(['dito', 'decidido', 'executado']),
  // lido: está escrito na fonte; inferido: o porteiro deduziu, e só então tem confiança.
  origem: z.enum(['lido', 'inferido']),
  confianca: z.enum(['alta', 'media', 'baixa']).optional(),
  data: Dia,
  // null enquanto vale; fechada quando outra afirmação a substitui.
  validaAte: Dia.nullable().default(null),
  substitui: Id.optional(),
  // Caminho relativo à pasta do Bedrock e, se houver, o id do bloco (^id) dentro da nota.
  fonte: z.object({ caminho: z.string().max(400), bloco: z.string().max(80).optional() }).optional(),
  // Marcas do Porteiro (mcp/porteiro.mjs): a anotação longa que ele desmembrou em afirmações, quem fechou esta e onde
  // ela virou tópico. Ficam no contrato para uma regravação pelo app não apagá-las e o Porteiro não desmembrar de novo.
  desmembradaEm: z.array(Id).optional(),
  fechadoPor: Id.optional(),
  nota: z.object({ caminho: z.string().max(400), secao: z.string().max(200) }).optional()
});
export type Afirmacao = z.infer<typeof Afirmacao>;

export const Ligacao = z.object({
  para: Id,
  tipo: z.enum(['parte de', 'é um', 'usa', 'para', 'substitui', 'relacionado', 'aplica']),
  rotulo: z.string().max(200),
  nuance: z.string().max(400).optional()
});

const ItemIndice = z.object({
  id: Id,
  titulo: z.string().max(300),
  caminho: z.string().max(400),
  facetas: z.record(z.string(), z.array(z.string())).default({}),
  atualizado: Dia.optional()
});

export const EstadoProjeto = z.object({
  versao: z.literal(1),
  projeto: Id,
  titulo: z.string().max(200),
  apelidos: z.array(z.string().max(100)).default([]),
  frentes: z.array(Id).default([]),
  etapa: z.string().max(60).optional(),
  atualizado: Dia,
  // 1. Como está agora: a síntese em poucas frases e as afirmações vigentes que a sustentam.
  resumo: z.string().max(4000),
  agora: z.array(Afirmacao).default([]),
  // 2. Decisões vigentes, cada uma com o que substituiu (campo substitui).
  decisoes: z.array(Afirmacao).default([]),
  // 3. Em aberto: intenções e próximos passos não executados.
  emAberto: z.array(Afirmacao).default([]),
  // 4. Ligado a: pessoas, organizações, técnicas, ferramentas, repositórios.
  ligadoA: z.array(Ligacao).default([]),
  // 5. Índice: o que era o INDEX.md, entregue como títulos.
  indice: z.object({
    notas: z.array(ItemIndice).default([]),
    fontes: z.array(ItemIndice).default([]),
    prs: z.array(ItemIndice).default([])
  }).default({ notas: [], fontes: [], prs: [] }),
  // 6. Espaço livre do dono, só se couber no orçamento.
  livre: z.string().max(20_000).default('')
});
export type EstadoProjeto = z.infer<typeof EstadoProjeto>;

// Uma linha de <pasta>/.bedrock/linha/<id>.jsonl: a linha do tempo da entidade, que substitui o capturas.md.
export const PassoLinha = z.object({
  data: Dia,
  texto: z.string().min(1).max(4000),
  quemDisse: z.string().max(200),
  fonte: z.object({ caminho: z.string().max(400), bloco: z.string().max(80).optional() }).optional()
});
export type PassoLinha = z.infer<typeof PassoLinha>;

// <pasta>/.bedrock/entidades.json, como o armazém (Registro em base.ts) e a migração gravam: entidades indexadas por id.
// Aqui só o que a leitura do estado usa; o resto (raízes, filhos, escopo, facetas, cor, ícone) passa sem ser olhado.
export const EntidadeRegistrada = z.looseObject({
  id: Id,
  tipo: z.string().min(1).max(40),
  titulo: z.string().max(300),
  // Falta na Entrada e em entidades antigas.
  caminho: z.string().max(2000).optional(),
  apelidos: z.array(z.string().max(100)).default([])
});
export type EntidadeRegistrada = z.infer<typeof EntidadeRegistrada>;

export const RegistroEntidades = z.looseObject({
  versao: z.literal(1),
  entidades: z.record(z.string(), EntidadeRegistrada)
});
export type RegistroEntidades = z.infer<typeof RegistroEntidades>;
