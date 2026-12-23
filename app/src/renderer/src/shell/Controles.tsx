// Controles à direita da barra: o painel Leitura (tamanho do texto e entrelinha) e o botão do tema.
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useT } from '@/i18n';
import { Svg } from '@/ui/Svg';
import { LEITURA, LUA, SOL } from '@/ui/icones-svg';
import { alternarTema, definirLeitura, px, useLeitura, useTema, virgula } from '@/telas/ajustes/leitura';

export function Controles(): ReactElement {
  const t = useT().shell.controles;
  const [aberto, setAberto] = useState(false);
  const tema = useTema();
  const { corpo, entrelinha } = useLeitura();
  const botao = useRef<HTMLButtonElement>(null);
  const painel = useRef<HTMLDivElement>(null);

  // Aberto, o painel fecha com Esc (o foco volta ao botão) e com um clique fora dele.
  useEffect(() => {
    if (!aberto) return;
    const tecla = (ev: KeyboardEvent): void => {
      if (ev.key !== 'Escape') return;
      ev.stopPropagation();
      setAberto(false);
      botao.current?.focus();
    };
    const fora = (ev: PointerEvent): void => {
      const alvo = ev.target as Node;
      if (!painel.current?.contains(alvo) && !botao.current?.contains(alvo)) setAberto(false);
    };
    document.addEventListener('keydown', tecla, true);
    document.addEventListener('pointerdown', fora);
    return () => { document.removeEventListener('keydown', tecla, true); document.removeEventListener('pointerdown', fora); };
  }, [aberto]);

  return (
    <>
      <button type="button" className="icone-btn" ref={botao} aria-expanded={aberto} aria-controls="leitura" aria-label={t.leitura} title={t.leitura} onClick={() => setAberto(!aberto)}><Svg de={LEITURA} /></button>
      <button type="button" className="icone-btn" aria-label={tema === 'rasa' ? t.escuro : t.claro} title={tema === 'rasa' ? t.escuro : t.claro} onClick={() => void alternarTema()}><Svg de={tema === 'rasa' ? LUA : SOL} /></button>
      <div className={'leitura' + (aberto ? ' aberta' : '')} id="leitura" role="dialog" aria-label={t.ajustesLeitura} ref={painel}>
        <label>{t.tamanhoTexto} <span className="mono">{px(corpo)}</span>
          <input type="range" min={14} max={22} step={1} value={corpo} onChange={ev => definirLeitura({ corpo: Number(ev.target.value) })} />
        </label>
        <label>{t.entrelinha} <span className="mono">{virgula(entrelinha)}</span>
          <input type="range" min={1.4} max={1.9} step={0.1} value={entrelinha} onChange={ev => definirLeitura({ entrelinha: Number(ev.target.value) })} />
        </label>
      </div>
    </>
  );
}
