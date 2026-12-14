// A tradução da interface. O português (pt) é a fonte; o inglês (en) tem o mesmo formato, e o TypeScript acusa chave que falte.
// A escolha do idioma mora nos ajustes (idioma: sistema | pt | en); a loja chama definirIdioma sempre que os ajustes mudam.
import { useSyncExternalStore } from 'react';
import { localeDe, resolverIdioma, type EscolhaIdioma, type Idioma } from '@contrato/idioma';
import { en } from './en';
import { pt } from './pt';

export type Dicionario = typeof pt;
const DICIONARIOS: Record<Idioma, Dicionario> = { pt, en };

const linguaDoSistema = (): string | undefined => (typeof navigator === 'undefined' ? undefined : navigator.language);

let atual: Idioma = resolverIdioma('sistema', linguaDoSistema());
const ouvintes = new Set<() => void>();

export function definirIdioma(escolha: EscolhaIdioma): void {
  const novo = resolverIdioma(escolha, linguaDoSistema());
  if (novo === atual) return;
  atual = novo;
  if (typeof document !== 'undefined') document.documentElement.lang = novo === 'pt' ? 'pt-BR' : 'en';
  for (const o of ouvintes) o();
}

// Nos componentes: re-renderiza quando o idioma muda.
export const useT = (): Dicionario => useSyncExternalStore(cb => { ouvintes.add(cb); return () => ouvintes.delete(cb); }, () => DICIONARIOS[atual]);
// O idioma ativo, para quem precisa de uma chave (a raiz remonta a árvore inteira ao trocar, e nada fica com texto do idioma antigo).
export const useIdioma = (): Idioma => useSyncExternalStore(cb => { ouvintes.add(cb); return () => ouvintes.delete(cb); }, () => atual);
// Fora de componentes (a loja, funções puras): o dicionário de agora.
export const tt = (): Dicionario => DICIONARIOS[atual];
export const idiomaAtual = (): Idioma => atual;
// Data, número e ordenação seguem o idioma ativo.
export const localeAtual = (): 'pt-BR' | 'en-US' => localeDe(atual);

// Troca {nome} pelo valor: f('Faltam {n} dias', { n: 3 }). Variável sem valor fica como está.
export const f = (texto: string, vars: Record<string, string | number> = {}): string => texto.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
// Singular quando n é 1, plural nos demais; {n} entra nos dois textos.
export const plural = (n: number, par: { um: string; outros: string }, vars: Record<string, string | number> = {}): string => f(n === 1 ? par.um : par.outros, { n, ...vars });
