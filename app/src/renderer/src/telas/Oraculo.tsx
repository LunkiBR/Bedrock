// O Oráculo: a base inteira num anel que deita e vira árvore (a altura é o tempo). A cena é three.js (grafo/oraculo-cena.ts);
// aqui moram o título, os botões, a legenda e o painel do grupo ou da nota, que é React. O protótipo é design/teia/oraculo.html.
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as TeclaReact, type ReactElement, type ReactNode, type Ref } from 'react';
import { ESTADOS, HUE, type Base } from '@contrato/base';
import { f as fmt, plural, useT } from '@/i18n';
import { abrir, useLoja } from '@/loja';
import { Markdown } from '@/ui/Markdown';
import { Svg } from '@/ui/Svg';
import { FECHAR } from '@/ui/icones-svg';
import { COR_ESTADO, corFrenteCss, criarCena, type Cena, type EstadoCena } from '@/grafo/oraculo-cena';
import {
  K_PESSOA, dataCurta, dataLonga, ehItem, grupoLigados, mesAno, nomeGrupo, oraculoDe, trilhaDe, unidadeDe,
  type Grupo, type Oraculo as Modelo
} from '@/grafo/oraculo-modelo';

const INICIAL: EstadoCena = { modo: 0, nivel: 'base', grupoAberto: -1, notaSel: -1, painel: false, lado: 1, girar: true, estreita: false, trocando: false };
const NOTAS_NA_LISTA = 30;

// O tema claro desenha com outras cores; ele muda no atributo da raiz do documento.
function useClaro(): boolean {
  return useSyncExternalStore(
    cb => { const m = new MutationObserver(cb); m.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] }); return () => m.disconnect(); },
    () => document.documentElement.dataset['tema'] === 'rasa'
  );
}
const reduzMovimento = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const corVar = (cor: string): CSSProperties => ({ background: cor });
const entra = (i: number): CSSProperties => ({ '--i': Math.min(i, 14) }) as CSSProperties;

export function Oraculo({ seletor }: { seletor: ReactNode }): ReactElement {
  const base = useLoja(e => e.base) as Base;
  const t = useT().oraculo;
  const claro = useClaro();
  const o = oraculoDe(base);
  const raiz = useRef<HTMLDivElement>(null), tituloEl = useRef<HTMLDivElement>(null), topoEl = useRef<HTMLDivElement>(null), legendaEl = useRef<HTMLDivElement>(null), coresEl = useRef<HTMLUListElement>(null);
  const cena = useRef<Cena | null>(null);
  const [e, setE] = useState<EstadoCena>(INICIAL);
  // O painel guarda o que mostrou por último: ao fechar ele se apaga, e o texto não some antes.
  const [visto, setVisto] = useState({ gi: -1, nota: -1 });
  const [legenda, setLegenda] = useState(false);
  const [aba, setAba] = useState('notas');
  const [semWebgl, setSemWebgl] = useState(false);

  useEffect(() => {
    const el = raiz.current;
    if (!el || !o.frentes.length) return;
    let c: Cena;
    try {
      c = criarCena(o, el, {
        claro, reduz: reduzMovimento(),
        aoMudar: n => { setE(n); setVisto(v => ({ gi: n.grupoAberto >= 0 ? n.grupoAberto : v.gi, nota: n.notaSel >= 0 ? n.notaSel : n.grupoAberto >= 0 ? -1 : v.nota })); },
        reservas: () => [tituloEl.current, topoEl.current, legendaEl.current, coresEl.current]
      });
    } catch { setSemWebgl(true); return; }
    cena.current = c;
    return () => { c.destruir(); cena.current = null; setE(INICIAL); setVisto({ gi: -1, nota: -1 }); };
  }, [o, claro]);
  useEffect(() => { cena.current?.legenda(legenda); }, [legenda]);
  // Esc fecha a legenda antes de voltar um nível (a cena deixa essa tecla para ela).
  useEffect(() => {
    if (!legenda) return;
    const tecla = (ev: KeyboardEvent): void => { if (ev.key === 'Escape' && !ev.defaultPrevented) { ev.preventDefault(); setLegenda(false); } };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, [legenda]);

  if (!o.frentes.length) return <div className="or-raiz or-vazia"><header className="or-cab">{seletor}</header><p className="or-aviso">{t.vazio}</p></div>;
  const g = visto.gi >= 0 ? o.grupos[visto.gi] : undefined;
  const modo3 = e.modo === 1;

  return (
    <div className="or-raiz" ref={raiz} role="region" aria-label={t.cena} data-painel={e.painel ? (e.estreita ? 'b' : e.lado ? 'd' : 'e') : undefined}>
      <div className="or-titulo" ref={tituloEl}>
        <h2>{t.titulo}</h2>
        <p>{modo3 ? t.teseArvore : t.teseAnel}</p>
        {semWebgl && <p className="or-aviso">{t.semWebgl}</p>}
      </div>
      <div className="or-topo" ref={topoEl}>
        {seletor}
        <div className="or-modo" role="group" aria-label={t.modo}>
          <button type="button" aria-pressed={!modo3} onClick={() => cena.current?.trocarModo(0)}>{t.anel}</button>
          <button type="button" aria-pressed={modo3} onClick={() => cena.current?.trocarModo(1)}>{t.arvore}</button>
        </div>
        <button type="button" className="gr-chip" onClick={() => cena.current?.visaoGeral()}>{t.visaoGeral}</button>
        {modo3 && <button type="button" className="gr-chip" aria-pressed={e.girar} disabled={reduzMovimento()} onClick={() => cena.current?.alternarGiro()}>{t.girar}</button>}
        <button type="button" className="gr-chip" aria-expanded={legenda} aria-pressed={legenda} aria-controls="or-legenda" onClick={() => setLegenda(!legenda)}>{t.comoLer}</button>
      </div>
      {legenda && <Legenda ref={legendaEl} modo3={modo3} />}
      {/* As frentes e as cores delas, sempre à vista: nas bases pequenas o anel mostra o nome das notas, e nas grandes nem todo nome cabe em volta. */}
      <ul className="or-cores" ref={coresEl} aria-label={t.frentes} inert={e.painel}>
        {o.frentes.map((x, k) => {
          const f = o.ents[x] as Modelo['ents'][number];
          return <li key={x}><button type="button" onClick={() => cena.current?.abrirFrente(k)}><i style={corVar(corFrenteCss(claro, HUE[f.cor ?? 'roxo']))} />{f.titulo}<span>{o.nItens[k]}</span></button></li>;
        })}
      </ul>
      <aside className={'or-painel' + (e.painel ? ' aberto' : '')} data-lado={e.lado ? 'd' : 'e'} aria-hidden={!e.painel} inert={!e.painel} aria-label={t.previa}>
        <button type="button" className="icone-btn or-fechar" aria-label={t.fechar} onClick={() => cena.current?.voltar()}><Svg de={FECHAR} /></button>
        <div className="or-corpo" key={visto.nota >= 0 ? 'n' + visto.nota : 'g' + visto.gi}>
          {visto.nota >= 0 && ehItem(o, visto.nota) && <PainelNota o={o} i={visto.nota} cena={cena.current} claro={claro} />}
          {visto.nota < 0 && g && <PainelGrupo o={o} g={g} cena={cena.current} claro={claro} aba={aba} setAba={setAba} />}
        </div>
      </aside>
    </div>
  );
}

function Legenda({ modo3, ref }: { modo3: boolean; ref: Ref<HTMLDivElement> }): ReactElement {
  const t = useT().oraculo;
  const luas = (): ReactElement => <span className="g">{ESTADOS.map(s => <i key={s} className="lua" style={corVar(`var(${COR_ESTADO[s]})`)} />)}</span>;
  return (
    <div className="or-legenda" id="or-legenda" ref={ref}>
      {!modo3 ? (
        <ul>
          <li><span className="g">{[5, 9, 6, 11, 4].map((h, k) => <i key={k} className="barra" style={{ height: h }} />)}</span><span>{t.legendaNota}</span></li>
          <li><span className="g"><i className="arco" /></span><span>{t.legendaFrente}</span></li>
          <li><span className="g"><i className="fita" /></span><span>{t.legendaFita}</span></li>
          <li>{luas()}<span>{t.legendaDecisoes}</span></li>
          <li><span className="g"><i className="tr" /></span><span>{t.legendaLink}</span></li>
          <li><span className="g"><i className="tr cit" /></span><span>{t.legendaCitacao}</span></li>
        </ul>
      ) : (
        <ul>
          <li><span className="g"><i className="tempo" /></span><span>{t.legendaAltura}</span></li>
          <li><span className="g"><i className="tronco" /></span><span>{t.legendaGalho}</span></li>
          <li><span className="g">{[3, 5, 3].map((s, k) => <i key={k} className="p" style={{ width: s, height: s }} />)}</span><span>{t.legendaRaminho}</span></li>
          <li><span className="g"><i className="tr aceso" /></span><span>{t.legendaArco}</span></li>
          <li>{luas()}<span>{t.legendaDecisoesArvore}</span></li>
        </ul>
      )}
    </div>
  );
}

// Uma linha clicável das listas do painel: a bolinha da frente, o nome e um complemento à direita.
function Linha({ nome, sub, cor, i, aoClicar, medida, pequeno }: { nome: string; sub?: string; cor: string; i: number; aoClicar: () => void; medida?: number; pequeno?: string | undefined }): ReactElement {
  return (
    <button type="button" className="or-linha" style={entra(i)} onClick={aoClicar}>
      <i style={corVar(cor)} />
      <span className="n">{nome}{pequeno && <small>{pequeno}</small>}</span>
      {sub && <span className="s">{sub}</span>}
      {medida !== undefined && <span className="m"><i style={{ width: medida + '%', background: cor }} /></span>}
    </button>
  );
}

function PainelGrupo({ o, g, cena, claro, aba, setAba }: { o: Modelo; g: Grupo; cena: Cena | null; claro: boolean; aba: string; setAba: (a: string) => void }): ReactElement {
  const t = useT().oraculo;
  const e = g.ent >= 0 ? o.ents[g.ent] : undefined, es = e?.estados;
  const cor = (f: number): string => corFrenteCss(claro, HUE[o.ents[o.frentes[f] as number]?.cor ?? 'roxo']);
  let ini = Infinity;
  for (const i of g.itens) ini = Math.min(ini, o.dia[i] as number);
  const periodo = g.itens.length ? (mesAno(ini) === mesAno(g.ultimo) ? mesAno(ini) : fmt('{a} - {b}', { a: mesAno(ini), b: mesAno(g.ultimo) })) : '';
  const ligados = grupoLigados(o, g);
  const nDec = e?.decisoes.length ?? 0;
  const pessoas = unidadeDe(o, g.f) === 'pessoas';
  const abas = ([['notas', pessoas ? t.abaPessoas : t.abaNotas, g.itens.length], ['decisoes', t.abaDecisoes, nDec], ['ligacoes', t.abaLigacoes, ligados.length]] as [string, string, number][]).filter(a => a[2] > 0);
  const ativa = abas.some(a => a[0] === aba) ? aba : abas[0]?.[0];
  const notas = g.itens.slice().sort((a, b) => (o.grauT[b] as number) - (o.grauT[a] as number) || (o.dia[b] as number) - (o.dia[a] as number));
  const abrirLigado = (l: { tipo: 'g' | 'f'; id: number }): void => (l.tipo === 'g' ? cena?.abrirGrupo(l.id) : cena?.abrirFrente(l.id));
  const maximo = ligados[0]?.n ?? 1;
  const teclas = (ev: TeclaReact): void => {
    if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
    const k = abas.findIndex(a => a[0] === ativa), n = (k + (ev.key === 'ArrowRight' ? 1 : abas.length - 1)) % abas.length;
    setAba(abas[n]?.[0] ?? 'notas');
    ((ev.currentTarget as HTMLElement).querySelectorAll('button')[n] as HTMLElement | undefined)?.focus();
  };
  return (
    <>
      <div className="or-trilha" style={entra(0)}>{trilhaDe(o, -1, g)}</div>
      <div className="or-tit" style={entra(1)}><h2>{nomeGrupo(o, g)}</h2></div>
      <div className="or-meta" style={entra(2)}>{[g.proj ? t.tipoProjeto : g.ent >= 0 ? t.tipoSubfrente : t.semProjeto, periodo].filter(Boolean).join(' · ')}</div>
      <div className="or-nums" style={entra(3)}>
        {([[g.itens.length, pessoas ? t.pessoas : t.notas], [nDec, t.decisoes], [ligados.length, null]] as const).map(([v, par], k) => (
          <div key={k}><b>{v}</b><span>{par ? fmt(v === 1 ? par.um : par.outros, { n: '' }).trim() : v === 1 ? t.gruposLigados.um : t.gruposLigados.outros}</span></div>
        ))}
      </div>
      {e?.resumo && <div className="or-resumo" style={entra(4)}><p>{e.resumo.replace(/[*`#>]/g, '').replace(/\s+/g, ' ').trim()}</p></div>}
      {ativa && (
        <>
          <div className="or-abarow" style={entra(5)}>
            <div className="or-abas" role="tablist" aria-label={t.abas} onKeyDown={teclas}>
              {abas.map(([k, rot]) => <button key={k} type="button" role="tab" aria-selected={k === ativa} aria-controls="or-aba" tabIndex={k === ativa ? 0 : -1} onClick={() => setAba(k)}>{rot}</button>)}
            </div>
          </div>
          <div className="or-aba" id="or-aba" role="tabpanel" key={ativa}>
            {ativa === 'notas' && <>
              {notas.slice(0, NOTAS_NA_LISTA).map((i, k) => <Linha key={i} nome={(o.ents[i] as { titulo: string }).titulo} sub={dataCurta((o.ents[i] as { dia: string }).dia)} cor={cor(g.f)} i={k} aoClicar={() => cena?.abrirNota(i)} />)}
              {notas.length > NOTAS_NA_LISTA && <div className="or-mais" style={entra(NOTAS_NA_LISTA)}>{fmt(t.eMais, { n: notas.length - NOTAS_NA_LISTA })}</div>}
            </>}
            {ativa === 'decisoes' && es && <>
              <div className="or-resumoest" style={entra(0)}>
                <div className="or-barra-est">{ESTADOS.filter(s => es[s]).map(s => <i key={s} style={{ flex: es[s], background: `var(${COR_ESTADO[s]})` }} />)}</div>
                <div className="or-estados">{ESTADOS.filter(s => es[s]).map(s => <span key={s}><i style={corVar(`var(${COR_ESTADO[s]})`)} />{plural(es[s], t.estado[s])}</span>)}</div>
              </div>
              {(e?.decisoes ?? []).slice(0, 20).map(([s, texto], k) => (
                <div key={k} className="or-dec" style={entra(k + 1)}><i style={corVar(`var(${COR_ESTADO[s]})`)} /><span className="n">{texto}</span><span className="s">{t.estadoNome[s]}</span></div>
              ))}
            </>}
            {ativa === 'ligacoes' && ligados.slice(0, 12).map((l, k) => {
              const alvo = l.tipo === 'g' ? o.grupos[l.id] : undefined, f = alvo ? alvo.f : l.id;
              const titulo = alvo ? nomeGrupo(o, alvo) : (o.ents[o.frentes[f] as number] as { titulo: string }).titulo, frente = (o.ents[o.frentes[f] as number] as { titulo: string }).titulo;
              return <Linha key={l.tipo + l.id} nome={titulo} sub={plural(l.n, t.ligacoes)} cor={cor(f)} i={k} medida={100 * l.n / maximo} pequeno={alvo && alvo.f !== g.f && titulo !== frente ? frente : undefined} aoClicar={() => abrirLigado(l)} />;
            })}
          </div>
        </>
      )}
    </>
  );
}

function PainelNota({ o, i, cena, claro }: { o: Modelo; i: number; cena: Cena | null; claro: boolean }): ReactElement {
  const t = useT().oraculo;
  const n = o.ents[i] as Modelo['ents'][number];
  const gi = o.grupoDoItem[i] as number;
  const cor = (f: number): string => corFrenteCss(claro, HUE[o.ents[o.frentes[f] as number]?.cor ?? 'roxo']);
  const ls = (o.ligsDe[i] as number[]).slice().sort((a, b) => (o.lig[a]?.trac ?? 0) - (o.lig[b]?.trac ?? 0));
  const nImp = ls.filter(l => o.lig[l]?.trac).length;
  const tipo = o.kind[i] === K_PESSOA ? t.tipoPessoa : t.tipoNota;
  const ir = (x: number): void => { if (ehItem(o, x)) cena?.abrirNota(x); else if (o.grupoDaEnt.has(x)) cena?.abrirGrupo(o.grupoDaEnt.get(x) as number); else cena?.abrirFrente(o.fDe[x] as number); };
  return (
    <>
      <div className="or-trilha" style={entra(0)}>
        {gi >= 0 && <button type="button" className="or-volta" onClick={() => cena?.fecharNota()}>{fmt(t.voltarAo, { nome: nomeGrupo(o, o.grupos[gi] as Grupo) })}</button>}
      </div>
      <div className="or-tit" style={entra(1)}><h2>{n.titulo}</h2></div>
      <div className="or-meta" style={entra(2)}>{[tipo, trilhaDe(o, i, null), dataLonga(n.dia)].filter(Boolean).join(' · ')}</div>
      <div className="or-previa" style={entra(3)}>
        {n.texto ? <div className="or-texto"><Markdown src={n.texto} /></div> : <p className="or-vazio">{t.semTexto}</p>}
        <button type="button" className="btn or-abrir" onClick={() => abrir(n.id)}>{t.abrirNota}</button>
      </div>
      {ls.length > 0 && (
        <>
          <h3 className="or-sec" style={entra(4)}>{fmt(t.ligacoesDaNota, { links: plural(ls.length - nImp, t.links), citacoes: plural(nImp, t.citacaoOuAtalho) })}</h3>
          {ls.slice(0, 14).map((l, k) => {
            const x = o.lig[l] as Modelo['lig'][number], outro = x.a === i ? x.b : x.a, e2 = o.ents[outro] as Modelo['ents'][number];
            const sub = (x.trac ? t.cita : '') + (o.fDe[outro] !== o.fDe[i] ? (o.ents[o.frentes[o.fDe[outro] as number] as number] as { titulo: string }).titulo : ehItem(o, outro) ? dataCurta(e2.dia) : '');
            return <Linha key={l} nome={e2.titulo} sub={sub} cor={cor(o.fDe[outro] as number)} i={5 + k} aoClicar={() => ir(outro)} />;
          })}
        </>
      )}
    </>
  );
}
