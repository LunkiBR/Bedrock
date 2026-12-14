// Contrato da camada de feedback: tipos, validacao da entrada e formato exato do JSON enviado (sempre com opt-in de diagnostico).
import { z } from 'zod';

export const TipoFeedback = z.enum(['bug', 'ideia', 'outro']);
export type TipoFeedback = z.infer<typeof TipoFeedback>;

export const EnvioFeedback = z.object({
  tipo: TipoFeedback,
  mensagem: z.string().trim().min(5, 'Escreva pelo menos 5 caracteres.').max(4000),
  contato: z.string().trim().max(200).optional(),
  incluirDiagnostico: z.boolean()
});
export type EnvioFeedback = z.infer<typeof EnvioFeedback>;

export const PayloadFeedback = z.object({
  tipo: TipoFeedback,
  mensagem: z.string().min(5).max(4000),
  contato: z.string().max(200).optional(),
  app: z.string().max(40),
  sistema: z.string().max(120),
  idioma: z.string().max(10),
  tema: z.string().max(20),
  canal: z.string().max(20),
  diagnostico: z.string().max(12000).optional()
});
export type PayloadFeedback = z.infer<typeof PayloadFeedback>;

export const EstadoFeedback = z.object({
  disponivel: z.boolean(),
  destino: z.string().nullable()
});
export type EstadoFeedback = z.infer<typeof EstadoFeedback>;

export const ResultadoFeedback = z.object({
  ok: z.boolean(),
  id: z.string().optional(),
  erro: z.string().optional()
});
export type ResultadoFeedback = z.infer<typeof ResultadoFeedback>;

