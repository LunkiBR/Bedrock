// A tela Pendências: o que falta decidir, perguntar ou esperar em cada projeto, da base inteira e do mais urgente ao mais quieto.
// Não é uma lista de tarefas: uma pendência fecha quando a decisão ou a resposta é registrada (o agente anota e a linha some).
// A lista é a das PRs (prs-lista); clicar numa linha abre o painel ao lado com o que se sabe dela. O movimento segue research/movimento.md.
import { useEffect, useState, type CSSProperties, type ReactElement } from 'react';
import type { Base } from '@contrato/base';
import type { Pendencia } from '@contrato/pendencias';
import { f, plural, useT } from '@/i18n';
import { abrir, selecionarPendencia, useChegou, useLoja } from '@/loja';
import { chaveDe, idade, meusNomes, prazoExtenso, quandoLinha, quemRegistrou, restoDoTexto } from '@/pendencias';
import { FECHAR, PENDENCIAS } from '@/ui/icones-svg';
import { IconeNo } from '@/ui/IconeNo';
import { Svg } from '@/ui/Svg';
import { GrupoLista, andarNasLinhas, useEscFecha } from './lista';

const GRUPOS = ['semana', 'aguardando', 'sem-prazo'] as const;
// Quantas linhas cada grupo mostra de início, e quantas "e mais" revela por vez.
const A_VISTA = 5, PASSO = 20;

function Linha({ p, hoje, i }: { p: Pendencia; hoje: string; i: number }): ReactElement | null {
  const e = useLoja(s => s.base?.entidades[p.projeto]);
  const aberta = useLoja(s => s.pendSel === chaveDe(p));
  const chegou = useChegou(p.projeto);
  if (!e) return null;
  return (
    <button type="button" className={'pr-linha pend-linha' + (chegou ? ' chegou' : '')} data-chave={chaveDe(p)} aria-pressed={aberta} style={{ '--i': Math.min(i, 8) } as CSSProperties}
      onClick={() => selecionarPendencia(aberta ? null : chaveDe(p))}>
      <span className="pend-proj"><IconeNo e={e} /><span>{e.titulo}</span></span>
      <span className="pr-t"><span>{p.titulo}</span></span>
      <span className={'pend-q' + (p.atrasada ? ' atraso' : '')}>{quandoLinha(p, hoje)}</span>
    </button>
  );
}

function Grupo({ titulo, itens, hoje, fechadoDeInicio }: { titulo: string; itens: Pendencia[]; hoje: string; fechadoDeInicio: boolean }): ReactElement {
  const t = useT().telas.pend;
  const [ver, setVer] = useState(A_VISTA);
  return (
    <GrupoLista titulo={titulo} n={itens.length} fechadoDeInicio={fechadoDeInicio}>
      {itens.slice(0, ver).map((p, i) => <Linha key={chaveDe(p)} p={p} hoje={hoje} i={i} />)}
      {itens.length > ver && <button type="button" className="pend-mais" onClick={() => setVer(ver + PASSO)}>{f(t.maisN, { n: itens.length - ver })}</button>}
    </GrupoLista>
  );
}

function Painel({ p, hoje }: { p: Pendencia; hoje: string }): ReactElement | null {
  const base = useLoja(s => s.base) as Base;
  const t = useT().telas.pend;
  const perfil = useLoja(s => s.sessao?.atual?.nome ?? '');
  const e = base.entidades[p.projeto], nota = p.nota ? base.entidades[p.nota] : undefined;
  if (!e) return null;
  const meus = meusNomes(base, perfil);
  const resto = restoDoTexto(p.texto, p.titulo);
  const pessoas = p.com.map(c => base.entidades[c.id]).filter((x): x is NonNullable<typeof x> => !!x);
  const linha = (nome: string, valor: ReactElement | string): ReactElement => <><dt>{nome}</dt><dd>{valor}</dd></>;
  return (
    <aside className="pend-painel" aria-label={t.painel}>
      <div className="pend-p-cab">
        <span className="pend-proj"><IconeNo e={e} /><span>{e.titulo}</span></span>
        <button type="button" className="icone-btn" aria-label={t.fecharPainel} title={t.fecharTitulo} onClick={() => selecionarPendencia(null)}><Svg de={FECHAR} /></button>
      </div>
      <div className="pend-p-corpo" key={chaveDe(p)}>
        {/* Texto longo sem uma primeira frase que sirva de título: o texto inteiro vale por título e corpo. */}
        {p.titulo.endsWith('...')
          ? <p className="pend-p-texto sozinho">{p.texto}</p>
          : <><h3 className="pend-p-titulo">{p.titulo}</h3>{resto && <p className="pend-p-texto">{resto}</p>}</>}
        <dl className="props-lista pend-props">
          {p.grupo === 'semana' && linha(t.prazo, p.prazo ? <span className={p.atrasada ? 'estado e-conflito' : ''}>{prazoExtenso(p.prazo, hoje)}</span> : t.estaSemana)}
          {(pessoas.length > 0 || p.espera) && linha(t.espera, <>
            {pessoas.map(x => <button key={x.id} type="button" className="prop-chip" onClick={() => abrir(x.id)}><IconeNo e={x} /><span>{x.titulo}</span></button>)}
            {pessoas.length === 0 && <span>{t.aguardando}</span>}
          </>)}
          {p.estado === 'incerto' && linha(t.estado, <span className="estado e-incerto">{t.incerto}</span>)}
          {linha(t.registrada, f(t.registradaPor, { idade: idade(p.data, hoje), quem: quemRegistrou(p.quemDisse, meus) }))}
          {nota && linha(t.origem, <button type="button" className="prop-chip" onClick={() => abrir(nota.id)}><IconeNo e={nota} /><span>{nota.titulo}</span></button>)}
        </dl>
      </div>
      <div className="pend-p-pe">
        <button type="button" className="btn primario" onClick={() => abrir(p.projeto)}>{t.abrirProjeto}</button>
        {nota && <button type="button" className="btn" onClick={() => abrir(nota.id)}>{t.abrirNota}</button>}
      </div>
    </aside>
  );
}

export function Pendencias(): ReactElement {
  const base = useLoja(e => e.base) as Base;
  const t = useT().telas.pend;
  const lista = useLoja(e => e.pendencias);
  const sel = useLoja(e => e.pendSel);
  // O painel fecha com a largura animando; enquanto isso ele segue mostrando a última pendência aberta.
  const [ultimo, setUltimo] = useState<Pendencia | null>(null);
  const itens = lista?.itens.filter(i => base.entidades[i.projeto]) ?? [];
  const atual = sel ? itens.find(i => chaveDe(i) === sel) : undefined;
  useEffect(() => { if (atual) setUltimo(atual); }, [atual]);
  useEscFecha(sel, () => selecionarPendencia(null));

  const atrasadas = itens.filter(i => i.atrasada).length;
  const resumo = itens.length === 0 ? t.nadaAberto : f(t.emAberto, { n: itens.length }) + (atrasadas ? ' · ' + plural(atrasadas, t.atrasadas) : '');
  const por = (g: Pendencia['grupo']): Pendencia[] => itens.filter(i => i.grupo === g);
  const mostrado = atual ?? ultimo;
  return (
    <div className="pend">
      <div className="cabecalho-frente">
        <span className="nota-g" aria-hidden="true"><Svg de={PENDENCIAS} /></span>
        <div><h2>{t.titulo}</h2><p className="rotulo">{lista ? resumo : t.lendo}</p></div>
      </div>
      {lista && itens.length === 0 && <div className="vazio-visao">{t.vazio}</div>}
      {itens.length > 0 && lista && (
        <div className={'pend-grade' + (atual ? ' com-painel' : '')}>
          <div className="prs-lista pend-lista" role="group" aria-label={t.lista} onKeyDown={ev => andarNasLinhas(ev, sel !== null, selecionarPendencia)}>
            {GRUPOS.map(g => por(g).length > 0 && (
              <Grupo key={g} titulo={t.grupo[g]} itens={por(g)} hoje={lista.hoje} fechadoDeInicio={g === 'sem-prazo' && por('semana').length + por('aguardando').length > 0 && !por(g).some(i => chaveDe(i) === sel)} />
            ))}
          </div>
          <div className="pend-painel-caixa" inert={!atual}>{mostrado && <Painel p={mostrado} hoje={lista.hoje} />}</div>
        </div>
      )}
    </div>
  );
}
