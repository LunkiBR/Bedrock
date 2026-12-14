// O que a tela Pendências recebe do principal: o que falta decidir, perguntar ou esperar em cada projeto, vindo dos "em aberto"
// vigentes de .bedrock/estado/. A regra de agrupar é a mesma do MCP (mcp/pendencias.mjs), por isso as duas telas dizem o mesmo.
import { z } from 'zod';

export const GRUPOS_PENDENCIA = ['semana', 'aguardando', 'sem-prazo'] as const;

export const Pendencia = z.object({
  // O id da afirmação (ler("<id>") no MCP) e o do projeto onde ela mora.
  id: z.string(),
  projeto: z.string(),
  // O título curto (a primeira frase) e o texto inteiro.
  titulo: z.string(),
  texto: z.string(),
  // O dia em que foi registrada e quem registrou, como está no estado ("Mari", "agente").
  data: z.string(),
  quemDisse: z.string(),
  // incerto quando o agente deduziu e não tem certeza; o resto é seguro.
  estado: z.enum(['firme', 'incerto']),
  grupo: z.enum(GRUPOS_PENDENCIA),
  // O prazo que o texto diz (yyyy-mm-dd) e se já passou; vazio sem prazo.
  prazo: z.string(),
  atrasada: z.boolean(),
  // De quem se espera resposta: pessoas do Bedrock citadas no texto e se o texto diz "aguardando".
  com: z.array(z.object({ id: z.string(), titulo: z.string() })),
  espera: z.boolean(),
  // A nota de onde a afirmação veio, quando existe no Bedrock.
  nota: z.string().optional()
});
export type Pendencia = z.infer<typeof Pendencia>;

// `itens` já na ordem de cada grupo (semana pelo prazo, aguardando por quem espera há mais tempo, sem prazo pelo mais novo); `hoje` é o dia local.
export const ListaPendencias = z.object({ hoje: z.string(), itens: z.array(Pendencia) });
export type ListaPendencias = z.infer<typeof ListaPendencias>;
