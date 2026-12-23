// A visão de uma frente, subfrente ou projeto: o resumo, o que mora dentro e as fontes. Sem markdown.
import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactElement, type ReactNode } from 'react';
import type { Base, Entidade as Ent } from '@contrato/base';
import { ROTULO, caminhoDe, ehNota, filhosDe, fraseDe, lugaresDe, quandoMudou } from '@/dominio';
import { f, useT } from '@/i18n';
import { abrir, pedidoPropriedadesFeito, useLoja } from '@/loja';
import { comecarCriacao, type TipoNovo } from '@/shell/criar';
import { SecaoCodigo } from '@/codigo/SecaoCodigo';
import { Afirmacoes } from './entidade/Afirmacoes';
import { Fontes } from '@/fontes/Fontes';
import { Historico } from '@/historico/Historico';
import { Previa } from '@/ui/Previa';
import { Svg } from '@/ui/Svg';
import { AJUSTES, ATALHO, NOTA, PENA } from '@/ui/icones-svg';
import { Cabecalho } from './Cabecalho';
import { Cartao } from './entidade/Cartao';
import { Config } from './entidade/Config';
import { Organograma, SecaoSub } from './entidade/blocos';
import '@/estilos/entidade.css';

// O que se pode criar dentro: nota e subfrente em qualquer lugar, pessoa só fora dos projetos, só nota na Entrada.
const tiposEm = (e: Ent): TipoNovo[] => (e.id === 'entrada' ? ['nota'] : e.tipo === 'projeto' ? ['nota', 'subfrente'] : ['nota', 'subfrente', 'pessoa']);

function Secao({ titulo, extra, children }: { titulo: string; extra?: ReactNode; children: ReactNode }): ReactElement {
  return <section className="bloco-visao"><div className="cabeca-secao"><h3>{titulo}</h3>{extra}</div>{children}</section>;
}

export function Entidade({ id }: { id: string }): ReactElement | null {
  const base = useLoja(s => s.base) as Base;
  const t = useT().telas.entidade;
  const vista = useLoja(s => s.vista);
  const [config, setConfig] = useState(false);
  const pedidoProps = useLoja(s => s.propriedades);
  const engrenagem = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (pedidoProps) { setConfig(true); pedidoPropriedadesFeito(); } }, [pedidoProps]);
  const e = base.entidades[id];
  if (!e) return null;
  const caminho = vista.tipo === 'entidade' && vista.id === id ? vista.caminho : caminhoDe(base, id);
  const fl = filhosDe(base, e), lugares = lugaresDe(base, id);
  const sub = fl.filter(x => !ehNota(x)), pessoas = fl.filter(x => x.tipo === 'pessoa'), notas = fl.filter(x => x.tipo === 'nota');
  const novo = (tipo: TipoNovo): ReactElement => <button type="button" className="icone-btn" onClick={() => comecarCriacao(tipo, e.id)}>{t.novo[tipo]}</button>;
  const fechar = (voltarFoco: boolean): void => { setConfig(false); if (voltarFoco) engrenagem.current?.focus(); };
  const botao = (
    <>
      <button type="button" ref={engrenagem} className="icone-btn config-btn" aria-haspopup="dialog" aria-expanded={config} aria-label={t.propriedadesAria} onClick={() => setConfig(!config)}><Svg de={AJUSTES} /></button>
      {config && <Config e={e} caminho={caminho} ancora={engrenagem} aoFechar={fechar} />}
    </>
  );
  return (
    <>
      <Cabecalho e={e} config={botao} />
      {fraseDe(e) && <p className="frase-visao">{fraseDe(e)}</p>}
      {lugares.length > 1 && <p className="lugares"><Svg de={ATALHO} />{f(t.estaEm, { lugares: lugares.join(t.eEm), n: lugares.length === 2 ? t.dois : lugares.length })}</p>}
      {e.itens.length > 0 && (
        <section className="bloco-visao resumo-ia animar">
          <div className="cabeca-secao"><h3>{t.resumo}</h3><span className="feito-ia"><Svg de={PENA} /><span>{f(t.mudou, { quando: quandoMudou(e.mudouEm) })}</span></span></div>
          <ul className="lista-atencao">
            {e.itens.map(([st, x], i) => <li key={i} style={{ '--i': i } as CSSProperties}><i className={'ponto p-' + st} /><span>{x}<span className={'estado e-' + st}>{ROTULO[st]}</span></span></li>)}
          </ul>
        </section>
      )}
      {e.tipo === 'projeto' && <SecaoCodigo projeto={e} />}
      {/* Só projetos (como Clientes): os cartões. Senão, cada subfrente mostra o que tem dentro, para não abrir caixa por caixa. */}
      {sub.length > 0 && sub.every(x => x.tipo === 'projeto')
        ? <Secao titulo={t.projetos}><div className="frentes">{sub.map(x => <Cartao key={x.id} f={x} caminho={[...caminho, x.id]} />)}</div></Secao>
        : sub.map(x => <SecaoSub key={x.id} x={x} ch={[...caminho, x.id]} />)}
      {pessoas.length > 0 && (
        <Secao titulo={t.pessoas}>
          {e.hierarquia
            ? <Organograma ps={pessoas} ch={caminho} />
            : <div className="chips">{pessoas.map(x => <button key={x.id} type="button" className="chip" onClick={() => abrir(x.id, [...caminho, x.id])}><span className="av-p" aria-hidden="true">{x.titulo[0]}</span>{x.titulo}</button>)}</div>}
        </Secao>
      )}
      {!fl.length && <div className="vazio-visao">{t.nada}{tiposEm(e).map(t => <Fragment key={t}>{novo(t)}</Fragment>)}</div>}
      {e.tipo === 'projeto' && <Afirmacoes projeto={e.id} />}
      {notas.length > 0 && (
        <Secao titulo={t.notas} extra={novo('nota')}>
          <ul className="notas">
            {notas.map(x => (
              <li key={x.id}>
                <button type="button" className="nota-linha" onClick={() => abrir(x.id, [...caminho, x.id])}>
                  <Svg de={NOTA} /><span className="nt">{x.titulo}</span><span className="rotulo">{quandoMudou(x.mudouEm)}</span>{x.frase && <small>{x.frase}</small>}
                </button>
              </li>
            ))}
          </ul>
        </Secao>
      )}
      <Fontes entidade={id} />
      <Historico entidade={id} />
      <Previa />
    </>
  );
}
