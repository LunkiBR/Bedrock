// A trilha no topo: Início › lugar › lugar. O lugar atual é texto; com mais de quatro níveis, o meio vira "…".
// A setinha entre dois lugares abre os lugares ao lado; o "…" lista os níveis escondidos.
import { Fragment, useState, type ReactElement } from 'react';
import type { Base } from '@contrato/base';
import { caminhoDe, nomeDe } from '@/dominio';
import { f, useT } from '@/i18n';
import { abrir, irInicio, useLoja } from '@/loja';
import { Svg } from '@/ui/Svg';
import { IconeNo } from '@/ui/IconeNo';
import { CASA, GRAFO, NUVEM, OK, PENDENCIAS, SETA_D } from '@/ui/icones-svg';
import { irmaosNaTrilha, ordenarArvore } from './arvore';
import { lerLado } from './estadoLado';
import { Menu, MenuFlutuante } from './MenuFlutuante';

// Qual botão da trilha tem o menu aberto: 'irmaos' (a setinha antes do nível k) ou 'meio' (o "…").
type Aberto = { tipo: 'irmaos'; k: number } | { tipo: 'meio' };

const Sep = (): ReactElement => <span className="sep-trilha" aria-hidden="true"><Svg de={SETA_D} /></span>;

export function Trilha(): ReactElement {
  const t = useT().shell.trilha;
  const base = useLoja(s => s.base) as Base;
  const vista = useLoja(s => s.vista);
  const [aberto, setAberto] = useState<Aberto | null>(null);
  const casa = (atual: boolean): ReactElement => atual
    ? <span className="seg atual casa"><Svg de={CASA} /><span>{t.inicio}</span></span>
    : <button type="button" className="seg casa" aria-label={t.inicio} title={t.inicio} onClick={irInicio}><Svg de={CASA} /></button>;

  let conteudo: ReactElement;
  let menu: ReactElement | null = null;
  if (vista.tipo === 'inicio') conteudo = casa(true);
  else if (vista.tipo === 'grafo') conteudo = <>{casa(false)}<Sep /><span className="seg atual" aria-current="page"><Svg de={GRAFO} /><span>{t.grafo}</span></span></>;
  else if (vista.tipo === 'pendencias') conteudo = <>{casa(false)}<Sep /><span className="seg atual" aria-current="page"><Svg de={PENDENCIAS} /><span>{t.pendencias}</span></span></>;
  else if (vista.tipo === 'chegou') conteudo = <>{casa(false)}<Sep /><span className="seg atual" aria-current="page"><Svg de={NUVEM} /><span>{t.chegou}</span></span></>;
  else {
    const c = vista.tipo === 'entidade' ? vista.caminho : vista.de ? caminhoDe(base, vista.de) : [];
    const n = c.length;
    const mostrar: (number | 'meio')[] = n > 4 ? [0, 'meio', n - 2, n - 1] : c.map((_, i) => i);
    const fechar = (): void => setAberto(null);
    const alternar = (a: Aberto): void => setAberto(atual => (atual?.tipo === a.tipo && (a.tipo === 'meio' || (atual.tipo === 'irmaos' && atual.k === a.k)) ? null : a));
    // A setinha antes do nível k: abre os lugares ao lado dele.
    const sep = (k: number): ReactElement => {
      const e = base.entidades[c[k] ?? ''], aqui = aberto?.tipo === 'irmaos' && aberto.k === k;
      return (
        <button type="button" className="sep-trilha" data-ancora-menu aria-haspopup="menu" aria-expanded={aqui} aria-label={f(t.ladoDe, { nome: e ? nomeDe(e) : '' })} title={t.ladoDica} onClick={() => alternar({ tipo: 'irmaos', k })}><Svg de={SETA_D} /></button>
      );
    };
    conteudo = (
      <>
        {casa(false)}
        {mostrar.map(k => {
          if (k === 'meio') {
            return (
              <Fragment key="meio">
                {sep(1)}
                <button type="button" className="seg" data-trilha-meio data-ancora-menu aria-haspopup="menu" aria-expanded={aberto?.tipo === 'meio'} aria-label={f(t.maisNiveis, { n: n - 3 })} title={c.slice(1, n - 2).map(id => { const x = base.entidades[id]; return x ? nomeDe(x) : undefined; }).join(' › ')} onClick={() => alternar({ tipo: 'meio' })}>…</button>
              </Fragment>
            );
          }
          const e = base.entidades[c[k] ?? ''];
          if (!e) return null;
          const dentro = <><IconeNo e={e} /><span>{nomeDe(e)}</span></>;
          const ehAtual = k === n - 1 && vista.tipo === 'entidade';
          return (
            <Fragment key={e.id + k}>
              {sep(k)}
              {ehAtual
                ? <span className="seg atual" aria-current="page">{dentro}</span>
                : <button type="button" className="seg" onClick={() => abrir(e.id, c.slice(0, k + 1))}>{dentro}</button>}
            </Fragment>
          );
        })}
        {vista.tipo === 'pr' && <><Sep /><span className="seg atual" aria-current="page"><span>#{vista.numero}</span></span></>}
      </>
    );
    if (aberto) {
      // Itens do menu: o lugar, com a peça, e o OK no que é o caminho atual; cada nível do "…" entra um pouco mais.
      const item = (id: string, cam: string[], atual: boolean, nivel = 0): ReactElement | null => {
        const x = base.entidades[id];
        if (!x) return null;
        return (
          <Menu.Item key={id} value={id} {...(atual ? { 'aria-current': 'true' as const } : {})} {...(nivel ? { style: { paddingLeft: 10 + nivel * 14 } } : {})} onSelect={() => { fechar(); abrir(id, cam); }}>
            <IconeNo e={x} /><span className="nome-ent">{nomeDe(x)}</span><Svg de={OK} />
          </Menu.Item>
        );
      };
      const botao = (): HTMLElement | null => document.querySelector<HTMLElement>(aberto.tipo === 'meio' ? '[data-trilha-meio]' : '.sep-trilha[aria-expanded="true"]');
      let lista: ReactElement[], rotulo: string | null = null, destaque: string | undefined;
      if (aberto.tipo === 'meio') lista = c.slice(1, n - 2).map((id, j) => item(id, c.slice(0, j + 2), false, j)).filter((x): x is ReactElement => !!x);
      else {
        const { rotulo: r, lista: irmaos } = irmaosNaTrilha(base, c, aberto.k), acima = c.slice(0, aberto.k);
        rotulo = r;
        destaque = c[aberto.k];
        lista = ordenarArvore(irmaos, lerLado().ordem).map(x => item(x.id, [...acima, x.id], x.id === c[aberto.k])).filter((x): x is ReactElement => !!x);
      }
      // O menu abre embaixo do botão, 6 px abaixo e 6 px à esquerda (a seta e o texto ficam alinhados com o menu).
      menu = (
        <MenuFlutuante
          ancora={() => { const r = botao()?.getBoundingClientRect(); return { x: r?.x ?? 0, y: r?.y ?? 0, width: r?.width ?? 0, height: r?.height ?? 0 }; }}
          deslocamento={{ mainAxis: 6, crossAxis: -6 }} classe="lista" rotulo={aberto.tipo === 'meio' ? t.niveisEscondidos : t.ladoDica}
          {...(destaque ? { destaque } : {})} aoFechar={fechar} devolverFoco={botao}
        >
          {rotulo && <div className="rotulo">{rotulo}</div>}
          {lista}
        </MenuFlutuante>
      );
    }
  }
  return <nav className="trilha" aria-label={t.voceEsta}>{conteudo}{menu}</nav>;
}
