// Busca (Ctrl K) com o motor do agente: decisões e pendências, nomes e apelidos, a seção da nota e o texto das fontes, com filtros.
// Também roda comandos (ir, criar, trocar o tema, desfazer). Sem resultado, oferece tirar os filtros ou criar a nota. Diálogo do Ark UI (foco preso, Esc e clique fora fecham);
// a lista é um listbox ligado ao campo por aria-activedescendant, e Tab leva aos filtros.
import { Fragment, useEffect, useState, useSyncExternalStore, type ReactElement } from 'react';
import { Dialog } from '@ark-ui/react/dialog';
import { Portal } from '@ark-ui/react/portal';
import type { Base } from '@contrato/base';
import type { AchadoAgente, AfirmacaoBusca } from '@contrato/busca';
import { caminhoDe, ehNota } from '@/dominio';
import { f, tt, useT } from '@/i18n';
import { abrir, api, useLoja } from '@/loja';
import { ICONE_MUD } from '@/mudou';
import { meusNomes, quemRegistrou } from '@/pendencias';
import { comecarCriacao } from '@/shell/criar';
import { IconeNo } from '@/ui/IconeNo';
import { Svg } from '@/ui/Svg';
import { LUPA } from '@/ui/icones-svg';
import { teclas } from '@/ui/teclas';
import { comandos, comandosPara, type Comando } from './comandos';
import { SEM_FILTRO, TIPOS_FILTRO, marcas, resultadosBusca, termosDe, type Filtro, type Resultado } from './ranking';

// Estado da janela: `n` muda a cada abertura, para o campo recomeçar vazio mesmo com Ctrl K de novo.
let janela = { aberta: false, n: 0 };
const ouvintes = new Set<() => void>();
const definir = (aberta: boolean): void => { janela = { aberta, n: aberta ? janela.n + 1 : janela.n }; for (const o of ouvintes) o(); };

export const abrirBusca = (): void => definir(true);

// Fecha e, no quadro seguinte (quando o foco preso já soltou), roda `depois`: abrir a tela escolhida, ou voltar o foco ao botão Buscar.
function fecharBusca(depois: () => void = () => document.querySelector<HTMLElement>('.lado .busca')?.focus()): void {
  if (!janela.aberta) return;
  definir(false);
  requestAnimationFrame(() => { if (!janela.aberta) depois(); });
}

function Marcado({ t, ts }: { t: string; ts: string[] }): ReactElement {
  return <>{marcas(t, ts).map(([x, m], i) => (m ? <mark key={i}>{x}</mark> : x))}</>;
}

const dataCurta = (d: string): string => f(tt().dominio.quando.dataCurta, { d: d.slice(8, 10), m: d.slice(5, 7) });

function ItemAfirmacao({ a, base, ts }: { a: AfirmacaoBusca; base: Base; ts: string[] }): ReactElement {
  const t = useT().busca;
  const perfil = useLoja(e => e.sessao?.atual?.nome ?? '');
  const texto = <Marcado t={a.texto} ts={ts} />;
  return (
    <>
      <Svg de={ICONE_MUD[a.tipo]} />
      <span className="bt">
        <span>{a.substituida ? <s>{texto}</s> : texto}</span>
        <small>{base.entidades[a.entidade]?.titulo} · {quemRegistrou(a.quemDisse, meusNomes(base, perfil))} · {dataCurta(a.data)}{a.trocadaPor && f(t.trocadaPor, { por: a.trocadaPor })}</small>
      </span>
      <span className={'selo' + (a.substituida ? ' sub' : '')}>{a.substituida ? t.substituida : t.selo[a.tipo]}</span>
    </>
  );
}

function ItemEntidade({ r, base, ts }: { r: Resultado; base: Base; ts: string[] }): ReactElement | null {
  const t = useT().busca;
  const e = base.entidades[r.id];
  if (!e) return null;
  const caminho = caminhoDe(base, e.id).slice(0, -1).map(id => base.entidades[id]?.titulo).filter(Boolean).join(' › ');
  const detalhe = r.trecho !== undefined ? <>{r.fonte && r.fonte + ' · '}<Marcado t={r.trecho} ts={ts} /></>
    : r.apelido ? <>{t.tambemChamado} <Marcado t={r.apelido} ts={ts} /></> : caminho;
  return (
    <>
      <IconeNo e={e} />
      <span className="bt">
        <span><Marcado t={e.titulo} ts={ts} />{r.secao && <span className="sec"> › <Marcado t={r.secao} ts={ts} /></span>}</span>
        {detalhe && <small>{detalhe}</small>}
      </span>
    </>
  );
}

function Caixa(): ReactElement {
  const t = useT().busca;
  const base = useLoja(e => e.base) as Base;
  const recentes = useLoja(e => e.recentes);
  const vista = useLoja(e => e.vista);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const [filtro, setFiltro] = useState<Filtro>(SEM_FILTRO);
  const [afirmacoes, setAfirmacoes] = useState<AfirmacaoBusca[]>([]);
  // O motor do agente responde depois do ranking local; a resposta vale só para a consulta que a pediu.
  const [agente, setAgente] = useState<{ q: string; achados: AchadoAgente[] | null }>({ q: '', achados: null });
  const ts = termosDe(q);

  useEffect(() => { api().afirmacoes().then(setAfirmacoes, () => undefined); }, []);
  useEffect(() => {
    if (!q.trim()) return;
    let vivo = true;
    const t = setTimeout(() => { api().buscarAgente(q).then(achados => { if (vivo) setAgente({ q, achados }); }, () => undefined); }, 180);
    return () => { vivo = false; clearTimeout(t); };
  }, [q]);

  const res = resultadosBusca(base, q, recentes, filtro, { afirmacoes, agente: agente.q === q ? agente.achados : null });
  // Os comandos vêm primeiro quando o texto é um pedido (bate com eles e com nenhum nome da base); senão, no fim.
  const [todos] = useState(comandos);
  const cmds = filtro.tipo === 'tudo' && !filtro.em && !filtro.semana ? comandosPara(q, todos) : [];
  const antes = q.trim().length > 1 && !res.some(r => !r.a && r.trecho === undefined) ? cmds.length : 0;
  const total = res.length + cmds.length, atual = Math.min(sel, Math.max(0, total - 1));
  const comandoEm = (j: number): Comando | undefined => (antes ? cmds[j] : cmds[j - res.length]);
  const titulo = q.trim();
  // O lugar aberto que pode virar filtro: a frente ou o projeto mais perto da tela atual.
  const em = vista.tipo === 'entidade' ? vista.caminho.filter(id => base.entidades[id] && !ehNota(base.entidades[id])).at(-1) ?? null : null;
  const comFiltro = filtro.tipo !== 'tudo' || !!filtro.em || filtro.semana;

  useEffect(() => { document.getElementById('bi' + atual)?.scrollIntoView({ block: 'nearest' }); }, [atual, q, filtro]);

  const mudarFiltro = (f: Filtro): void => { setFiltro(f); setSel(0); };
  const escolher = (r: Resultado | undefined): void => {
    if (!r) return;
    fecharBusca(() => abrir(r.id, undefined, undefined, r.secao));
  };
  const rodar = (c: Comando): void => fecharBusca(c.rodar);
  const criar = (): void => {
    if (!titulo) return;
    fecharBusca(() => comecarCriacao('nota', 'entrada', titulo));
  };
  const tecla = (ev: React.KeyboardEvent<HTMLInputElement>): void => {
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      if (total) setSel((atual + (ev.key === 'ArrowDown' ? 1 : total - 1)) % total);
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      const c = comandoEm(atual);
      if (c) rodar(c); else if (res.length) escolher(res[atual - antes]); else criar();
    }
  };

  const listaComandos = cmds.length > 0 && (
    <>
      <div className="busca-grupo" role="presentation">{t.grupoComandos}</div>
      {cmds.map((c, k) => {
        const j = antes ? k : res.length + k;
        return (
          <div key={c.id} className="busca-item" role="option" id={'bi' + j} aria-selected={j === atual} onClick={() => rodar(c)} onMouseMove={() => { if (j !== atual) setSel(j); }}>
            <Svg de={c.icone} /><span className="bt"><span>{c.titulo}</span></span>
            {c.teclas && <span className="atalho">{teclas(c.teclas).split(' ').map(x => <kbd key={x}>{x}</kbd>)}</span>}
          </div>
        );
      })}
    </>
  );

  return (
    <>
      <div className="busca-campo">
        <Svg de={LUPA} />
        <input id="buscaIn" type="search" placeholder={t.placeholder} autoComplete="off" spellCheck={false} autoFocus
          role="combobox" aria-expanded="true" aria-controls="buscaLista" aria-autocomplete="list" aria-activedescendant={total ? 'bi' + atual : ''}
          value={q} onChange={ev => { setQ(ev.target.value); setSel(0); }} onKeyDown={tecla} />
      </div>
      <div className="busca-filtros" role="group" aria-label={t.filtrarAria}>
        {TIPOS_FILTRO.map(k => (
          <button key={k} type="button" aria-pressed={filtro.tipo === k} onClick={() => mudarFiltro({ ...filtro, tipo: k })}>{t.filtro[k]}</button>
        ))}
        <span className="sep" aria-hidden="true" />
        {em && <button type="button" aria-pressed={filtro.em === em} title={f(t.soEm, { nome: base.entidades[em]?.titulo ?? '' })} onClick={() => mudarFiltro({ ...filtro, em: filtro.em ? null : em })}>{f(t.em, { nome: base.entidades[em]?.titulo ?? '' })}</button>}
        <button type="button" aria-pressed={filtro.semana} onClick={() => mudarFiltro({ ...filtro, semana: !filtro.semana })}>{t.semana}</button>
      </div>
      <div id="buscaLista" role="listbox" aria-label={t.resultados}>
        {antes > 0 && listaComandos}
        {res.map((r, k) => {
          const j = k + antes;
          return (
            <Fragment key={j}>
              {res[k - 1]?.grupo !== r.grupo && <div className="busca-grupo" role="presentation">{r.grupo}</div>}
              <div className="busca-item" role="option" id={'bi' + j} aria-selected={j === atual} onClick={() => escolher(r)} onMouseMove={() => { if (j !== atual) setSel(j); }}>
                {r.a ? <ItemAfirmacao a={r.a} base={base} ts={ts} /> : <ItemEntidade r={r} base={base} ts={ts} />}
              </div>
            </Fragment>
          );
        })}
        {!antes && listaComandos}
        {!total && (
          <div className="busca-vazia">
            <b>{f(t.nadaCom, { q: titulo })}{comFiltro && t.nessesFiltros}</b>
            <p>{comFiltro ? t.tirarFiltros : t.semResultado}</p>
            {comFiltro && <button type="button" className="btn" onClick={() => { mudarFiltro(SEM_FILTRO); document.getElementById('buscaIn')?.focus(); }}>{t.buscarTudo}</button>}
            {titulo && <button type="button" className="btn" onClick={criar}>{f(t.criarNota, { q: titulo })}</button>}
          </div>
        )}
      </div>
      <div className="busca-pe"><span><kbd>↑</kbd><kbd>↓</kbd> {t.pe.escolhe}</span><span><kbd>Enter</kbd> {t.pe.abre}</span><span><kbd>Tab</kbd> {t.pe.filtros}</span><span><kbd>Esc</kbd> {t.pe.fecha}</span></div>
    </>
  );
}

export function Busca(): ReactElement {
  const t = useT().busca;
  const { aberta, n } = useSyncExternalStore(cb => { ouvintes.add(cb); return () => ouvintes.delete(cb); }, () => janela);
  return (
    <Dialog.Root open={aberta} onOpenChange={d => { if (!d.open) fecharBusca(); }} restoreFocus={false} lazyMount unmountOnExit>
      <Portal>
        <Dialog.Positioner className="busca-fundo">
          <Dialog.Content className="busca-caixa" aria-label={t.buscar}><Caixa key={n} /></Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
