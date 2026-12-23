// O que a busca (Ctrl K) recebe do principal: as decisões e pendências dos estados (.bedrock/estado/) e o que o motor do agente achou.
import { z } from 'zod';

// Uma decisão, pendência ou fato do estado de um projeto. Substituída quando outra a trocou (validaAte); `trocadaPor` é o texto da nova.
export const AfirmacaoBusca = z.object({
  id: z.string(),
  entidade: z.string(),
  tipo: z.enum(['decisao', 'em_aberto', 'fato']),
  texto: z.string(),
  data: z.string(),
  quemDisse: z.string(),
  substituida: z.boolean(),
  trocadaPor: z.string().optional()
});
export type AfirmacaoBusca = z.infer<typeof AfirmacaoBusca>;

// Uma seção de nota que o motor do agente (FTS5 com radicais e embeddings) achou, já com o id da entidade do app.
export const AchadoAgente = z.object({ entidade: z.string(), secao: z.string(), trecho: z.string() });
export type AchadoAgente = z.infer<typeof AchadoAgente>;

export const Pergunta = z.string().max(500);
