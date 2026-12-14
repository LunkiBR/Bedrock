// O seletor entre os dois grafos: Faixas (colunas por frente) e Oráculo (anel e árvore). Fica no canto de cada tela.
import type { ReactElement } from 'react';
import { useT } from '@/i18n';

export type TipoGrafo = 'faixas' | 'oraculo';

export function ModoGrafo({ modo, aoMudar }: { modo: TipoGrafo; aoMudar: (m: TipoGrafo) => void }): ReactElement {
  const t = useT().oraculo;
  return (
    <div className="or-modo" role="group" aria-label={t.modoGrafo}>
      <button type="button" aria-pressed={modo === 'faixas'} onClick={() => aoMudar('faixas')}>{t.faixas}</button>
      <button type="button" aria-pressed={modo === 'oraculo'} onClick={() => aoMudar('oraculo')}>{t.oraculo}</button>
    </div>
  );
}
