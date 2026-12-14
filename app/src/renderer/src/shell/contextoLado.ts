// O que a árvore pede à sidebar: o estado do arraste (para pintar as linhas) e os gestos que abrem menus.
import { createContext, useContext, type PointerEvent } from 'react';
import type { Origem } from './arvore';

export interface ContextoLado {
  // Chave da lista ou do lugar sobre o qual a peça está (acende), e se está na espera para abrir.
  alvo: string | null;
  mola: boolean;
  // A linha que foi pegada (fica pálida) e a que acabou de receber a peça (acende uma vez).
  arrastando: string | null;
  chegou: string | null;
  iniciarArraste: (ev: PointerEvent<HTMLElement>, o: Origem) => void;
  menuNo: (o: Origem, arrastavel: boolean, y: number) => void;
  pedirApagar: (o: Origem, y: number) => void;
}

export const CtxLado = createContext<ContextoLado | null>(null);

export function useCtxLado(): ContextoLado {
  const c = useContext(CtxLado);
  if (!c) throw new Error('A árvore precisa estar dentro da sidebar');
  return c;
}
