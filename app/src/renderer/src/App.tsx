// O shell: barra da janela, sidebar, trilha e a tela da vista aberta.
import { useEffect, useRef, useState, type CSSProperties, type Dispatch, type KeyboardEvent as TeclaReact, type ReactElement, type SetStateAction } from 'react';
import { ehNota, frentes } from '@/dominio';
import { abrir, abrirAjustes, abrirFeedback, alternarLado, avancar, irInicio, lerEstado, useLoja, voltar, type Vista } from '@/loja';
import { Svg } from '@/ui/Svg';
import { AVANCAR, FEEDBACK, PAINEL, VOLTAR } from '@/ui/icones-svg';
import { Aviso } from '@/shell/Aviso';
import { Lado } from '@/shell/Lado';
import { AlcaLado } from '@/shell/AlcaLado';
import { Trilha } from '@/shell/Trilha';
import { Busca, abrirBusca } from '@/busca/Busca';
import { Inicio } from '@/telas/Inicio';
import { Grafo } from '@/telas/Grafo';
import { Pendencias } from '@/telas/Pendencias';
import { Chegou } from '@/telas/Chegou';
import { Entidade } from '@/telas/Entidade';
import { Nota } from '@/telas/Nota';
import { Pr } from '@/telas/Pr';
import { JanelaAjustes } from '@/shell/JanelaAjustes';
import { Feedback } from '@/shell/Feedback';
import { Soltar } from '@/fontes/Soltar';
import { Controles } from '@/shell/Controles';
import { Entrar } from '@/shell/Entrar';
import { Avisos } from '@/shell/Avisos';
import { Fundo } from '@/shell/Fundo';
import { comModificador, teclas } from '@/ui/teclas';
import { useT } from '@/i18n';

const devUi = Object.values(
  import.meta.glob<{ BotaoDev?: () => ReactElement | null; PainelDev?: () => ReactElement | null }>('../../dev/PainelFeedbacks.tsx', { eager: true })
)[0];

function Tela(): ReactElement | null {
  const vista = useLoja(e => e.vista);
  const base = useLoja(e => e.base);
  if (!base) return null;
  if (vista.tipo === 'inicio') return <Inicio />;
  if (vista.tipo === 'grafo') return <Grafo />;
  if (vista.tipo === 'pendencias') return <Pendencias />;
  if (vista.tipo === 'chegou') return <Chegou />;
  if (vista.tipo === 'pr') return <Pr repo={vista.repo} numero={vista.numero} />;
  return ehNota(base.entidades[vista.id]) ? <Nota key={vista.id} id={vista.id} /> : <Entidade key={vista.id} id={vista.id} />;
}

// O botão da barra e Ctrl B: em janela larga recolhem ou abrem a lateral (trilho de ícones); em janela estreita abrem a gaveta.
const alternarBarra = (gaveta: Dispatch<SetStateAction<Vista | null>>): void => {
  if (window.matchMedia('(max-width: 900px)').matches) gaveta(a => (a === lerEstado().vista ? null : lerEstado().vista));
  else alternarLado();
};

export function App(): ReactElement {
  const t = useT();
  const vista = useLoja(e => e.vista);
  const semFrentes = useLoja(e => !e.base || !frentes(e.base).length);
  const tela = useRef<HTMLElement>(null);
  const perfil = useLoja(e => e.sessao?.atual);
  const recolhido = useLoja(e => e.ladoRecolhido);
  const largura = useLoja(e => e.ladoLargura);
  const podeVoltar = useLoja(e => e.podeVoltar), podeAvancar = useLoja(e => e.podeAvancar);
  // Em janela estreita a barra lateral vira gaveta. Ela fica aberta só na vista em que foi aberta: navegar a fecha.
  const [ladoAbertoEm, setLadoAbertoEm] = useState<Vista | null>(null);
  const ladoAberto = ladoAbertoEm === vista;
  const fecharLado = (ev: TeclaReact): void => {
    if (ev.key !== 'Escape' || !ladoAberto || document.querySelector('.menu:not([hidden]), [role="dialog"][data-state="open"]')) return;
    ev.preventDefault();
    setLadoAbertoEm(null);
    document.querySelector<HTMLElement>('.abrir-lado')?.focus();
  };
  // Trocar de vista leva o foco e a rolagem ao começo da tela nova.
  useEffect(() => { tela.current?.scrollTo(0, 0); tela.current?.focus({ preventScroll: true }); }, [vista]);
  useEffect(() => {
    const tecla = (ev: KeyboardEvent): void => {
      if (!comModificador(ev)) return;
      if (ev.key.toLowerCase() === 'k') { ev.preventDefault(); abrirBusca(); }
      else if (ev.key === ',') { ev.preventDefault(); abrirAjustes(); }
      else if (ev.key === '/') { ev.preventDefault(); abrirAjustes('atalhos'); }
      else if (ev.key.toLowerCase() === 'b') { ev.preventDefault(); alternarBarra(setLadoAbertoEm); }
    };
    document.addEventListener('keydown', tecla);
    // Voltar e avançar: os botões laterais do mouse (3 e 4) e Alt + setas. Com uma janela aberta por cima, não andam.
    const andar = (dir: 'voltar' | 'avancar'): boolean => {
      if (document.querySelector('[aria-modal="true"]')) return false;
      (dir === 'voltar' ? voltar : avancar)();
      return true;
    };
    const mouse = (ev: MouseEvent): void => { if ((ev.button === 3 || ev.button === 4) && andar(ev.button === 3 ? 'voltar' : 'avancar')) ev.preventDefault(); };
    const setas = (ev: KeyboardEvent): void => {
      if (ev.altKey && !ev.ctrlKey && (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') && andar(ev.key === 'ArrowLeft' ? 'voltar' : 'avancar')) ev.preventDefault();
    };
    window.addEventListener('mouseup', mouse);
    document.addEventListener('keydown', setas);
    // Esc sobe um nível: da PR à nota ou ao projeto, das Configurações ao Início, de uma entidade ao lugar dela.
    // Fica na janela (depois do documento) e só age quando nada aberto (menu, diálogo, painel, campo de texto) usou a tecla.
    const subir = (ev: KeyboardEvent): void => {
      if (ev.key !== 'Escape' || ev.defaultPrevented) return;
      const alvo = ev.target as HTMLElement | null;
      if (alvo?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (document.querySelector('.menu:not([hidden]), [role="dialog"][data-state="open"], dialog[open], .leitura.aberta, .previa.aberta')) return;
      const v = lerEstado().vista;
      if (v.tipo === 'pr') { if (v.de) abrir(v.de); else irInicio(); }
      else if (v.tipo === 'grafo' || v.tipo === 'pendencias' || v.tipo === 'chegou') irInicio();
      else if (v.tipo === 'entidade') { const c = v.caminho; if (c.length > 1) abrir(c[c.length - 2] as string, c.slice(0, -1)); else irInicio(); }
    };
    window.addEventListener('keydown', subir);
    return () => { document.removeEventListener('keydown', tecla); document.removeEventListener('keydown', setas); window.removeEventListener('mouseup', mouse); window.removeEventListener('keydown', subir); };
  }, []);
  if (!perfil) return <Entrar />;
  return (
    <div className={'app' + (ladoAberto ? ' lado-aberto' : '') + (recolhido ? ' lado-recolhido' : '')} style={{ '--lado-l': largura + 'px' } as CSSProperties} onKeyDown={fecharLado}>
      <div className="janela-barra" />
      <Lado />
      {!recolhido && <AlcaLado />}
      <div className="principal" data-vista={vista.tipo}>
        {(vista.tipo !== 'grafo' || semFrentes) && <Fundo />}
        <div className="barra">
          <button type="button" className="icone-btn abrir-lado" aria-label={t.shell.app.barraLateral} title={teclas(t.shell.app.barraLateralDica)} aria-pressed={ladoAberto || !recolhido} aria-controls="lado" onClick={() => alternarBarra(setLadoAbertoEm)}><Svg de={PAINEL} /></button>
          <span className="historico-nav" role="group" aria-label={t.shell.app.historico}>
            <button type="button" className="icone-btn" aria-label={t.shell.app.voltar} title={teclas(t.shell.app.voltarDica)} disabled={!podeVoltar} onClick={voltar}><Svg de={VOLTAR} /></button>
            <button type="button" className="icone-btn" aria-label={t.shell.app.avancar} title={teclas(t.shell.app.avancarDica)} disabled={!podeAvancar} onClick={avancar}><Svg de={AVANCAR} /></button>
          </span>
          <Trilha /><div className="ctl">{devUi?.BotaoDev && <devUi.BotaoDev />}<button type="button" className="icone-btn" aria-label={t.shell.feedback.titulo} title={t.shell.feedback.titulo} onClick={abrirFeedback}><Svg de={FEEDBACK} /></button><Avisos /><Controles /></div></div>
        <main className="tela" ref={tela} tabIndex={-1}><div className="conteudo"><Tela /></div></main>
      </div>
      {ladoAberto && <div className="veu-lado" aria-hidden="true" onClick={() => setLadoAbertoEm(null)} />}
      <Aviso />
      <Busca />
      <JanelaAjustes />
      <Feedback />
      {devUi?.PainelDev && <devUi.PainelDev />}
      <Soltar />
    </div>
  );
}
