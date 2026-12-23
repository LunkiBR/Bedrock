// O grafo em faixas: um cartão por frente, com os projetos dela, e fios entre os projetos que se ligam (por link ou por menção).
// Passar o mouse num projeto acende os fios dele e diz o porquê; clicar numa frente a abre na largura toda; clicar num projeto o abre.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactElement, type ReactNode, type RefObject } from 'react';
import { HUE, type Base } from '@contrato/base';
import { f as fmt, plural, useT } from '@/i18n';
import { abrir, useLoja } from '@/loja';
import { comecarCriacao } from '@/shell/criar';
import { Ficha, Peca } from '@/ui/Peca';
import { Svg } from '@/ui/Svg';
import { FECHAR } from '@/ui/icones-svg';
import { comTransicao } from '@/ui/transicao';
import { fio } from '@/grafo/fios';
import { construir, forte, ligacoesDe, porque, textoLigacao, type Faixa, type Ligacao } from '@/grafo/modelo';
import { melhorPosicao, type Ret } from '@/grafo/posicao';
import { ModoGrafo, type TipoGrafo } from './ModoGrafo';
import { Oraculo } from './Oraculo';

// Espera antes de acender: a primeira dica deixa o mouse parar; trocar de peça com uma dica aberta (ou fechada há pouco) é mais ligeiro.
const ESPERA = { primeira: 320, troca: 180, saida: 140 };
const caixa = (el: Element): Ret => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
const MAX_FIOS = 18; // em repouso; mais que isso vira emaranhado
const matiz = (cor: keyof typeof HUE | undefined): CSSProperties => ({ '--h': HUE[cor ?? 'roxo'] }) as CSSProperties;

// Dois grafos da mesma base: as faixas (o padrão) e o Oráculo (anel e árvore).
export function Grafo(): ReactElement {
  const [tipo, setTipo] = useState<TipoGrafo>('faixas');
  const seletor = <ModoGrafo modo={tipo} aoMudar={setTipo} />;
  return tipo === 'oraculo' ? <Oraculo seletor={seletor} /> : <Faixas seletor={seletor} />;
}

// Quantas colunas de cartões cabem na mesa.
const LARGURA = 248, VAO = 44;
function useColunas(mesa: RefObject<HTMLElement | null>): number {
  const [n, setN] = useState(4);
  useLayoutEffect(() => {
    const el = mesa.current;
    if (!el) return;
    const medir = (): void => setN(Math.max(1, Math.floor((el.clientWidth + VAO) / (LARGURA + VAO))));
    medir();
    const o = new ResizeObserver(medir);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return n;
}

// Os fios entre projetos, por trás dos cartões: saem da borda do cartão, na altura da linha do projeto. Em repouso aparece só a ligação mais forte de
// cada projeto (com centenas de fios nada se lê); `foco` acende todos os dele; `calado` apaga todos.
function Fios({ ligacoes, mesa, foco, calado, arranjo }: { ligacoes: Ligacao[]; mesa: RefObject<HTMLElement | null>; foco: string | null; calado: boolean; arranjo: string }): ReactElement {
  const [d, setD] = useState<{ w: number; h: number; fios: { l: Ligacao; d: string; pontas: [number, number][] }[] }>({ w: 0, h: 0, fios: [] });
  useLayoutEffect(() => {
    const el = mesa.current;
    if (!el) return;
    const medir = (): void => {
      const m = el.getBoundingClientRect(), onde = new Map<string, { linha: Ret; cartao: Ret }>();
      for (const x of el.querySelectorAll<HTMLElement>('.gr-proj')) {
        const id = x.dataset['id'], c = x.closest('.gr-frente');
        if (!id || !c || onde.has(id)) continue;
        const r = caixa(x), k = caixa(c);
        onde.set(id, { linha: { ...r, x: r.x - m.left, y: r.y - m.top }, cartao: { ...k, x: k.x - m.left, y: k.y - m.top } });
      }
      setD({ w: m.width, h: m.height, fios: ligacoes.flatMap(l => { const a = onde.get(l.a), b = onde.get(l.b); return a && b ? [{ l, ...fio(a, b, m.width) }] : []; }) });
    };
    medir();
    const o = new ResizeObserver(medir);
    o.observe(el);
    return () => o.disconnect();
  }, [ligacoes.length, arranjo]);
  const peso = (l: Ligacao): number => l.links * 2 + l.mencoes, fortes = new Set<Ligacao>(), vistos = new Set<string>();
  for (const l of ligacoes.slice().sort((x, y) => peso(y) - peso(x))) if (fortes.size < MAX_FIOS && (!vistos.has(l.a) || !vistos.has(l.b))) { fortes.add(l); vistos.add(l.a); vistos.add(l.b); }
  return (
    <svg className={'gr-fios' + (foco || calado ? ' calados' : '')} width={d.w} height={d.h} aria-hidden="true">
      {d.fios.map(({ l, d: caminho, pontas }) => (
        <g key={l.a + '|' + l.b} className={(l.links ? 'link' : 'texto') + (fortes.has(l) ? '' : ' fraco') + (foco && (l.a === foco || l.b === foco) ? ' aceso' : '')}>
          <path d={caminho} />
          {pontas.map(([x, y], k) => <circle key={k} cx={x} cy={y} r="3" />)}
        </g>
      ))}
    </svg>
  );
}

function Faixas({ seletor }: { seletor: ReactNode }): ReactElement {
  const base = useLoja(e => e.base) as Base;
  const t = useT().grafo;
  const g = construir(base);
  const [aberta, setAberta] = useState<string | null>(null);
  const [tecnicaId, setTecnicaId] = useState<string | null>(null);
  const [foco, setFoco] = useState<{ id: string; alvo: Ret } | null>(null);
  const raiz = useRef<HTMLDivElement>(null), mesa = useRef<HTMLElement>(null), dicaEl = useRef<HTMLDivElement>(null);
  const nCol = useColunas(mesa);
  const mira = useRef<string | null>(null), atual = useRef<string | null>(null), intencao = useRef(0), apagouEm = useRef(-1e9);
  const tecnica = g.tecnicas.find(t => t.id === tecnicaId) ?? null;
  // Uma frente que sumiu da base (apagada em outro lugar) não fica "aberta".
  const frenteAberta = g.faixas.find(f => f.id === aberta) ?? null;

  useEffect(() => () => clearTimeout(intencao.current), []);

  const mirar = (id: string | null, el: Element | null): void => {
    if (id === mira.current) return;
    mira.current = id;
    clearTimeout(intencao.current);
    if (id === atual.current) return;
    const curta = atual.current !== null || performance.now() - apagouEm.current < 500;
    intencao.current = window.setTimeout(() => {
      if (!id) apagouEm.current = performance.now();
      atual.current = id;
      setFoco(id && el ? { id, alvo: caixa(el) } : null);
    }, !id ? ESPERA.saida : curta ? ESPERA.troca : ESPERA.primeira);
  };
  const aoMirar = (ev: { target: EventTarget }): void => {
    const el = (ev.target as HTMLElement).closest('[data-id]');
    mirar(el?.getAttribute('data-id') ?? null, el);
  };

  const abrirFrente = (id: string | null): void => {
    const antes = aberta;
    comTransicao([], () => setAberta(id));
    // O foco acompanha: quem abre ou fecha cai no cabeçalho da frente, não no corpo da página.
    const alvo = id ?? antes;
    if (alvo) requestAnimationFrame(() => raiz.current?.querySelector<HTMLElement>(`[data-frente="${CSS.escape(alvo)}"] .gr-cab-btn`)?.focus());
  };
  useEffect(() => {
    if (!aberta && !tecnicaId) return;
    const tecla = (ev: KeyboardEvent): void => {
      if (ev.key !== 'Escape' || ev.defaultPrevented || document.querySelector('.menu:not([hidden]), [role="dialog"][data-state="open"], dialog[open]')) return;
      ev.preventDefault();
      if (tecnicaId) setTecnicaId(null); else abrirFrente(null);
    };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  });

  // Quem acende: o foco manda; sem foco, vale o filtro. Frente acende com seus projetos; projeto, com quem ele se liga.
  const fid = foco?.id ?? null;
  const frentesDe = (id: string): string[] => g.faixas.filter(f => f.projetos.some(p => p.id === id)).map(f => f.id);
  let vivos: Set<string> | null = null;
  let liga = new Map<string, Ligacao>();
  if (fid) {
    const f = g.faixas.find(x => x.id === fid);
    if (f) vivos = new Set([f.id, ...f.projetos.map(p => p.id)]);
    else {
      liga = new Map(ligacoesDe(g, fid).map(l => [l.outro, l]));
      const ids = [fid, ...liga.keys()];
      vivos = new Set([...ids, ...ids.flatMap(frentesDe)]);
    }
  } else if (tecnica) {
    const v = new Set<string>();
    for (const f of g.faixas) { const com = f.projetos.filter(p => forte(tecnica, p.id)); if (com.length) { v.add(f.id); com.forEach(p => v.add(p.id)); } }
    vivos = v;
  }
  const apaga = (id: string): string => (vivos && !vivos.has(id) ? ' apagado' : '');

  // A dica fica ao lado da peça, onde cobre menos do que está aceso; mede depois de pintar.
  useLayoutEffect(() => {
    const el = dicaEl.current, r = raiz.current;
    if (!el || !r || !foco) return;
    const acesos = [...r.querySelectorAll<HTMLElement>('[data-id]:not(.apagado)')].filter(x => x.dataset['id'] !== foco.id && getComputedStyle(x).opacity !== '0').concat([...r.querySelectorAll<HTMLElement>('.gr-topo h2, .gr-topo p')]).map(caixa).filter(c => c.w > 0);
    // A área é a da tela do grafo, não a da janela: a lateral cobriria a dica.
    const area = r.closest('main')?.getBoundingClientRect();
    const cartao = r.querySelector(`.gr-proj[data-id="${CSS.escape(foco.id)}"]`)?.closest('.gr-frente');
    const p = melhorPosicao(foco.alvo, { w: el.offsetWidth, h: el.offsetHeight }, acesos, { x: area?.left ?? 0, y: area?.top ?? 0, w: area?.width ?? innerWidth, h: area?.height ?? innerHeight }, 10, cartao ? caixa(cartao) : undefined);
    el.style.translate = `${p.x}px ${p.y}px`;
  }, [foco]);

  if (!g.faixas.length) return (
    <section className="gr-vazio">
      <Peca chave="nova" cor="roxo" />
      <h2>{t.vazioTitulo}</h2>
      <p>{t.vazio}</p>
      <button type="button" className="btn primario" onClick={() => comecarCriacao('frente', 'raiz:frentes')}>{t.criarFrente}</button>
    </section>
  );

  const lugarDoFoco = fid ? g.faixas.flatMap(f => f.projetos).find(p => p.id === fid) : undefined;
  const lig = lugarDoFoco ? ligacoesDe(g, fid as string).slice(0, 3) : [];
  const titulo = (id: string): string => base.entidades[id]?.titulo ?? id;

  let status: ReactElement;
  if (tecnica) {
    const ps = g.faixas.flatMap(f => f.projetos).filter(p => forte(tecnica, p.id)).length;
    status = <><b className="tec">{tecnica.nome}</b> {fmt(t.statusTecnica, { projetos: plural(ps, t.projetos) })}</>;
  } else if (frenteAberta) {
    status = <><b>{frenteAberta.titulo}</b>{fmt(t.statusFrente, { projetos: plural(frenteAberta.projetos.length, t.projetos), notas: plural(frenteAberta.notas, t.notas) })}</>;
  } else status = !g.ligacoes.length ? <>{fmt(t.resumoSemFios, { notas: plural(g.notas, t.notas), frentes: plural(g.faixas.filter(f => f.e).length, t.frentes) })}</> : <>{fmt(t.resumo, { notas: plural(g.notas, t.notas), frentes: plural(g.faixas.filter(f => f.e).length, t.frentes), ligacoes: plural(g.ligacoes.length, t.ligacoes) })} {t.statusPadrao}</>;

  const comProjetos = g.faixas.filter(f => f.projetos.length), semProjetos = g.faixas.filter(f => !f.projetos.length);
  // Os cartões vão, na ordem da base, para a coluna que estiver mais curta; a frente aberta sai da grade e ocupa a largura toda.
  const colunas: Faixa[][] = Array.from({ length: Math.min(nCol, Math.max(comProjetos.length, 1)) }, () => []);
  const alturas = colunas.map(() => 0);
  for (const f of comProjetos) {
    if (f.id === aberta) continue;
    const k = alturas.indexOf(Math.min(...alturas));
    colunas[k]?.push(f);
    alturas[k] = (alturas[k] ?? 0) + 92 + f.projetos.length * 44 + f.grupos.filter(x => x.nome).length * 30;
  }
  const nLig = (id: string): number => g.ligacoes.filter(l => l.a === id || l.b === id).length;

  const cartao = (f: Faixa): ReactElement => {
    const eAberta = f.id === aberta;
    const comTec = tecnica && !fid ? f.projetos.filter(p => forte(tecnica, p.id)).length : -1;
    const meta = comTec >= 0 ? (comTec ? fmt(t.deTotal, { n: comTec, total: plural(f.projetos.length, t.projetos) }) : t.nenhumProjeto) : `${plural(f.projetos.length, t.projetos)} · ${plural(f.notas, t.notas)}`;
    return (
      <article key={f.id} className={'gr-frente' + (eAberta ? ' aberta' : '')} data-frente={f.id} aria-label={f.titulo} style={{ ...matiz(f.e?.cor), viewTransitionName: 'gr-' + g.faixas.indexOf(f) }}>
        <header className="gr-cab">
          <button type="button" className={'gr-cab-btn' + apaga(f.id)} data-id={f.id} aria-expanded={eAberta} onClick={() => abrirFrente(eAberta ? null : f.id)}>
            <Peca chave={f.e?.icone} cor={f.e?.cor} />
            <span className="gr-txt"><span className="gr-nome">{f.titulo}</span><span className="gr-meta">{meta}</span></span>
          </button>
          {eAberta && f.e && <button type="button" className="btn" onClick={() => abrir(f.id)}>{fmt(t.irPara, { nome: f.titulo })}</button>}
          {eAberta && <button type="button" className="icone-btn" aria-label={fmt(t.fechar, { nome: f.titulo })} onClick={() => abrirFrente(null)}><Svg de={FECHAR} /></button>}
        </header>
        {f.grupos.map(gr => (
          <div key={gr.nome} className="gr-grupo">
            {gr.nome && <div className="gr-sub">{gr.nome}</div>}
            {gr.projetos.map(p => {
              const l = liga.get(p.id), com = tecnica && !fid && forte(tecnica, p.id), k = nLig(p.id);
              const cls = 'gr-proj' + apaga(p.id) + (l ? (l.links ? ' liga-link' : ' liga-texto') : '') + (com ? ' tem-tec' : '');
              const sub = l ? textoLigacao(l) : com ? fmt(t.deTotal, { n: tecnica.conta.get(p.id) ?? 0, total: plural(p.notas, t.notas) }) : plural(p.notas, t.notas) + (k ? ' · ' + plural(k, t.ligacoes) : '');
              return (
                <button key={p.id} type="button" className={cls} data-id={p.id} style={matiz(p.e.cor)} onClick={() => abrir(p.id)}>
                  <Ficha chave={p.e.icone} cor={p.e.cor} projeto />
                  <span className="gr-txt"><span className="gr-nome">{p.titulo}</span><span className="gr-meta">{sub}</span></span>
                  {eAberta && <span className="gr-resumo">{p.e.frase ?? ''}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </article>
    );
  };

  return (
    <div className="grafo" ref={raiz}>
      <header className="gr-topo">
        <div>
          <h2>{t.titulo}</h2>
          <p aria-live="polite">{status}</p>
        </div>
        {seletor}
      </header>
      {g.tecnicas.length > 0 && (
        <nav className="gr-filtro" aria-label={t.filtrarTecnica}>
          <span>{t.filtrarTecnica}</span>
          {g.tecnicas.map(t => <button key={t.id} type="button" className="gr-chip" aria-pressed={t.id === tecnicaId} onClick={() => setTecnicaId(t.id === tecnicaId ? null : t.id)}>{t.nome}</button>)}
        </nav>
      )}
      <section className="gr-mesa" ref={mesa} aria-label={t.arvore} onPointerOver={aoMirar} onPointerLeave={() => mirar(null, null)} onFocus={aoMirar} onBlur={() => mirar(null, null)}>
        <Fios ligacoes={g.ligacoes} mesa={mesa} foco={lugarDoFoco ? fid : null} calado={!!fid && !lugarDoFoco || !!tecnica && !fid} arranjo={nCol + '|' + (aberta ?? '')} />
        {frenteAberta && frenteAberta.projetos.length > 0 && cartao(frenteAberta)}
        <div className="gr-colunas">{colunas.map((c, k) => <div key={k} className="gr-coluna">{c.map(cartao)}</div>)}</div>
        {semProjetos.length > 0 && (
          <div className="gr-soltas">
            <h3 className="gr-sub">{t.frentesSemProjeto}</h3>
            <div>
              {semProjetos.map(f => (
                <button key={f.id} type="button" className={'gr-solta' + apaga(f.id)} onClick={() => abrir(f.id)}>
                  <Ficha chave={f.e?.icone} cor={f.e?.cor} /><span className="gr-nome">{f.titulo}</span><span className="gr-meta">{plural(f.notas, t.notas)}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>
      {g.ligacoes.length > 0 && (
        <p className="gr-legenda">
          {g.ligacoes.some(l => l.links) && <span><i />{t.legendaLink}</span>}
          {g.ligacoes.some(l => !l.links) && <span className="texto"><i />{t.legendaCita}</span>}
        </p>
      )}
      {lugarDoFoco && (
        <div className="gr-dica" ref={dicaEl} role="tooltip">
          <b>{lugarDoFoco.titulo}</b>
          <span>{`${g.faixas.find(f => f.projetos.some(p => p.id === fid))?.titulo ?? ''} · ${plural(lugarDoFoco.notas, t.notas)}`}</span>
          {lig.length > 0 && <ul>{lig.map(l => <li key={l.outro} className={l.links ? '' : 'texto'}><i /><span><b>{titulo(l.outro)}</b> {porque(l)}</span></li>)}</ul>}
          {!lig.length && <span className="gr-sem">{t.semLigacao}</span>}
        </div>
      )}
    </div>
  );
}
