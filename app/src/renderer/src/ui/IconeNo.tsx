// O ícone de uma entidade na árvore, na trilha e nas listas: bandeja (Entrada), inicial (pessoa), folha (nota) ou a ficha da peça.
import type { ReactElement } from 'react';
import type { Entidade } from '@contrato/base';
import { Ficha } from './Peca';
import { Svg } from './Svg';
import { BANDEJA, NOTA } from './icones-svg';

export function IconeNo({ e }: { e: Entidade }): ReactElement {
  if (e.id === 'entrada') return <Svg de={BANDEJA} />;
  if (e.tipo === 'pessoa') return <span className="av-p" aria-hidden="true">{e.titulo[0]}</span>;
  if (e.tipo === 'nota') return <Svg de={NOTA} />;
  return <Ficha chave={e.icone} cor={e.cor} projeto={e.tipo === 'projeto'} />;
}
