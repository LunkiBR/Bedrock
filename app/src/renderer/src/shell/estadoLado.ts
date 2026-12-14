// O estado da árvore da sidebar que sobrevive a re-renderizações e que quem está fora dela também mexe:
// lugares abertos, a linha de "criando" e a ordem. Pequena loja própria, como a de loja.ts.
import { useSyncExternalStore } from 'react';
import type { Ordem, TipoNovo } from './arvore';

// "chave" é a lista da árvore onde a linha aparece ('raiz:frentes' ou o caminho do lugar).
export interface Criando { chave: string; tipos: TipoNovo[]; tipo: TipoNovo; titulo: string }

export interface EstadoLado {
  abertos: ReadonlySet<string>;
  criando: Criando | null;
  ordem: Ordem;
  // Chave da linha com o nome em edição (Renomear, F2).
  renomeando: string | null;
}

let estado: EstadoLado = { abertos: new Set(), criando: null, ordem: 'edicao-recentes', renomeando: null };
const ouvintes = new Set<() => void>();

function definir(p: Partial<EstadoLado>): void {
  estado = { ...estado, ...p };
  for (const o of ouvintes) o();
}

export function useLado<T>(sel: (e: EstadoLado) => T): T {
  return useSyncExternalStore(cb => { ouvintes.add(cb); return () => ouvintes.delete(cb); }, () => sel(estado));
}
export const lerLado = (): EstadoLado => estado;

export function alternarChave(k: string): void {
  const n = new Set(estado.abertos);
  if (n.has(k)) n.delete(k); else n.add(k);
  definir({ abertos: n });
}
export function abrirChaves(ks: Iterable<string>): void {
  const lista = [...ks];
  if (lista.every(k => estado.abertos.has(k))) return;
  definir({ abertos: new Set([...estado.abertos, ...lista]) });
}
export const definirAbertos = (ks: Iterable<string>): void => definir({ abertos: new Set(ks) });
export const definirOrdem = (ordem: Ordem): void => definir({ ordem });
export const definirCriando = (criando: Criando | null): void => definir({ criando });
export const definirRenomeando = (renomeando: string | null): void => definir({ renomeando });
