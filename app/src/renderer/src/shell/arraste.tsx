// Arrastar linhas da árvore com o ponteiro: a partir de 5 px a linha vira uma peça que segue com mola e inclina,
// o destino acende, segurar sobre um lugar fechado abre ele, e ao soltar a peça pousa na linha nova (ou volta).
// O desenho do destino e do pousar é feito à mão no DOM só no que muda a cada quadro (a posição); o resto é estado do React.
import { useEffect, useRef, useState, type PointerEvent, type ReactElement, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import type { Entidade } from '@contrato/base';
import { ehNota } from '@/dominio';
import { lerEstado } from '@/loja';
import { IconeNo } from '@/ui/IconeNo';
import { Svg } from '@/ui/Svg';
import { SETA_PARA } from '@/ui/icones-svg';
import { moverPara } from './acoes';
import { ehRaiz, idDaChave, paiDaChave, podeSoltar, rotuloDestino, type Origem } from './arvore';
import { abrirChaves, lerLado } from './estadoLado';
import type { ContextoLado } from './contextoLado';

interface Arrasto { o: Origem; no: HTMLElement; x0: number; y0: number; x: number; y: number; ativo: boolean; ch: string | null }
interface Fantasma { e: Entidade; w: number; erguido: boolean; comDestino: boolean; rotulo: string; pousando: boolean }

const PIXELS = 5, ESPERA_MOLA = 600;
const reduzido = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
const mover = (el: HTMLElement | null, x: number, y: number, rot = 0): void => {
  if (el) el.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)' + (rot ? ' rotate(' + rot.toFixed(2) + 'deg)' : '');
};

export function useArraste(ladoRef: RefObject<HTMLElement | null>): { ctx: Pick<ContextoLado, 'alvo' | 'mola' | 'arrastando' | 'chegou' | 'iniciarArraste'>; fantasma: ReactElement | null; emArraste: boolean } {
  const [alvo, setAlvo] = useState<string | null>(null);
  const [mola, setMola] = useState(false);
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [chegou, setChegou] = useState<string | null>(null);
  const [fant, setFant] = useState<Fantasma | null>(null);
  const [emArraste, setEmArraste] = useState(false);
  const arr = useRef<Arrasto | null>(null);
  const pos = useRef({ x: 0, y: 0 });
  const elFant = useRef<HTMLDivElement | null>(null);

  const iniciarArraste = (ev: PointerEvent<HTMLElement>, o: Origem): void => {
    if (ev.button !== 0 || arr.current || (ev.target as Element).closest('.mais-no, .seta-no')) return;
    arr.current = { o, no: ev.currentTarget, x0: ev.clientX, y0: ev.clientY, x: ev.clientX, y: ev.clientY, ativo: false, ch: null };
  };

  useEffect(() => {
    const lado = ladoRef.current;
    if (!lado) return;
    let raf = 0, tMola: ReturnType<typeof setTimeout> | undefined;

    const limparAlvo = (): void => { clearTimeout(tMola); tMola = undefined; setAlvo(null); setMola(false); };

    const comecar = (a: Arrasto): void => {
      const e = lerEstado().base?.entidades[a.o.id], r = a.no.getBoundingClientRect();
      if (!e) { arr.current = null; return; }
      a.ativo = true;
      getSelection()?.removeAllRanges();
      // A peça nasce em cima da linha e só então segue o ponteiro.
      pos.current = { x: r.left, y: r.top };
      setFant({ e, w: Math.min(r.width, 260), erguido: false, comDestino: false, rotulo: '', pousando: false });
      document.body.classList.add('arrastando-algo');
      setEmArraste(true);
      setArrastando(a.o.ch);
      requestAnimationFrame(() => setFant(f => f && { ...f, erguido: true }));
      raf = requestAnimationFrame(passo);
    };

    // Segue o ponteiro com um pouco de mola, e inclina para o lado em que está indo.
    function passo(): void {
      const a = arr.current;
      if (!a?.ativo) return;
      const tx = a.x - 18, ty = a.y + 12, k = reduzido() ? 1 : 0.38;
      pos.current.x += (tx - pos.current.x) * k;
      pos.current.y += (ty - pos.current.y) * k;
      mover(elFant.current, pos.current.x, pos.current.y, reduzido() ? 0 : Math.max(-6, Math.min(6, (tx - pos.current.x) * 0.14)));
      raf = requestAnimationFrame(passo);
    }

    // Soltar numa nota é soltar no lugar dela, como soltar sobre um arquivo no Finder.
    const destinoDe = (el: Element): { ch: string; el: Element } | null => {
      const no = el.closest<HTMLElement>('.no[data-no]'), cx = el.closest<HTMLElement>('[data-raiz]');
      const raiz = cx ? { ch: 'raiz:' + cx.dataset.raiz, el: cx } : null;
      if (!no) return raiz;
      const ch = no.dataset.no ?? '';
      if (!ehNota(lerEstado().base?.entidades[idDaChave(ch) ?? ''])) return { ch, el: no };
      const pai = paiDaChave(ch), elPai = pai ? lado.querySelector('.no[data-no="' + pai + '"]') : null;
      return elPai ? { ch: pai, el: elPai } : raiz;
    };

    const atualizarAlvo = (a: Arrasto): void => {
      const b = lerEstado().base;
      if (!b) return;
      const el = document.elementFromPoint(a.x, a.y), cx = el?.closest('[data-raiz="projetos"]');
      let d = el && lado.contains(el) ? destinoDe(el) : null;
      // Um projeto solto sobre qualquer linha da caixa de Projetos vale como soltar na caixa.
      if (cx && !podeSoltar(b, a.o, d?.ch) && podeSoltar(b, a.o, 'raiz:projetos')) d = { ch: 'raiz:projetos', el: cx };
      const ch = d && podeSoltar(b, a.o, d.ch) ? d.ch : null;
      if (ch === a.ch) return;
      limparAlvo();
      a.ch = ch;
      setFant(f => f && { ...f, comDestino: !!ch, ...(ch ? { rotulo: rotuloDestino(b, a.o, ch) } : {}) });
      if (!ch || !d) return;
      setAlvo(ch);
      // Segurar sobre um lugar fechado abre as subfrentes dele, para soltar lá dentro.
      if (!ehRaiz(ch) && !lerLado().abertos.has(ch) && d.el.querySelector('button.seta-no')) {
        setMola(true);
        tMola = setTimeout(() => { setMola(false); abrirChaves([ch]); }, ESPERA_MOLA);
      }
    };

    // A peça desliza até a linha (que pode estar descendo enquanto o galho abre) e some; `achar` a procura a cada quadro.
    const pousar = (achar: () => Element | null, chaveFim: string | null): void => {
      setFant(f => f && { ...f, erguido: false, comDestino: false, pousando: true });
      const t0 = performance.now();
      let { x, y } = pos.current;
      const tick = (agora: number): void => {
        const el = achar();
        if (el) { const r = el.getBoundingClientRect(); x += (r.left - x) * 0.3; y += (r.top - y) * 0.3; }
        mover(elFant.current, x, y);
        if (agora - t0 < 260 && !reduzido()) { requestAnimationFrame(tick); return; }
        setFant(null);
        setArrastando(null);
        if (chaveFim) { setChegou(chaveFim); setTimeout(() => setChegou(c => (c === chaveFim ? null : c)), 900); }
      };
      requestAnimationFrame(tick);
    };

    // Soltou: num lugar válido, a peça pousa na linha nova, que acende; fora, volta para onde estava.
    const soltar = (valer: boolean): void => {
      const a = arr.current;
      if (!a) return;
      const ch = valer ? a.ch : null, o = a.o;
      cancelAnimationFrame(raf);
      limparAlvo();
      arr.current = null;
      document.body.classList.remove('arrastando-algo');
      setEmArraste(false);
      if (!ch) { pousar(() => lado.querySelector('.no[data-no="' + o.ch + '"]'), null); return; }
      void moverPara(o, ch);
      const chave = ehRaiz(ch) ? o.id : ch + '>' + o.id, caixa = ehRaiz(ch) ? '[data-raiz="' + ch.slice(5) + '"] ' : '';
      pousar(() => lado.querySelector(caixa + '.no[data-no="' + chave + '"]'), chave);
    };

    const aoMover = (ev: globalThis.PointerEvent): void => {
      const a = arr.current;
      if (!a) return;
      a.x = ev.clientX;
      a.y = ev.clientY;
      if (!a.ativo) { if (Math.hypot(a.x - a.x0, a.y - a.y0) < PIXELS) return; comecar(a); if (!a.ativo) return; }
      atualizarAlvo(a);
    };
    // O clique que vem junto com o soltar não abre nada.
    const engolir = (ev: Event): void => { ev.stopPropagation(); ev.preventDefault(); };
    const aoSubir = (): void => {
      const a = arr.current;
      if (!a) return;
      if (!a.ativo) { arr.current = null; return; }
      window.addEventListener('click', engolir, true);
      setTimeout(() => window.removeEventListener('click', engolir, true), 0);
      soltar(true);
    };
    const aoCancelar = (): void => { if (arr.current?.ativo) soltar(false); else arr.current = null; };
    const aoTecla = (ev: KeyboardEvent): void => { if (arr.current?.ativo && ev.key === 'Escape') { ev.preventDefault(); soltar(false); } };

    document.addEventListener('pointermove', aoMover);
    document.addEventListener('pointerup', aoSubir);
    document.addEventListener('pointercancel', aoCancelar);
    document.addEventListener('keydown', aoTecla, true);
    window.addEventListener('blur', aoCancelar);
    return () => {
      document.removeEventListener('pointermove', aoMover);
      document.removeEventListener('pointerup', aoSubir);
      document.removeEventListener('pointercancel', aoCancelar);
      document.removeEventListener('keydown', aoTecla, true);
      window.removeEventListener('blur', aoCancelar);
      cancelAnimationFrame(raf);
      clearTimeout(tMola);
      document.body.classList.remove('arrastando-algo');
    };
  }, [ladoRef]);

  const fantasma = fant && createPortal(
    <div
      ref={el => { elFant.current = el; mover(el, pos.current.x, pos.current.y); }}
      className={'fantasma' + (fant.erguido ? ' erguido' : '') + (fant.comDestino ? ' com-destino' : '') + (fant.pousando ? ' pousando' : '')}
      aria-hidden="true" style={{ transformOrigin: '18px -12px' }}
    >
      <div className="fantasma-corpo" style={{ width: fant.w }}><IconeNo e={fant.e} /><span className="nome-ent">{fant.e.titulo}</span></div>
      <div className="fantasma-dest"><Svg de={SETA_PARA} />{fant.rotulo}</div>
    </div>,
    document.body
  );

  return { ctx: { alvo, mola, arrastando, chegou, iniciarArraste }, fantasma, emArraste };
}
