// A prévia de um cartão: abre com 150 ms de hover ou no foco do teclado, Esc fecha, Enter abre a entidade.
// Os cartões levam data-alvo="id" e aria-describedby="previa"; este componente ouve a tela (main.tela) por delegação,
// como o protótipo, e os cartões leem useAtiva(id) para acender (a peça sobe e os outros recuam).
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type ReactElement } from 'react';
import { createPortal } from 'react-dom';
import type { Base } from '@contrato/base';
import { ROTULO, quandoMudou } from '@/dominio';
import { useLoja } from '@/loja';
import { f as formatar, useT } from '@/i18n';
import { calcularPosicaoPrevia } from './previa-pos';

let ativa: string | null = null;
let aberta: { id: string; alvo: HTMLElement } | null = null;
let pausada = false;
let tempo: ReturnType<typeof setTimeout> | undefined;
const ouvintes = new Set<() => void>();
const notificar = (): void => { for (const o of ouvintes) o(); };
const assinar = (cb: () => void): (() => void) => { ouvintes.add(cb); return () => { ouvintes.delete(cb); }; };

export const useAtiva = (id: string): boolean => useSyncExternalStore(assinar, () => ativa === id);

function fechar(): void {
  clearTimeout(tempo);
  if (ativa === null && aberta === null) return;
  ativa = null; aberta = null;
  notificar();
}

// Com um menu aberto a prévia fica quieta (como no protótipo).
export function pausarPrevia(p: boolean): void { pausada = p; if (p) fechar(); }

function mostrar(el: HTMLElement): void {
  const id = el.dataset.alvo;
  if (!id) return;
  ativa = id;
  aberta = { id, alvo: el };
  notificar();
}

export function Previa(): ReactElement {
  const t = useT().ui.previa;
  const base = useLoja(e => e.base) as Base;
  const a = useSyncExternalStore(assinar, () => aberta);
  const caixaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const tela = document.querySelector('main.tela');
    if (!tela) return;
    const alvoDe = (t: EventTarget | null): HTMLElement | null => (t instanceof Element ? t.closest<HTMLElement>('[data-alvo]') : null);
    const sobre = (ev: Event): void => {
      const el = alvoDe(ev.target);
      if (!el || pausada || el.dataset.alvo === ativa || (ev.target as Element).closest('.mais')) return;
      // Acende já; a prévia vem logo depois.
      ativa = el.dataset.alvo ?? null; aberta = null; notificar();
      clearTimeout(tempo); tempo = setTimeout(() => mostrar(el), 150);
    };
    const saiu = (ev: Event): void => {
      const el = alvoDe(ev.target), pra = (ev as PointerEvent).relatedTarget;
      if (el && !el.contains(pra as Node | null) && !(pra instanceof Element && pra.closest('[data-alvo="' + CSS.escape(el.dataset.alvo ?? '') + '"]'))) fechar();
    };
    const foco = (ev: Event): void => { const el = alvoDe(ev.target); if (el && ev.target === el && !pausada) { fechar(); mostrar(el); } };
    const perdeu = (ev: Event): void => { if (alvoDe(ev.target)) fechar(); };
    const tecla = (ev: KeyboardEvent): void => { if (ev.key === 'Escape' && aberta) { ev.stopPropagation(); fechar(); } };
    tela.addEventListener('pointerover', sobre);
    tela.addEventListener('pointerout', saiu);
    tela.addEventListener('focusin', foco);
    tela.addEventListener('focusout', perdeu);
    tela.addEventListener('scroll', fechar);
    document.addEventListener('keydown', tecla, true);
    return () => {
      tela.removeEventListener('pointerover', sobre);
      tela.removeEventListener('pointerout', saiu);
      tela.removeEventListener('focusin', foco);
      tela.removeEventListener('focusout', perdeu);
      tela.removeEventListener('scroll', fechar);
      document.removeEventListener('keydown', tecla, true);
      fechar();
    };
  }, []);

  const f = a ? base.entidades[a.id] : undefined;

  useLayoutEffect(() => {
    const el = caixaRef.current;
    if (!el || !a || !f) return;
    const janelaH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--janela-h')) || 8;
    const r = a.alvo.getBoundingClientRect();
    const pos = calcularPosicaoPrevia(
      { top: r.top, bottom: r.bottom, left: r.left, width: r.width },
      { width: el.offsetWidth || 320, height: el.scrollHeight || 240 },
      { width: window.innerWidth, height: window.innerHeight },
      janelaH + 8
    );
    el.style.left = `${pos.left}px`;
    el.style.top = `${pos.top}px`;
    el.style.maxHeight = `${pos.maxHeight}px`;
  }, [a, f]);

  return createPortal(
    <div ref={caixaRef} className={'previa' + (f ? ' aberta' : '')} id="previa" role="tooltip">
      {f && (
        <>
          <div className="meta">{f.conta && <><span>{f.conta}</span><span aria-hidden="true">·</span></>}<span>{formatar(t.mudou, { quando: quandoMudou(f.mudouEm) })}</span></div>
          <div className="titulo">{f.frase ?? f.titulo}</div>
          {f.itens.length > 0 && (
            <ul>{f.itens.slice(0, 3).map(([st, t], i) => <li key={i}><i className={'ponto p-' + st} /><span>{t} <span className={'estado e-' + st}>{ROTULO[st]}</span></span></li>)}</ul>
          )}
          <div className="rodape"><span>{t.abrir}</span><span>{t.fecha}</span></div>
        </>
      )}
    </div>,
    document.body
  );
}
