// Configurações > Aparência: idioma, tema e tamanho do texto (os mesmos controles do painel Leitura da barra).
import type { ReactElement } from 'react';
import { salvarAjustes, useLoja } from '@/loja';
import { useT } from '@/i18n';
import { Linha } from './pecas';
import { definirLeitura, definirTema, px, useEscolhaTema, useLeitura, virgula } from './leitura';

export function Aparencia(): ReactElement {
  const t = useT().ajustes.aparencia;
  const tema = useEscolhaTema();
  const idioma = useLoja(e => e.ajustes?.idioma ?? 'sistema');
  const { corpo, entrelinha } = useLeitura();
  return (
    <>
      <Linha titulo={t.idioma.titulo} texto={t.idioma.texto}>
        <div className="aj-seg" role="group" aria-label={t.idioma.rotulo}>
          <button type="button" aria-pressed={idioma === 'sistema'} onClick={() => void salvarAjustes({ idioma: 'sistema' })}>{t.idioma.sistema}</button>
          <button type="button" aria-pressed={idioma === 'pt'} onClick={() => void salvarAjustes({ idioma: 'pt' })}>{t.idioma.pt}</button>
          <button type="button" aria-pressed={idioma === 'en'} onClick={() => void salvarAjustes({ idioma: 'en' })}>{t.idioma.en}</button>
        </div>
      </Linha>
      <Linha titulo={t.tema.titulo} texto={t.tema.texto}>
        <div className="aj-seg" role="group" aria-label={t.tema.rotulo}>
          <button type="button" aria-pressed={tema === 'sistema'} onClick={() => void definirTema('sistema')}>{t.tema.sistema}</button>
          <button type="button" aria-pressed={tema === 'abissal'} onClick={() => void definirTema('abissal')}>{t.tema.escuro}</button>
          <button type="button" aria-pressed={tema === 'rasa'} onClick={() => void definirTema('rasa')}>{t.tema.claro}</button>
        </div>
      </Linha>
      <Linha titulo={t.tamanho.titulo} texto={t.tamanho.texto}>
        <input type="range" min={14} max={22} step={1} value={corpo} aria-label={t.tamanho.rotulo} onChange={ev => definirLeitura({ corpo: Number(ev.target.value) })} />
        <span className="mono">{px(corpo)}</span>
      </Linha>
      <Linha titulo={t.entrelinha.titulo} texto={t.entrelinha.texto}>
        <input type="range" min={1.4} max={1.9} step={0.1} value={entrelinha} aria-label={t.entrelinha.rotulo} onChange={ev => definirLeitura({ entrelinha: Number(ev.target.value) })} />
        <span className="mono">{virgula(entrelinha)}</span>
      </Linha>
    </>
  );
}
