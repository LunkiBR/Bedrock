// Tipos da regra de pendências (pendencias.mjs), para o app usar a mesma regra do MCP sem copiá-la.
export const JANELA_DIAS: number;
export interface PessoaIndice { id: string; titulo: string }
export interface Aguardando { pessoas: PessoaIndice[]; frase: boolean }
export interface Classificacao { grupo: 'semana' | 'aguardando' | 'sem-prazo'; prazo: string; atrasada: boolean; aguardando: Aguardando | null }
export function indicePessoas(entidades: { id: string; tipo: string; titulo: string; apelidos?: string[] | undefined }[], exceto?: string[]): Map<string, PessoaIndice>;
export function idsDoDono(entidades: { id: string; tipo: string; papeis?: Record<string, string> | undefined }[]): string[];
export function classificarPendencia(texto: string, ctx: { hoje: string; pessoas?: Map<string, PessoaIndice> }): Classificacao;
export const ORDEM_GRUPO: Record<Classificacao['grupo'], (a: { prazo: string; data: string; projeto: string }, b: { prazo: string; data: string; projeto: string }) => number>;
