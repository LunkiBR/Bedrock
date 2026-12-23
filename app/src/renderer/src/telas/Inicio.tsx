// A Início: saudação, cartões das frentes e as bands dos projetos. Vazia, mostra os três caminhos para começar.
import { useState, type ReactElement } from 'react';
import type { Base } from '@contrato/base';
import { frentes, projetos } from '@/dominio';
import { f, plural, tt, useT } from '@/i18n';
import { abrir, api, avisar, falhou, irPendencias, trocarBase, useLoja } from '@/loja';
import { faixa } from '@/mudou';
import { comecarCriacao } from '@/shell/criar';
import { Peca } from '@/ui/Peca';
import { Svg } from '@/ui/Svg';
import { BUSSOLA, NOTA, SETA_PARA } from '@/ui/icones-svg';
import { conectarVault } from './ajustes/vault';
import { Previa } from '@/ui/Previa';
import { Band, Cartao } from './entidade/Cartao';
import { teclas } from '@/ui/teclas';

// Quantos cartões de "Desde ontem" aparecem antes de pedir o resto.
const A_VISTA = 4;

async function verExemplo(): Promise<void> {
  const t = tt().telas.inicio;
  try { trocarBase(await api().exemplo()); avisar({ titulo: t.exemploAberto, detalhe: t.exemploDetalhe }); } catch (e) { falhou(e); }
}

export function Inicio(): ReactElement {
  const t = useT().telas.inicio;
  const base = useLoja(e => e.base) as Base, desde = useLoja(e => e.desde);
  const naSemana = useLoja(e => e.pendencias?.itens.filter(i => i.grupo === 'semana').length ?? 0);
  const [todas, setTodas] = useState(false);
  // Só o primeiro nome do perfil: "Bom dia, Marina".
  const nome = useLoja(e => e.sessao?.atual?.nome.trim().split(/\s+/)[0] ?? '');
  const h = new Date().getHours(), sauda = (h < 12 ? t.bomDia : h < 18 ? t.boaTarde : t.boaNoite) + (nome ? ', ' + nome : '');
  const fs = frentes(base), ps = projetos(base);
  if (!fs.length && !ps.length) {
    return (
      <>
        <div className="saudacao">
          <h2>{sauda}</h2>
          <p className="desde pu-lead">{t.vazio}</p>
        </div>
        <section aria-labelledby="t-comeco">
          <div className="cabeca-secao"><h3 id="t-comeco">{t.comeceAqui}</h3></div>
          <div className="comeco">
            <button type="button" className="comeco-card destaque" onClick={() => comecarCriacao('frente', 'raiz:frentes')}>
              <Peca chave="nova" cor="roxo" />
              <span className="comeco-rotulo">{t.recomendado}</span>
              <b>{t.primeiraFrente}</b>
              <span className="comeco-texto">{t.primeiraFrenteTexto}</span>
              <span className="comeco-acao">{t.criarFrente}<Svg de={SETA_PARA} /></span>
            </button>
            <button type="button" className="comeco-card" onClick={() => void conectarVault()}>
              <span className="comeco-ic"><Svg de={NOTA} /></span>
              <b>{t.trazerVault}</b>
              <span className="comeco-texto">{t.trazerVaultTexto}</span>
              <span className="comeco-acao">{t.conectarVault}<Svg de={SETA_PARA} /></span>
            </button>
            <button type="button" className="comeco-card" onClick={() => void verExemplo()}>
              <span className="comeco-ic"><Svg de={BUSSOLA} /></span>
              <b>{t.explorar}</b>
              <span className="comeco-texto">{t.explorarTexto}</span>
              <span className="comeco-acao">{t.abrirExemplo}<Svg de={SETA_PARA} /></span>
            </button>
          </div>
        </section>
        <p className="comeco-dica"><span><kbd>{teclas('Ctrl')}</kbd><kbd>K</kbd> {t.dicaBusca}</span><span><kbd>{teclas('Alt')}</kbd><kbd>N</kbd> {t.dicaCria}</span><span><kbd>{teclas('Ctrl')}</kbd><kbd>B</kbd> {t.dicaRecolhe}</span><span><kbd>{teclas('Ctrl')}</kbd><kbd>,</kbd> {t.dicaConfig}</span></p>
      </>
    );
  }
  // O "N mudaram desde ontem" virou a faixa: os projetos que mudaram, o mais recente primeiro.
  const mudaram = faixa(base, desde), n = mudaram.reduce((s, m) => s + m.n, 0);
  const contestadas = Object.values(base.entidades).filter(e => e.itens.some(([s]) => s === 'conflito'));
  const conflitos = contestadas.reduce((n, e) => n + e.itens.filter(([s]) => s === 'conflito').length, 0);
  return (
    <>
      <div className="saudacao">
        <h2>{sauda}</h2>
        {/* O que pede atenção agora, cada um levando ao seu lugar. */}
        <p className="desde">
          {naSemana > 0 ? <button type="button" onClick={irPendencias}>{plural(naSemana, t.vencem)}</button> : <span>{t.nadaVence}</span>}
          {contestadas[0] && <button type="button" onClick={() => abrir(contestadas[0]?.id ?? '')}><i className="ponto p-conflito" />{plural(conflitos, t.emConflito)}</button>}
        </p>
      </div>
      {mudaram.length > 0 && (
        <section aria-labelledby="t-desde">
          <div className="cabeca-secao"><h3 id="t-desde">{t.desdeOntem}</h3><span className="mono">{plural(mudaram.length, t.projetosMudaram)} · {plural(n, t.mudancas)}</span></div>
          <div className="bands">{(todas ? mudaram : mudaram.slice(0, A_VISTA)).map(m => <Band key={m.pr.id} pr={m.pr} mud={m} />)}</div>
          {!todas && mudaram.length > A_VISTA && <button type="button" className="btn mais-bands" onClick={() => setTodas(true)}>{f(t.verMais, { n: mudaram.length - A_VISTA })}</button>}
        </section>
      )}
      <div className="cabeca-secao"><h3 id="t-frentes">{t.frentes}</h3><span className="mono">{fs.length}</span></div>
      <div className="frentes">{fs.map(f => <Cartao key={f.id} f={f} />)}</div>
      {ps.length > 0 && (
        <section aria-labelledby="t-proj">
          <div className="cabeca-secao"><h3 id="t-proj">{t.projetos}</h3><span className="mono">{f(t.comMovimento, { n: ps.filter(p => p.atividade !== 'parado').length, total: ps.length })}</span></div>
          <div className="bands">{ps.map(p => <Band key={p.id} pr={p} />)}</div>
        </section>
      )}
      <Previa />
    </>
  );
}
