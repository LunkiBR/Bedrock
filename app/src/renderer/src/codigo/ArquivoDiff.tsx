// O diff de um arquivo: números das duas versões, sinal e código; cada trecho começa dizendo a linha.
// O patch vem do GitHub e é texto não confiável: só vira nós de texto.
import type { ReactElement } from 'react';
import { lerPatch, mudadasEm, urlPr, type ArquivoPr, type LinhaDiff } from '@contrato/github';
import { f, plural, useT } from '@/i18n';
import { Svg } from '@/ui/Svg';
import { SETA_D } from '@/ui/icones-svg';
import { Barra, Dif, Externo } from './pecas';

const CLASSE = { mais: 'd-mais', menos: 'd-menos', igual: 'd-igual' } as const;
const SINAL = { mais: '+', menos: '−', igual: '' } as const;

function Linha({ l }: { l: LinhaDiff }): ReactElement {
  const t = useT().codigo.diff;
  if (l.t === 'trecho') {
    return <tr className="d-trecho"><td colSpan={4}>{l.n > 1 ? f(t.aPartirDe, { n: l.n }) : t.comeco}{l.ctx && <code>{l.ctx}</code>}</td></tr>;
  }
  return (
    <tr className={CLASSE[l.t]}>
      <td className="d-n">{l.a ?? ''}</td><td className="d-n">{l.b ?? ''}</td><td className="d-s">{SINAL[l.t]}</td><td className="d-c">{l.texto}</td>
    </tr>
  );
}

export function ArquivoDiff({ f, repo, numero, aberto, aoAbrir }: { f: ArquivoPr; repo: string; numero: number; aberto: boolean; aoAbrir: (aberto: boolean) => void }): ReactElement {
  const t = useT().codigo.diff;
  const i = f.nome.lastIndexOf('/') + 1;
  const ls = f.patch ? lerPatch(f.patch) : [];
  const novo = f.status === 'added';
  // Linhas que mudaram e o patch não mostra (arquivo grande demais, ou cortado pelo limite do Bedrock).
  const resto = f.mais + f.menos - mudadasEm(ls);
  return (
    <details className="arq" open={aberto} onToggle={e => aoAbrir(e.currentTarget.open)}>
      <summary>
        <span className="arq-seta"><Svg de={SETA_D} /></span>
        <span className="arq-nome"><span className="arq-dir">{f.nome.slice(0, i)}</span>{f.nome.slice(i)}</span>
        {novo && <span className="pr-tag">{t.novo}</span>}
        <Dif mais={f.mais} menos={f.menos} /><Barra mais={f.mais} menos={f.menos} />
      </summary>
      {ls.length > 0 && <div className="diff-rolo"><table className="diff"><tbody>{ls.map((l, k) => <Linha key={k} l={l} />)}</tbody></table></div>}
      {resto > 0 && (
        <p className="diff-resto">{plural(resto, t.resto)}{' '}<a href={urlPr(repo, numero) + '/files'} target="_blank" rel="noopener">{t.verNoGithub}<Externo /></a></p>
      )}
    </details>
  );
}
