// O cabeçalho é igual na visão e na nota: o ícone, o título e a linha de meta.
// Em frente, subfrente e projeto, `config` é a engrenagem das propriedades (a visão passa o botão dela).
import type { ReactElement, ReactNode } from 'react';
import type { Entidade } from '@contrato/base';
import { Peca } from '@/ui/Peca';
import { Svg } from '@/ui/Svg';
import { NOTA } from '@/ui/icones-svg';
import { nomeDe } from '@/dominio';

export function Cabecalho({ e, meta, config }: { e: Entidade; meta?: ReactNode; config?: ReactNode }): ReactElement {
  const icone = e.tipo === 'pessoa'
    ? <span className="av-p g" aria-hidden="true">{e.titulo[0]}</span>
    : e.tipo === 'nota'
      ? <span className="nota-g" aria-hidden="true"><Svg de={NOTA} /></span>
      : <Peca chave={e.icone} cor={e.cor} projeto={e.tipo === 'projeto'} />;
  return (
    <div className="cabecalho-frente" data-ent={e.id}>
      {icone}
      <div>
        <h2>{nomeDe(e)}</h2>
        {meta && <p className="rotulo">{meta}</p>}
      </div>
      {config}
    </div>
  );
}
