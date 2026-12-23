// Os tipos do que o app usa de nuvem/ (módulos .mjs sem tipos, escritos só com o Node).
declare module '*/nuvem/cliente.mjs' {
  export interface Opcoes { pasta: string; endereco: string; token: string; dir: string; ensaio?: boolean; confirmarApagar?: boolean }
  export interface Resumo { subiu: number; desceu: number; apagou: { aqui: number; la: number }; conflitos: { caminho: string; onde: string }[]; fora: string[]; igual: boolean }
  export type Rodada = ({ ok: true } & Resumo) | { ok: false; codigo: string; erro: string };
  export const dirDaNuvem: (pasta: string) => string;
  export function sincronizar(o: Opcoes): Promise<Resumo>;
  export function vigiar(o: Opcoes, aoRodar?: (r: Rodada) => void): () => void;
}
declare module '*/nuvem/arquivos.mjs' {
  export function caminhoValido(c: unknown): boolean;
}
// Só nos testes: os conflitos de verdade, escritos pela junção.
declare module '*/nuvem/juntar.mjs' {
  type Arquivos = Map<string, Buffer>;
  interface Choque { caminho: string; onde: string; ficou: unknown; outro: unknown }
  export function juntar(lados: { base: Arquivos; aqui: Arquivos; la: Arquivos }): { final: Arquivos; conflitos: Choque[] };
  export function arquivoDoConflito(c: Choque, quando?: string): [string, Buffer];
}
