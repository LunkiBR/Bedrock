// As mudanças que a visão faz numa entidade. Hierarquia vale na hora; cor e ícone se escolhem no painel e viram uma só mudança ao Aplicar. Todas passam por mudar() e dão o aviso com Desfazer.
import { HUE, type Cor, type Entidade } from '@contrato/base';
import { f, tt } from '@/i18n';
import { mudar } from '@/loja';
import { PECAS } from '@/ui/Peca';

// A cor do seletor (a mesma da peça): o protótipo mostra cada matiz num círculo.
export const corDe = (k: Cor): string => 'oklch(0.58 0.12 ' + HUE[k] + ')';
export const COR_CHAVES = Object.keys(HUE) as Cor[];

// Os ícones do mesmo tipo de peça da entidade (cubo, folha, laje ou pilha), um por desenho: duas chaves com o mesmo desenho contam como uma.
export function iconesDo(e: Entidade): string[] {
  const tipo = (e.icone && PECAS[e.icone]?.[0]) || (e.tipo === 'projeto' ? 'laje' : 'cubo');
  const porDesenho = new Map<string, string>();
  for (const k of Object.keys(PECAS)) {
    const p = PECAS[k];
    if (p && p[0] === tipo && !porDesenho.has(p[1])) porDesenho.set(p[1], k);
  }
  return [...porDesenho.values()];
}

export function aplicarCorEIcone(e: Entidade, cor: Cor | undefined, icone: string | undefined): Promise<boolean> {
  const t = tt().telas.mudancas, nome = e.titulo;
  return mudar({ entidades: { [e.id]: { ...e, cor, icone } }, rotulo: f(t.rotuloProps, { nome }) }, { titulo: f(t.avisoProps, { nome }) });
}

export function alternarHierarquia(e: Entidade): Promise<boolean> {
  const liga = !e.hierarquia, t = tt().telas.mudancas, nome = e.titulo;
  return mudar({ entidades: { [e.id]: { ...e, hierarquia: liga } }, rotulo: f(t.rotuloHierarquia, { nome }) }, { titulo: f(liga ? t.hierarquiaLigada : t.hierarquiaDesligada, { nome }) });
}
