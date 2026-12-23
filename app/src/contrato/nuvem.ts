// O Bedrock na nuvem, opcional: o servidor é da pessoa (nuvem/), e o app liga, mostra como está, dá e corta acessos
// e mostra o que chegou. O servidor responde em /sincronia e /painel; aqui está o que cruza o IPC.
import { z } from 'zod';

// Por que a última sincronia parou (os códigos são os de nuvem/cliente.mjs).
export const CodigoNuvem = z.enum(['sem_rede', 'token', 'apagar_muito', 'pasta', 'endereco', 'nuvem', 'falhou']);
export type CodigoNuvem = z.infer<typeof CodigoNuvem>;

export interface EstadoNuvem {
  ligada: boolean;
  endereco: string | null;
  // A última rodada que deu certo (null: nenhuma ainda) e, se a mais nova falhou, por quê.
  emDia: string | null;
  erro: { codigo: CodigoNuvem; texto: string; somem?: { n: number; aqui: boolean } } | null;
  // Os arquivos que ficam só neste computador, pelo nome, pelo tamanho ou por estarem quebrados.
  fora: string[];
  // Quantos lugares mudaram nos dois lados e esperam a escolha.
  conflitos: number;
}

// O endereço como a pessoa digita vira a origem que o cliente usa. Só https, ou o próprio computador (testes).
export function normalizarEndereco(texto: string): string | null {
  const t = texto.trim();
  if (!t) return null;
  let u: URL;
  try { u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(t) ? t : 'https://' + t); } catch { return null; }
  if (u.username || u.password) return null;
  if (u.protocol === 'https:' && (u.hostname.includes('.') || u.hostname === 'localhost')) return u.origin;
  return u.protocol === 'http:' && u.hostname === '127.0.0.1' && u.port ? u.origin : null;
}

export const ChaveNuvem = z.string().trim().regex(/^bdk_[\w-]{43}$/, 'Cole a chave da nuvem inteira. Ela começa com bdk_.');
export const PedidoLigar = z.object({
  endereco: z.string().max(300).transform((t, ctx) => {
    const e = normalizarEndereco(t);
    if (!e) ctx.addIssue({ code: 'custom', message: 'O endereço da nuvem é assim: https://bedrock.exemplo.com' });
    return e ?? '';
  }),
  chave: ChaveNuvem,
  // As duas pontas já têm coisas diferentes, e a pessoa disse que é para juntar.
  juntar: z.boolean().default(false)
});
export type PedidoLigar = z.input<typeof PedidoLigar>;
// Sem `juntar`, uma nuvem que já tem outra base não é tocada: volta quanto subiria e quanto desceria, para a pessoa confirmar.
export type ResultadoLigar = { ligou: true; estado: EstadoNuvem } | { ligou: false; subiriam: number; desceriam: number };

// Quem pode entrar. token: um Claude ou outro computador, pela chave; conta: um agente que entra no site com nome e senha.
export const PodeAcesso = z.enum(['leitura', 'escrita', 'dono', 'site']);
export type PodeAcesso = z.infer<typeof PodeAcesso>;
export interface Acesso { nome: string; pode: PodeAcesso; usado: string | null }
export const NovoAcesso = z.object({
  nome: z.string().trim().regex(/^[\p{L}\p{N}][\p{L}\p{N} _.-]{1,39}$/u, 'Use de 2 a 40 letras, números, espaços, ponto, - ou _.'),
  pode: PodeAcesso
});
export type NovoAcesso = z.infer<typeof NovoAcesso>;

// Uma gravação que um agente fez na nuvem.
export interface GravacaoNuvem {
  n: number;
  quando: string;
  quem: string;
  tipo: string;
  titulo: string;
  antes: string | null;
  depois: string | null;
  // O lugar: a entidade do app, quando ela existe aqui, e o nome.
  entidade: string | null;
  onde: string | null;
  secao: string | null;
  // A fonte da informação, quando não é quem gravou.
  disse: string | null;
  // O texto que o agente entregou pelo site e que virou esta gravação.
  entrega: string | null;
  // O número a desfazer: ela mesma ou, se já foi desfeita, o desfazer (que a traz de volta).
  desfeita: number | null;
}
// Uma entrega que ainda não virou gravação: na fila, sendo lida, à espera de uma resposta do agente, ou que falhou.
export interface EntregaNuvem { n: number; quando: string; quem: string; texto: string; situacao: 'fila' | 'pergunta' | 'falhou'; perguntas: string[] }
export interface PainelNuvem { acessos: Acesso[]; gravacoes: GravacaoNuvem[]; entregas: EntregaNuvem[] }

// Um lugar que mudou nos dois lados. Ficou o que estava no computador; cada parte mostra os dois textos e a pessoa escolhe.
// null: aquele lado não tem nada ali. `marca` muda se o texto mudar entre mostrar e escolher.
export interface ConflitoNuvem {
  id: string;
  quando: string;
  tipo: 'nota' | 'campo' | 'apagado' | 'arquivo';
  titulo: string;
  onde: string;
  entidade: string | null;
  partes: { aqui: string | null; nuvem: string | null }[];
  marca: string;
}
export const EscolhaConflito = z.object({ id: z.string().regex(/^[0-9a-f]{12}$/), marca: z.string().max(64), escolhas: z.array(z.enum(['aqui', 'nuvem'])).min(1).max(2000) });
export type EscolhaConflito = z.infer<typeof EscolhaConflito>;
