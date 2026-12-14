// Uma PR citada numa nota: cartão (link sozinho na linha) ou chip (no meio do texto).
// Só lê o GitHub se o repositório está ligado a um projeto; senão (ou se não deu para ler) fica o link como texto.
import type { ReactElement } from 'react';
import { PR_RE, type PrLinha } from '@contrato/github';
import { quandoMudou, todas } from '@/dominio';
import { abrirPr, api, useLoja } from '@/loja';
import { Svg } from '@/ui/Svg';
import { SETA_D } from '@/ui/icones-svg';
import { useT } from '@/i18n';
import { useCarga } from './carga';
import { Barra, Ck, Dif, IcPr, nArq } from './pecas';

function Texto({ url, cartao }: { url: string; cartao: boolean }): ReactElement {
  return cartao ? <p>{url}</p> : <>{url}</>;
}

function Lida({ repo, p, de, cartao }: { repo: string; p: PrLinha; de: string; cartao: boolean }): ReactElement {
  const t = useT().codigo;
  const abrir = (): void => abrirPr(repo, p.numero, de);
  if (!cartao) {
    return (
      <button type="button" className="pr-chip" title={t.estadoPr[p.estado] + ' ' + quandoMudou(p.quando)} onClick={abrir}>
        <IcPr estado={p.estado} />#{p.numero} {p.titulo}
      </button>
    );
  }
  return (
    <button type="button" className="pr" onClick={abrir}>
      <IcPr estado={p.estado} dica />
      <span className="pr-t">{p.titulo}<span className="pr-n">#{p.numero}</span></span>
      <span className="pr-meta">
        <span>{t.estadoPr[p.estado]} {quandoMudou(p.quando)}</span>
        {p.arquivos !== null && <span>{nArq(p.arquivos)}</span>}
        {p.mais !== null && <><Dif mais={p.mais} menos={p.menos} /><Barra mais={p.mais} menos={p.menos} /></>}
        {p.checks && <Ck checks={p.checks} />}
      </span>
      <span className="pr-seta"><Svg de={SETA_D} /></span>
    </button>
  );
}

function Carregada({ repo, numero, de, url, cartao }: { repo: string; numero: number; de: string; url: string; cartao: boolean }): ReactElement {
  const [carga] = useCarga(repo + '#' + numero, () => api().githubPrLinha(repo, numero));
  return carga.estado === 'ok' ? <Lida repo={repo} p={carga.dados} de={de} cartao={cartao} /> : <Texto url={url} cartao={cartao} />;
}

export function PrNaNota({ url, cartao }: { url: string; cartao: boolean }): ReactElement {
  const base = useLoja(e => e.base);
  const m = PR_RE.exec(url);
  const repo = m?.[1], numero = Number(m?.[2]);
  const projeto = base && repo ? todas(base).find(e => e.tipo === 'projeto' && e.repo?.toLowerCase() === repo.toLowerCase()) : undefined;
  if (!repo || !projeto || !Number.isSafeInteger(numero) || numero < 1) return <Texto url={url} cartao={cartao} />;
  return <Carregada repo={projeto.repo ?? repo} numero={numero} de={projeto.id} url={url} cartao={cartao} />;
}
