// Seção Código de um projeto: o repositório (um link só) e as PRs agrupadas por estado. Só leitura.
import { Fragment, type CSSProperties, type ReactElement } from 'react';
import type { Entidade } from '@contrato/base';
import type { EstadoPr, PrLinha } from '@contrato/github';
import { quandoMudou } from '@/dominio';
import { abrirPr, api } from '@/loja';
import { f, useT } from '@/i18n';
import { useCarga } from './carga';
import { LigarRepo, desligarRepo } from './LigarRepo';
import { Barra, Ck, Dif, IcPr, LinkRepo, inicial } from './pecas';

const GRUPOS: EstadoPr[] = ['aberta', 'entrou', 'fechada'];

// Uma linha da lista, como no Linear: estado, número, título e, à direita, tamanho, checks, autor e quando.
function LinhaPr({ p, repo, de }: { p: PrLinha; repo: string; de: string }): ReactElement {
  return (
    <button type="button" className={'pr-linha ' + p.estado} onClick={() => abrirPr(repo, p.numero, de)}>
      <IcPr estado={p.estado} dica />
      <span className="pr-n">#{p.numero}</span>
      <span className="pr-t"><span>{p.titulo}</span></span>
      <span className="pr-dir">
        <Dif mais={p.mais} menos={p.menos} /><Barra mais={p.mais} menos={p.menos} /><Ck checks={p.checks} />
        <span className="av-p" title={p.autor}>{inicial(p.autor)}</span>
        <span className="pr-q">{quandoMudou(p.quando)}</span>
      </span>
    </button>
  );
}

function ComRepo({ projeto, repo }: { projeto: Entidade; repo: string }): ReactElement {
  const t = useT().codigo;
  const [carga, outraVez] = useCarga('prs:' + repo, () => api().githubPrs(repo));
  const lista = carga.estado === 'ok' ? carga.dados : null;
  const prs = lista ? [...lista.prs].sort((a, b) => b.numero - a.numero) : [];
  return (
    <section className="bloco-visao">
      <div className="cabeca-secao">
        <h3>{t.secao.titulo}</h3>
        <LinkRepo nome={repo} ramo={lista?.ramo} />
        {lista && <span className="repo-lido">{f(t.secao.lido, { quando: quandoMudou(lista.lidoEm) })}</span>}
        <button type="button" className="btn" onClick={() => void desligarRepo(projeto)}>{t.secao.desligar}</button>
      </div>
      {carga.estado === 'lendo' && <p className="prop-vazio" role="status">{t.secao.lendoPrs}</p>}
      {carga.estado === 'erro' && (
        <div className="vazio-visao" role="alert">{carga.mensagem}<button type="button" className="btn" onClick={outraVez}>{t.secao.tentar}</button></div>
      )}
      {lista && prs.length === 0 && <div className="vazio-visao">{t.secao.semPrs}</div>}
      {lista && prs.length > 0 && (
        <div className="codigo">
          <div className="prs-lista" style={{ '--dig': String(prs.reduce((m, p) => Math.max(m, p.numero), 0)).length + 1 } as CSSProperties}>
            {GRUPOS.map(estado => {
              const doGrupo = prs.filter(p => p.estado === estado);
              return doGrupo.length > 0 && (
                <Fragment key={estado}>
                  <div className="pr-grupo"><IcPr estado={estado} />{t.secao.grupos[estado]}</div>
                  {doGrupo.map(p => <LinhaPr key={p.numero} p={p} repo={repo} de={projeto.id} />)}
                </Fragment>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

export function SecaoCodigo({ projeto }: { projeto: Entidade }): ReactElement {
  const t = useT().codigo.secao;
  if (projeto.repo) return <ComRepo projeto={projeto} repo={projeto.repo} />;
  return (
    <section className="bloco-visao">
      <div className="cabeca-secao"><h3>{t.titulo}</h3></div>
      <div className="vazio-visao">
        {t.vazio}
        <LigarRepo projeto={projeto} />
      </div>
    </section>
  );
}
