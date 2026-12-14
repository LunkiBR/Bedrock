// O grafo em faixas: uma coluna por frente, com os projetos dela. Passar o mouse mostra com quem cada projeto se liga (links e menções);
// clicar numa frente a abre e as outras viram tiras; clicar num projeto o abre. O protótipo é design/grafo/faixas.html.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactElement, type ReactNode } from 'react';
import { HUE, type Base } from '@contrato/base';
import { f as fmt, plural, useT } from '@/i18n';
import { abrir, useLoja } from '@/loja';
import { Peca } from '@/ui/Peca';
import { Svg } from '@/ui/Svg';
import { construir, forte, ligacoesDe, porque, textoLigacao, type Ligacao } from '@/grafo/modelo';
import { melhorPosicao, type Ret } from '@/grafo/posicao';
import { ModoGrafo, type TipoGrafo } from './ModoGrafo';
import { Oraculo } from './Oraculo';

const FECHAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
// Espera antes de acender: a primeira dica deixa o mouse parar; trocar de peça com uma dica aberta (ou fechada há pouco) é mais ligeiro.
const ESPERA = { primeira: 320, troca: 180, saida: 140 };
const caixa = (el: Element): Ret => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
const matiz = (cor: keyof typeof HUE | undefined): CSSProperties => ({ '--h': HUE[cor ?? 'roxo'] }) as CSSProperties;

// Dois grafos da mesma base: as faixas (o padrão) e o Oráculo (anel e árvore).
export function Grafo(): ReactElement {
  const [tipo, setTipo] = useState<TipoGrafo>('faixas');
  const seletor = <ModoGrafo modo={tipo} aoMudar={setTipo} />;
  return tipo === 'oraculo' ? <Oraculo seletor={seletor} /> : <Faixas seletor={seletor} />;
}

function Faixas({ seletor }: { seletor: ReactNode }): ReactElement {
  const base = useLoja(e => e.base) as Base;
  const t = useT().grafo;
  const g = construir(base);
  const [aberta, setAberta] = useState<string | null>(null);
  const [tecnicaId, setTecnicaId] = useState<string | null>(null);
  const [foco, setFoco] = useState<{ id: string; alvo: Ret } | null>(null);
  const raiz = useRef<HTMLDivElement>(null), dicaEl = useRef<HTMLDivElement>(null);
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
    setAberta(id);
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
    const acesos = [...r.querySelectorAll<HTMLElement>('[data-id]:not(.apagado)')].filter(x => x.dataset['id'] !== foco.id && getComputedStyle(x).opacity !== '0').map(caixa).filter(c => c.w > 0);
    const p = melhorPosicao(foco.alvo, { w: el.offsetWidth, h: el.offsetHeight }, acesos, { w: innerWidth, h: innerHeight });
    el.style.translate = `${p.x}px ${p.y}px`;
  }, [foco]);

  if (!g.faixas.length) return <p className="gr-vazio">{t.vazio}</p>;

  const lugarDoFoco = fid ? g.faixas.flatMap(f => f.projetos).find(p => p.id === fid) : undefined;
  const lig = lugarDoFoco ? ligacoesDe(g, fid as string).slice(0, 3) : [];
  const titulo = (id: string): string => base.entidades[id]?.titulo ?? id;

  let status: ReactElement;
  if (tecnica) {
    const ps = g.faixas.flatMap(f => f.projetos).filter(p => forte(tecnica, p.id)).length;
    status = <><b className="tec">{tecnica.nome}</b> {fmt(t.statusTecnica, { projetos: plural(ps, t.projetos) })}</>;
  } else if (frenteAberta) {
    status = <><b>{frenteAberta.titulo}</b>{fmt(t.statusFrente, { projetos: plural(frenteAberta.projetos.length, t.projetos), notas: plural(frenteAberta.notas, t.notas) })}</>;
  } else status = <>{t.statusPadrao}</>;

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
      <section className="gr-arvore" aria-label={t.arvore} onPointerOver={aoMirar} onPointerLeave={() => mirar(null, null)} onFocus={aoMirar} onBlur={() => mirar(null, null)}>
        <div className="gr-voce-linha"><div className="gr-voce"><Peca chave="perfil" cor="roxo" /><span className="gr-txt"><span className="gr-nome">{t.voce}</span><span className="gr-meta">{plural(g.notas, t.notas)}</span></span></div></div>
        <div className="gr-trilha">
          <div className={'gr-frentes' + (frenteAberta ? ' com-aberta' : '')}>
            {g.faixas.map(f => {
              const eAberta = f.id === aberta, outra = !!frenteAberta && !eAberta;
              const comTec = tecnica && !fid ? f.projetos.filter(p => forte(tecnica, p.id)).length : -1;
              const meta = comTec >= 0 ? (comTec ? fmt(t.deTotal, { n: comTec, total: plural(f.projetos.length, t.projetos) }) : t.nenhumProjeto) : `${plural(f.projetos.length, t.projetos)} · ${plural(f.notas, t.notas)}`;
              return (
                <div key={f.id} className={'gr-col' + (eAberta ? ' aberta' : '')} data-frente={f.id} style={matiz(f.e?.cor)}>
                  <article className="gr-frente" aria-label={f.titulo}>
                    <div className="gr-cheia" inert={outra}>
                      <div className="gr-cab">
                        <button type="button" className={'gr-cab-btn' + apaga(f.id)} data-id={f.id} aria-expanded={eAberta} onClick={() => abrirFrente(eAberta ? null : f.id)}>
                          <Peca chave={f.e?.icone} cor={f.e?.cor} />
                          <span className="gr-txt"><span className="gr-nome">{f.titulo}</span><span className="gr-meta">{meta}</span></span>
                        </button>
                        <button type="button" className="gr-fechar" aria-label={fmt(t.fechar, { nome: f.titulo })} onClick={() => abrirFrente(null)}><Svg de={FECHAR} /></button>
                      </div>
                      <div className="gr-lista">
                        {!f.projetos.length && <p className="gr-sem-proj">{t.semProjetos}</p>}
                        {f.grupos.map(gr => (
                          <div key={gr.nome} className="gr-grupo">
                            {gr.nome && <div className="gr-sub">{gr.nome}</div>}
                            {gr.projetos.map(p => {
                              const l = liga.get(p.id), com = tecnica && !fid && forte(tecnica, p.id);
                              const cls = 'gr-proj' + apaga(p.id) + (l ? (l.links ? ' liga-link' : ' liga-texto') : '') + (com ? ' tem-tec' : '');
                              const sub = l ? textoLigacao(l) : com ? fmt(t.deTotal, { n: tecnica.conta.get(p.id) ?? 0, total: plural(p.notas, t.notas) }) : plural(p.notas, t.notas);
                              return (
                                <button key={p.id} type="button" className={cls} data-id={p.id} style={{ ...matiz(p.e.cor), '--i': Math.min(f.projetos.indexOf(p), 8) } as CSSProperties} onClick={() => abrir(p.id)}>
                                  <Peca chave={p.e.icone} cor={p.e.cor} projeto />
                                  <span className="gr-txt"><span className="gr-nome">{p.titulo}</span><span className="gr-meta">{sub}</span></span>
                                  <span className="gr-resumo" aria-hidden="true">{p.e.frase ?? ''}</span>
                                </button>
                              );
                            })}
                          </div>
                        ))}
                      </div>
                    </div>
                    <button type="button" className={'gr-tira' + apaga(f.id)} data-id={f.id} aria-label={fmt(t.abrir, { nome: f.titulo })} inert={!outra} onClick={() => abrirFrente(f.id)}>
                      <Peca chave={f.e?.icone} cor={f.e?.cor} />
                      <span className="gr-tira-nome" aria-hidden="true">{f.titulo}</span>
                    </button>
                  </article>
                </div>
              );
            })}
          </div>
        </div>
      </section>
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
