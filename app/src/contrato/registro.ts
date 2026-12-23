// O que o app lembra além da base: o histórico de cada entidade e os avisos para o usuário.
import { z } from 'zod';

// Um passo do histórico de uma entidade, lido de historico.jsonl. `campos` diz o que mudou num passo "mudou".
export const PassoHistorico = z.object({
  quando: z.iso.datetime(),
  rotulo: z.string(),
  acao: z.enum(['criou', 'mudou', 'apagou', 'fonte']),
  campos: z.array(z.string())
});
export type PassoHistorico = z.infer<typeof PassoHistorico>;

// Quem mudou: você pela interface, a pasta (Explorador, Obsidian, outro programa) ou o agente pelo MCP.
export const Quem = z.enum(['voce', 'pasta', 'agente']);
export type Quem = z.infer<typeof Quem>;

// Uma linha de .bedrock/atividade.jsonl: o MCP acrescenta uma a cada escrita do agente (mcp/atividade.mjs); o app só lê.
// tipo: decisao, fato, em_aberto, nota, estrutura ou revisao; fica aberto para o MCP poder contar mais.
export const LinhaAtividade = z.object({
  quando: z.iso.datetime({ offset: true }),
  ferramenta: z.string().max(40),
  entidade: z.string().max(200).nullable(),
  titulo: z.string().max(300).nullable().optional(),
  tipo: z.string().max(40),
  resumo: z.string().max(400),
  substituiu: z.string().max(400).optional(),
  origem: z.string().max(100).optional()
});
export type LinhaAtividade = z.infer<typeof LinhaAtividade>;

// Uma mudança para a faixa "Desde ontem": em qual entidade, quando, quem, o tipo (o ícone) e uma linha.
export const Evento = z.object({
  entidade: z.string(),
  quando: z.iso.datetime(),
  quem: Quem,
  tipo: z.string(),
  resumo: z.string(),
  substituiu: z.string().optional()
});
export type Evento = z.infer<typeof Evento>;

// O que chegou por fora numa leitura da pasta: as entidades que mudaram e de quem veio.
export const Chegada = z.object({ ids: z.array(z.string()), origem: z.enum(['agente', 'pasta']) });
export type Chegada = z.infer<typeof Chegada>;

// Um aviso dentro do app: uma fonte que terminou de ler ou falhou, um vault importado, uma versão nova do app, o que um agente gravou
// e o que a nuvem pede (uma escolha, uma chave nova).
export const Notificacao = z.object({
  id: z.string(),
  quando: z.iso.datetime(),
  tipo: z.enum(['fonte', 'importacao', 'agente', 'atualizacao', 'nuvem']),
  titulo: z.string().max(300),
  detalhe: z.string().max(2000).optional(),
  entidade: z.string().max(200).optional(),
  erro: z.boolean().optional(),
  lida: z.boolean()
});
export type Notificacao = z.infer<typeof Notificacao>;
export type NovaNotificacao = Omit<Notificacao, 'id' | 'quando' | 'lida'>;
