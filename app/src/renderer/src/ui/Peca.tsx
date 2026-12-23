// A peça de uma frente ou de um projeto, em dois tamanhos: o bloco de pedra (cabeçalhos e cartões) e a ficha, o topo dele visto de frente (listas, 16 a 20 px).
import type { CSSProperties, ReactElement } from 'react';
import { HUE, type Cor } from '@contrato/base';
import { contornoVazio, facesDa, formaPlana, pecaDe } from './desenho-pecas';

export { PECAS } from './desenho-pecas';

interface Props { chave?: string | undefined; cor?: Cor | undefined; projeto?: boolean; className?: string }
const matiz = (cor: Cor | undefined): CSSProperties => ({ '--h': cor ? HUE[cor] : HUE.roxo }) as CSSProperties;

export function Peca({ chave, cor, projeto = false, className }: Props): ReactElement {
  const vazia = chave === 'nova';
  const faces = vazia ? contornoVazio() : facesDa(...pecaDe(chave, projeto));
  return (
    <svg className={'iso' + (vazia ? ' vazia' : '') + (className ? ' ' + className : '')} viewBox="-100 -104 200 208" aria-hidden="true" style={matiz(cor)}>
      {faces.map(([c, d], i) => <path key={i} className={c} d={d} fillRule="evenodd" />)}
    </svg>
  );
}

// A forma em branco sobre a cor da peça: no tamanho de uma linha de texto o bloco viraria um borrão.
export function Ficha({ chave, cor, projeto = false, className }: Props): ReactElement {
  return (
    <svg className={'ficha' + (className ? ' ' + className : '')} viewBox="0 0 16 16" aria-hidden="true" style={matiz(cor)}>
      <rect className="chao" width="16" height="16" rx="4.6" />
      {formaPlana(pecaDe(chave, projeto)[1]).map((d, i) => <path key={i} d={d} fillRule="evenodd" />)}
    </svg>
  );
}
