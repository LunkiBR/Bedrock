// As peças das Configurações: seção, linha com ícone, estado com ponto e a chave liga-desliga.
import type { ReactElement, ReactNode } from 'react';

export function Secao({ id, titulo, children }: { id: string; titulo: string; children: ReactNode }): ReactElement {
  return (
    <section className="aj-secao" id={'aj-' + id} aria-labelledby={'ajt-' + id}>
      <h3 id={'ajt-' + id}>{titulo}</h3>
      {children}
    </section>
  );
}

export function Linha({ titulo, texto, ic, children }: { titulo: string; texto?: ReactNode; ic?: ReactNode; children?: ReactNode }): ReactElement {
  return (
    <div className="aj-linha">
      {ic && <span className="aj-ic">{ic}</span>}
      <div className="aj-txt"><b>{titulo}</b>{texto && <p>{texto}</p>}</div>
      <div className="aj-ctl">{children}</div>
    </div>
  );
}

export function EstadoAj({ ok, children }: { ok: boolean; children: ReactNode }): ReactElement {
  return <span className={'aj-estado' + (ok ? ' ok' : '')}><i className={'ponto ' + (ok ? 'p-firme' : 'p-incerto')} />{children}</span>;
}

export function Chave({ ligada, rotulo, onMudar }: { ligada: boolean; rotulo: string; onMudar: () => void }): ReactElement {
  return <button type="button" className="chave" role="switch" aria-checked={ligada} aria-label={rotulo} onClick={onMudar} />;
}
