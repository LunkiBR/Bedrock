// As peças das telas de lista com painel ao lado (Pendências e O que chegou): o grupo recolhível, as setas e o Esc.
import { useEffect, useState, type KeyboardEvent, type ReactElement, type ReactNode } from 'react';
import { SETA_D } from '@/ui/icones-svg';
import { Svg } from '@/ui/Svg';

export function GrupoLista({ titulo, n, fechadoDeInicio = false, children }: { titulo: string; n: number; fechadoDeInicio?: boolean; children: ReactNode }): ReactElement {
  const [fechado, setFechado] = useState(fechadoDeInicio);
  return (
    <>
      <button type="button" className="pr-grupo" aria-expanded={!fechado} onClick={() => setFechado(!fechado)}>
        <Svg de={SETA_D} className="chev" /><span>{titulo}</span><span className="qtd-g">{n}</span>
      </button>
      <div className="pend-corpo" data-fechado={fechado || undefined} inert={fechado}><div>{children}</div></div>
    </>
  );
}

// Setas andam pelas linhas; com o painel aberto, cada linha nova já o mostra.
export function andarNasLinhas(ev: KeyboardEvent<HTMLElement>, comPainel: boolean, selecionar: (chave: string) => void): void {
  if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
  const linhas = [...ev.currentTarget.querySelectorAll<HTMLElement>('.pend-linha')].filter(l => !l.closest('[inert]'));
  const k = linhas.findIndex(l => l === document.activeElement), alvo = linhas[Math.max(0, Math.min(linhas.length - 1, k + (ev.key === 'ArrowDown' ? 1 : -1)))];
  if (!alvo) return;
  ev.preventDefault();
  alvo.focus({ preventScroll: true });
  alvo.scrollIntoView({ block: 'nearest' });
  if (comPainel && alvo.dataset.chave) selecionar(alvo.dataset.chave);
}

// Esc fecha o painel e devolve o foco à linha dele; o segundo Esc sobe para a Início (App.tsx), porque este só age quando há painel.
export function useEscFecha(aberto: string | null, fechar: () => void): void {
  useEffect(() => {
    if (!aberto) return;
    const tecla = (ev: globalThis.KeyboardEvent): void => {
      if (ev.key !== 'Escape' || ev.defaultPrevented || document.querySelector('.menu:not([hidden]), [role="dialog"][data-state="open"], dialog[open], .leitura.aberta, .previa.aberta')) return;
      ev.preventDefault();
      if (document.activeElement?.closest('.pend-painel')) document.querySelector<HTMLElement>(`.pend-linha[data-chave="${CSS.escape(aberto)}"]`)?.focus({ preventScroll: true });
      fechar();
    };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, [aberto, fechar]);
}
