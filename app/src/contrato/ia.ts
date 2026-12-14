// O modelo de IA do Porteiro: a pessoa escolhe o provedor e cola a chave; o modelo é o mais barato do provedor que faz o trabalho.
// A chave não é presa a um modelo (só um projeto da OpenAI pode limitar quais usa), então não há o que escolher além do provedor.
// O Porteiro (mcp/porteiro.mjs) lê o provedor em ~/.config/bedrock/porteiro.json e tem a mesma lista de modelos.
import { z } from 'zod';

export const Provedor = z.enum(['anthropic', 'openai', 'gemini']);
export type Provedor = z.infer<typeof Provedor>;

export interface ModeloIa {
  id: string;
  nome: string;
  // Dólares por milhão de tokens.
  entrada: number;
  saida: number;
}

export interface InfoProvedor {
  nome: string;
  // Com o artigo certo: "A Anthropic recusou", "a chave da Anthropic", "enviada à Anthropic".
  oNome: string;
  doNome: string;
  aoNome: string;
  // Só o Claude Haiku 5.5 passou pela avaliação do Porteiro no PAC.
  modelo: ModeloIa;
  chave: RegExp;
  exemploChave: string;
  // Onde a pessoa cria a chave.
  painel: string;
}

export const PROVEDORES: Record<Provedor, InfoProvedor> = {
  anthropic: {
    nome: 'Anthropic', oNome: 'A Anthropic', doNome: 'da Anthropic', aoNome: 'à Anthropic',
    modelo: { id: 'claude-haiku-5-5', nome: 'Claude Haiku 5.5', entrada: 0.1, saida: 0.5 },
    chave: /^sk-ant-(?!admin)[A-Za-z0-9_-]{20,300}$/,
    exemploChave: 'sk-ant-…',
    painel: 'https://platform.claude.com/settings/keys'
  },
  openai: {
    nome: 'OpenAI', oNome: 'A OpenAI', doNome: 'da OpenAI', aoNome: 'à OpenAI',
    modelo: { id: 'gpt-5-nano', nome: 'GPT-5 nano', entrada: 0.05, saida: 0.4 },
    chave: /^sk-(?!admin|ant-)[A-Za-z0-9_-]{20,300}$/,
    exemploChave: 'sk-proj-…',
    painel: 'https://platform.openai.com/api-keys'
  },
  gemini: {
    nome: 'Google Gemini', oNome: 'O Google', doNome: 'do Google', aoNome: 'ao Google',
    // O 2.5 Flash-Lite era o mais barato, mas o Google o desligou na API em 2026.
    modelo: { id: 'gemini-3.1-flash-lite', nome: 'Gemini 3.1 Flash-Lite', entrada: 0.25, saida: 1.5 },
    chave: /^AIza[A-Za-z0-9_-]{35}$/,
    exemploChave: 'AIza…',
    painel: 'https://aistudio.google.com/apikey'
  }
};

// Tokens médios por anotação, medidos na rodada do Porteiro no PAC (10/12/2026): 54.462 de entrada e 60.636 de saída em 27 anotações.
const POR_ANOTACAO = { entrada: 2017, saida: 2246 };
export const custoPorAnotacao = (m: ModeloIa): number => (POR_ANOTACAO.entrada * m.entrada + POR_ANOTACAO.saida * m.saida) / 1e6;

const Chave = z.string().trim().max(400).nullable();
const formatoOk = (e: { provedor: Provedor; chave: string | null }): boolean => e.chave === null || PROVEDORES[e.provedor].chave.test(e.chave);
const ERRO_CHAVE = { message: 'Cole a chave inteira, como ela aparece no site do provedor.', path: ['chave'] };

// Uma chave nova (string) ou manter a guardada (null). Conferida pelo formato do provedor antes de sair do principal.
export const SalvarIa = z.object({ provedor: Provedor, chave: Chave }).refine(formatoOk, ERRO_CHAVE);
export type SalvarIa = z.infer<typeof SalvarIa>;
export const TestarIa = SalvarIa;
export type TestarIa = SalvarIa;

export interface EstadoIa {
  // O cofre da chave é o DPAPI do Windows; em outro sistema a seção só explica.
  disponivel: boolean;
  provedor: Provedor;
  // Para quais provedores há uma chave guardada. A chave em si nunca chega à tela.
  chaves: Record<Provedor, boolean>;
}
