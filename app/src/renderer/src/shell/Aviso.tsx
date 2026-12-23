// O aviso no canto, com Desfazer quando a mudança pode voltar. Ctrl+Z desfaz a última mudança da sessão, com ou sem aviso na tela.
import { useEffect, type ReactElement } from 'react';
import { desfazerUltima, fecharAviso, useLoja } from '@/loja';
import { useT } from '@/i18n';

export function Aviso(): ReactElement {
  const t = useT().shell.aviso;
  const a = useLoja(e => e.aviso);
  useEffect(() => {
    const tecla = (ev: KeyboardEvent): void => {
      const alvo = ev.target as HTMLElement;
      if (alvo.closest('input, textarea, [contenteditable="true"]')) return;
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z' && !ev.shiftKey) {
        ev.preventDefault();
        void desfazerUltima();
      }
    };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, []);
  return (
    <div className={'aviso-criado' + (a ? ' visivel' : '') + (a?.erro ? ' erro' : '')} role="status" aria-live="polite">
      {a && <>
        <div><b>{a.titulo}</b>{a.detalhe && <small>{a.detalhe}</small>}</div>
        {a.desfazer && <button type="button" className="btn" onClick={() => void a.desfazer?.()}>{t.desfazer}</button>}
        {!a.desfazer && <button type="button" className="btn" onClick={fecharAviso}>{t.fechar}</button>}
      </>}
    </div>
  );
}
