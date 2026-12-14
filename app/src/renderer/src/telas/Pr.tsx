// A tela de uma PR: título, descrição, propriedades e o diff legível, arquivo por arquivo. Só leitura, direto do GitHub.
import { useState, type ReactElement } from 'react';
import { primeiroParagrafo, urlPr, type PrDetalhe } from '@contrato/github';
import { ehNota, quandoMudou, todas } from '@/dominio';
import { f, useT } from '@/i18n';
import { abrir, api, useLoja } from '@/loja';
import { ArquivoDiff } from '@/codigo/ArquivoDiff';
import { useCarga } from '@/codigo/carga';
import { Ck, Dif, Externo, LinkRepo, inicial, nArq } from '@/codigo/pecas';
import { IconeNo } from '@/ui/IconeNo';
import { Svg } from '@/ui/Svg';
import { IC_PR } from '@/ui/icones-svg';

function Corpo({ repo, p }: { repo: string; p: PrDetalhe }): ReactElement {
  const base = useLoja(e => e.base);
  const t = useT().telas.pr;
  // Quais arquivos estão fechados; o padrão é tudo aberto.
  const [fechados, setFechados] = useState<Set<string>>(new Set());
  const url = urlPr(repo, p.numero);
  const resumo = primeiroParagrafo(p.corpo);
  const notas = base ? todas(base).filter(x => ehNota(x) && x.conteudo?.includes(url)) : [];
  const todosFechados = p.arquivosLidos.length > 0 && p.arquivosLidos.every(f => fechados.has(f.nome));
  const alternar = (nome: string, aberto: boolean): void => {
    const novo = new Set(fechados);
    if (aberto) novo.delete(nome); else novo.add(nome);
    setFechados(novo);
  };
  const linha = (n: string, v: ReactElement | ReactElement[]): ReactElement => <><dt>{n}</dt><dd>{v}</dd></>;
  return (
    <>
      <header className="pr-topo">
        <span className={'pr-estado ' + p.estado}><Svg de={IC_PR[p.estado]} />{t.estado[p.estado]}</span>
        <h2>{p.titulo}<span className="pr-n">#{p.numero}</span></h2>
        <p className="pr-sub">
          <span className="av-p" aria-hidden="true">{inicial(p.autor)}</span>{p.autor}
          <span>{t.de} <code>{p.ramo}</code> {t.para} <code>{p.ramoBase}</code></span>
          <span>{quandoMudou(p.quando)}</span>
          <a className="btn" href={url} target="_blank" rel="noopener">{t.abrirGithub}<Externo /></a>
        </p>
      </header>
      {resumo
        ? <section className="pr-resumo"><span className="feito-ia"><span>{t.descricao}</span></span><p className="pr-corpo">{resumo}</p></section>
        : <p className="pr-sem-descricao">{t.semDescricao}</p>}
      <dl className="props-lista pr-props">
        {notas.length > 0 && linha(t.notas, notas.map(x => (
          <button key={x.id} type="button" className="prop-chip" onClick={() => abrir(x.id)}><IconeNo e={x} /><span>{x.titulo}</span></button>
        )))}
        {p.checks && linha(t.checks, [<Ck key="i" checks={p.checks} />, <span key="t">{t.checksRes[p.checks]}</span>])}
        {p.issue !== null && p.estado !== 'fechada' && linha(t.issue, [<span key="n" className="pr-n">#{p.issue}</span>, <span key="t">{p.estado === 'entrou' ? t.fechaPor : t.fechaQuando}</span>])}
        {linha(t.repositorio, <LinkRepo nome={repo} ramo={p.ramoPadrao} />)}
      </dl>
      <section className="bloco-visao">
        <div className="cabeca-secao">
          <h3>{t.mudancas}</h3>
          <span className="repo-lido">{nArq(p.arquivos ?? p.arquivosLidos.length)}</span>
          <Dif mais={p.mais} menos={p.menos} />
          {p.arquivosLidos.length > 0 && (
            <button type="button" className="btn" onClick={() => setFechados(todosFechados ? new Set() : new Set(p.arquivosLidos.map(f => f.nome)))}>{todosFechados ? t.abrirTudo : t.recolherTudo}</button>
          )}
        </div>
        <div className="arquivos">
          {p.arquivosLidos.map(f => <ArquivoDiff key={f.nome} f={f} repo={repo} numero={p.numero} aberto={!fechados.has(f.nome)} aoAbrir={a => alternar(f.nome, a)} />)}
        </div>
        {p.cortada && (
          <p className="pr-cortada">{f(t.cortada, { n: p.arquivosLidos.length })} <a href={url + '/files'} target="_blank" rel="noopener">{t.verTodos}<Externo /></a></p>
        )}
      </section>
    </>
  );
}

export function Pr({ repo, numero }: { repo: string; numero: number }): ReactElement {
  const t = useT().telas.pr;
  const [carga, outraVez] = useCarga('pr:' + repo + '#' + numero, () => api().githubPr(repo, numero));
  if (carga.estado === 'ok') return <Corpo key={repo + '#' + numero} repo={repo} p={carga.dados} />;
  return (
    <header className="pr-topo">
      <h2>{repo}<span className="pr-n">#{numero}</span></h2>
      {carga.estado === 'lendo'
        ? <p className="prop-vazio" role="status">{t.lendo}</p>
        : (
          <div className="vazio-visao" role="alert">
            {carga.mensagem}
            <button type="button" className="btn" onClick={outraVez}>{t.tentar}</button>
            <a className="btn" href={urlPr(repo, numero)} target="_blank" rel="noopener">{t.abrirGithub}<Externo /></a>
          </div>
        )}
    </header>
  );
}
