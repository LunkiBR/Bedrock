// O que mudou desde ontem, em termos de tela: a faixa da Início (agrupada pelo projeto) e o "novo" que fica até você abrir.
import type { Base, Entidade } from '@contrato/base';
import type { Evento, Quem } from '@contrato/registro';
import { tt } from '@/i18n';
import { caminhoDe } from './dominio';
import { CIRCULO, LOSANGO, PAGINA, QUADRADO, RAMOS, VISTO } from './ui/icones-svg';

export type TipoMud = 'decisao' | 'substituida' | 'fato' | 'em_aberto' | 'nota' | 'estrutura' | 'revisao';
export interface Mudou { pr: Entidade; quem: Quem; quando: string; itens: [TipoMud, string][]; n: number }

// O ícone de cada tipo de mudança: decisão (losango), fato (quadrado), pendência (círculo), nota, estrutura e revisão.
export const ICONE_MUD: Record<TipoMud, string> = {
  decisao: LOSANGO, substituida: LOSANGO, fato: QUADRADO, em_aberto: CIRCULO, nota: PAGINA, estrutura: RAMOS, revisao: VISTO
};
// O rótulo de cada tipo, no idioma de agora ("Decisão: ", vazio para nota, estrutura e revisão).
export const rotuloMud = (t: TipoMud): string => ((tt().dominio.mud as Partial<Record<TipoMud, string>>)[t] ?? '');

const TIPOS = new Set<string>(['decisao', 'fato', 'em_aberto', 'nota', 'estrutura', 'revisao']);

// O projeto onde a entidade mora (ela mesma, se for um); null fora de projetos.
export function projetoDe(b: Base, id: string): string | null {
  return caminhoDe(b, id).findLast(x => b.entidades[x]?.tipo === 'projeto') ?? null;
}

// Os projetos que mudaram, o mais recente primeiro, com as mudanças dele (a substituída logo depois da decisão que a trocou).
// shortcut: mudança fora de projeto (numa frente, na Entrada) não entra na faixa; quando a faixa ganhar frentes, agrupar por elas também.
export function faixa(b: Base, eventos: Evento[]): Mudou[] {
  const por = new Map<string, Evento[]>();
  for (const e of eventos) {
    const p = b.entidades[e.entidade] ? projetoDe(b, e.entidade) : null;
    if (p) por.set(p, [...(por.get(p) ?? []), e]);
  }
  return [...por].flatMap(([id, es]) => {
    const pr = b.entidades[id];
    if (!pr) return [];
    es.sort((x, y) => y.quando.localeCompare(x.quando));
    const ultimo = es[0] as Evento;
    const itens = es.flatMap((e): [TipoMud, string][] => {
      const t = (TIPOS.has(e.tipo) ? e.tipo : 'nota') as TipoMud;
      return e.substituiu ? [[t, e.resumo], ['substituida', e.substituiu]] : [[t, e.resumo]];
    });
    return [{ pr, quem: ultimo.quem, quando: ultimo.quando, itens, n: es.length }];
  }).sort((x, y) => y.quando.localeCompare(x.quando));
}

// O que é novo: a entidade, ou algo dentro dela, mudou pelo agente ou pela pasta depois da última vez que você a abriu
// (e depois de você abrir a própria coisa que mudou). O que você mesmo mudou nunca é novo.
export function novos(b: Base, eventos: Evento[], abertoEm: Record<string, string>): Set<string> {
  const s = new Set<string>();
  for (const e of eventos) {
    if (e.quem === 'voce' || !b.entidades[e.entidade] || e.quando <= (abertoEm[e.entidade] ?? '')) continue;
    for (const id of caminhoDe(b, e.entidade)) if (e.quando > (abertoEm[id] ?? '')) s.add(id);
  }
  return s;
}
