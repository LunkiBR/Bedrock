// "Copiar diagnóstico" (Configurações > Sobre): o principal monta o texto, copia e devolve só se deu certo; o texto não passa pela tela.
import { z } from 'zod';

export const ResultadoDiagnostico = z.object({ ok: z.boolean() });
export type ResultadoDiagnostico = z.infer<typeof ResultadoDiagnostico>;
