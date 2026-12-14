// O histórico de uma entidade: criou, mudou (e o quê), leu uma fonte, desfez. Vem do historico.jsonl do principal.
import { useEffect, useState, type ReactElement } from 'react';
import type { PassoHistorico } from '@contrato/registro';
import { quandoMudou } from '@/dominio';
import { api, useLoja } from '@/loja';
import { localeAtual, plural, useT } from '@/i18n';
import '@/estilos/avisos.css';

const PONTO: Record<PassoHistorico['acao'], string> = { criou: 'p-firme', mudou: 'p-novo', apagou: 'p-conflito', fonte: 'p-lido' };
const INICIAIS = 5;

export function Historico({ entidade }: { entidade: string }): ReactElement | null {
  const t = useT().historico;
  const base = useLoja(e => e.base);
  const [passos, setPassos] = useState<PassoHistorico[] | null>(null);
  const [tudo, setTudo] = useState(false);

  // Relê quando a base muda: a mudança que acabou de acontecer entra na lista.
  useEffect(() => {
    let vivo = true;
    api().historico(entidade).then(p => { if (vivo) setPassos(p); }, () => { if (vivo) setPassos([]); });
    return () => { vivo = false; };
  }, [entidade, base]);

  if (!passos) return null;
  const vistos = tudo ? passos : passos.slice(0, INICIAIS);
  return (
    <section className="fontes historico" aria-labelledby={'t-hist-' + entidade}>
      <div className="cabeca-secao">
        <h3 id={'t-hist-' + entidade}>{t.titulo}</h3>
        <span className="mono">{passos.length ? plural(passos.length, t.passos) : t.nada}</span>
        {passos.length > INICIAIS && <button type="button" className="icone-btn" aria-expanded={tudo} onClick={() => setTudo(!tudo)}>{tudo ? t.menos : t.tudo}</button>}
      </div>
      {passos.length === 0
        ? <p className="fontes-vazio">{t.vazio}</p>
        : <ol>
          {vistos.map((p, i) => (
            <li key={p.quando + i}>
              <i className={'ponto ' + PONTO[p.acao]} aria-hidden="true" />
              <span>{p.rotulo}{p.acao === 'mudou' && <span className="campos">{' · ' + p.campos.map(c => t.campos[c] ?? c).join(', ')}</span>}</span>
              <time className="mono" dateTime={p.quando} title={new Date(p.quando).toLocaleString(localeAtual())}>{quandoMudou(p.quando)}</time>
            </li>
          ))}
        </ol>}
    </section>
  );
}
