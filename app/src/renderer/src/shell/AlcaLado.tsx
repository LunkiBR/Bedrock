// A alça na borda direita da lateral: arraste (ou setas, Home e End) para escolher a largura; clique duplo volta ao padrão.
import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactElement } from 'react';
import { LADO_LARGURA, definirLargura, useLoja } from '@/loja';
import { useT } from '@/i18n';

const PASSO = 16;

export function AlcaLado(): ReactElement {
  const t = useT().shell.alca;
  const largura = useLoja(e => e.ladoLargura);
  const [arrastando, setArrastando] = useState(false);
  const inicio = useRef({ x: 0, l: 0 });

  const começar = (ev: PointerEvent<HTMLDivElement>): void => {
    if (ev.button !== 0) return;
    ev.currentTarget.setPointerCapture(ev.pointerId);
    inicio.current = { x: ev.clientX, l: largura };
    setArrastando(true);
  };
  const mover = (ev: PointerEvent<HTMLDivElement>): void => { if (arrastando) definirLargura(inicio.current.l + ev.clientX - inicio.current.x, false); };
  const soltar = (ev: PointerEvent<HTMLDivElement>): void => {
    if (!arrastando) return;
    setArrastando(false);
    definirLargura(inicio.current.l + ev.clientX - inicio.current.x);
  };
  const tecla = (ev: KeyboardEvent<HTMLDivElement>): void => {
    const alvo = ev.key === 'ArrowLeft' ? largura - PASSO : ev.key === 'ArrowRight' ? largura + PASSO : ev.key === 'Home' ? LADO_LARGURA.min : ev.key === 'End' ? LADO_LARGURA.max : ev.key === 'Enter' ? LADO_LARGURA.padrao : null;
    if (alvo === null) return;
    ev.preventDefault();
    definirLargura(alvo);
  };

  return (
    <div className={'alca-lado' + (arrastando ? ' arrastando' : '')} role="separator" aria-orientation="vertical" aria-label={t.largura} aria-controls="lado"
      aria-valuenow={largura} aria-valuemin={LADO_LARGURA.min} aria-valuemax={LADO_LARGURA.max} tabIndex={0}
      title={t.dica}
      onPointerDown={começar} onPointerMove={mover} onPointerUp={soltar} onPointerCancel={soltar} onDoubleClick={() => definirLargura(null)} onKeyDown={tecla} />
  );
}
