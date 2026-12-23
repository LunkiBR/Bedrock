// A tela O que chegou: o que os agentes gravaram pela nuvem (com o antes, o depois e o desfazer), o que ainda não foi gravado
// e os lugares que mudaram nos dois lados, para a pessoa escolher. A lista e o painel são os de Pendências.
import { useEffect, useState, type CSSProperties, type ReactElement, type ReactNode } from 'react';
import type { Base } from '@contrato/base';
import type { ConflitoNuvem, EntregaNuvem, GravacaoNuvem, PainelNuvem } from '@contrato/nuvem';
import { quandoMudou } from '@/dominio';
import { f, plural, useT } from '@/i18n';
import { abrir, abrirAjustes, api, avisar, falhou, mensagemDe, useLoja } from '@/loja';
import { ICONE_MUD, type TipoMud } from '@/mudou';
import { meusNomes, quemRegistrou } from '@/pendencias';
import { DESFAZER, FECHAR, NUVEM, PAGINA, RAMOS } from '@/ui/icones-svg';
import { IconeNo } from '@/ui/IconeNo';
import { Svg } from '@/ui/Svg';
import { GrupoLista, andarNasLinhas, useEscFecha } from './lista';
import '@/estilos/nuvem.css';

type Item = { chave: string } & ({ c: ConflitoNuvem } | { e: EntregaNuvem } | { g: GravacaoNuvem });

// A primeira linha com texto, sem as marcas do Markdown.
export const umaLinha = (t: string): string => (t.split('\n').map(l => l.replace(/^\s*(?:#{1,6}|[-*+>]|\d+[.)])\s+/, '').replace(/\*\*|__|`/g, '').trim()).find(Boolean) ?? '');
export function diaDe(iso: string, agora: Date = new Date()): 'hoje' | 'ontem' | 'antes' {
  const d = new Date(iso).toDateString(), ontem = new Date(agora);
  ontem.setDate(agora.getDate() - 1);
  return d === agora.toDateString() ? 'hoje' : d === ontem.toDateString() ? 'ontem' : 'antes';
}
const iconeDe = (tipo: string): string => ICONE_MUD[tipo as TipoMud] ?? PAGINA;
// O título do painel, no idioma do app: "Decisão em Entregas", o nome da nota ou o que o servidor disse. Se ele só repete o texto gravado, o que aquilo é.
export function tituloDe(g: Pick<GravacaoNuvem, 'titulo' | 'depois' | 'tipo' | 'onde'>, t: { tipos: Record<string, string>; tipoEm: string }): string {
  if (g.tipo === 'decisao' || g.tipo === 'fato' || g.tipo === 'em_aberto') {
    const tipo = t.tipos[g.tipo] ?? '';
    return g.onde ? f(t.tipoEm, { tipo, onde: g.onde }) : tipo;
  }
  const nota = /^nota "(.+)"$/i.exec(g.titulo)?.[1] ?? (g.tipo === 'nota' ? g.titulo : '');
  if (nota) return nota;
  const repete = !g.titulo || (!!g.depois && umaLinha(g.depois).startsWith(g.titulo.replace(/(\.\.\.|…)$/, '').trim()));
  return repete ? t.tipos.outro ?? '' : g.titulo.charAt(0).toUpperCase() + g.titulo.slice(1);
}

function Linha({ chave, aberta, icone, quem, texto, quando, desfeita, i, onAbrir }: { chave: string; aberta: boolean; icone: string; quem: string; texto: string; quando: string; desfeita?: boolean; i: number; onAbrir: () => void }): ReactElement {
  return (
    <button type="button" className={'pr-linha pend-linha' + (desfeita ? ' desfeita' : '')} data-chave={chave} aria-pressed={aberta} style={{ '--i': Math.min(i, 8) } as CSSProperties} onClick={onAbrir}>
      <span className="pend-proj chg-quem"><Svg de={icone} /><span>{quem}</span></span>
      <span className="pr-t"><span>{texto}</span></span>
      <span className="pend-q">{quando}</span>
    </button>
  );
}

function Moldura({ icone, topo, rotulo, aoFechar, chave, pe, children }: { icone: string; topo: string; rotulo: string; aoFechar: () => void; chave: string; pe?: ReactNode; children: ReactNode }): ReactElement {
  const t = useT().nuvem.chegou;
  return (
    <aside className="pend-painel" aria-label={rotulo}>
      <div className="pend-p-cab">
        <span className="pend-proj chg-quem"><Svg de={icone} /><span>{topo}</span></span>
        <button type="button" className="icone-btn" aria-label={t.fechar} title={t.fecharDica} onClick={aoFechar}><Svg de={FECHAR} /></button>
      </div>
      <div className="pend-p-corpo" key={chave}>{children}</div>
      {pe && <div className="pend-p-pe">{pe}</div>}
    </aside>
  );
}

const Bloco = ({ rotulo, texto, antes }: { rotulo: string; texto: string; antes?: boolean }): ReactElement => <div className="chg-bloco"><span className="nv-rot">{rotulo}</span><p className={'chg-texto' + (antes ? ' antes' : '')}>{texto}</p></div>;

function PainelGravacao({ g, aoFechar, trocar }: { g: GravacaoNuvem; aoFechar: () => void; trocar: (p: PainelNuvem) => void }): ReactElement {
  const t = useT().nuvem.chegou;
  const base = useLoja(s => s.base) as Base, perfil = useLoja(s => s.sessao?.atual?.nome ?? '');
  const [ocupado, setOcupado] = useState(false);
  const lugar = g.entidade ? base.entidades[g.entidade] : undefined;
  const desfazer = async (): Promise<void> => {
    setOcupado(true);
    try { trocar(await api().nuvemDesfazer(g.desfeita ?? g.n)); avisar({ titulo: g.desfeita ? t.refezTitulo : t.desfezTitulo, detalhe: tituloDe(g, t) }); } catch (e) { falhou(e); } finally { setOcupado(false); }
  };
  return (
    <Moldura icone={iconeDe(g.tipo)} topo={g.quem} rotulo={t.painel} aoFechar={aoFechar} chave={'g' + g.n} pe={<>
      <button type="button" className="btn" disabled={ocupado} onClick={() => void desfazer()}><Svg de={DESFAZER} />{g.desfeita ? t.refazer : t.desfazer}</button>
      {lugar && <button type="button" className="btn" onClick={() => abrir(lugar.id)}>{t.abrir}</button>}
    </>}>
      <h3 className="pend-p-titulo">{tituloDe(g, t)}</h3>
      {g.antes && <Bloco rotulo={t.antes} texto={g.antes} antes />}
      {g.depois && <Bloco rotulo={g.antes ? t.depois : t.gravou} texto={g.depois} />}
      <dl className="props-lista pend-props">
        {(lugar || g.onde) && <><dt>{t.onde}</dt><dd>{lugar ? <button type="button" className="prop-chip" onClick={() => abrir(lugar.id)}><IconeNo e={lugar} /><span>{lugar.titulo}</span></button> : g.onde}</dd></>}
        {g.secao && <><dt>{t.secao}</dt><dd>{g.secao}</dd></>}
        <dt>{t.quemDisse}</dt><dd>{quemRegistrou(g.disse ?? g.quem, meusNomes(base, perfil))}</dd>
        <dt>{t.quando}</dt><dd>{quandoMudou(g.quando)}{g.desfeita !== null && ' · ' + t.desfeita}</dd>
      </dl>
      {g.entrega && <details className="nv-fora chg-entrega"><summary>{f(t.entregou, { quem: g.quem })}</summary><p className="chg-texto antes">{g.entrega}</p></details>}
    </Moldura>
  );
}

function PainelEntrega({ e, aoFechar }: { e: EntregaNuvem; aoFechar: () => void }): ReactElement {
  const t = useT().nuvem.chegou;
  return (
    <Moldura icone={PAGINA} topo={e.quem} rotulo={t.painel} aoFechar={aoFechar} chave={'e' + e.n}>
      <h3 className="pend-p-titulo">{t.entregue}</h3>
      <p className="pend-p-texto">{t.situacaoTexto[e.situacao]}</p>
      {e.perguntas.map(p => <Bloco key={p} rotulo={t.perguntou} texto={p} />)}
      <Bloco rotulo={f(t.entregou, { quem: e.quem })} texto={e.texto} antes />
      <dl className="props-lista pend-props"><dt>{t.quando}</dt><dd>{quandoMudou(e.quando)}</dd></dl>
    </Moldura>
  );
}

function PainelConflito({ c, aoFechar, aoResolver }: { c: ConflitoNuvem; aoFechar: () => void; aoResolver: () => void }): ReactElement {
  const t = useT().nuvem.chegou;
  const [escolhas, setEscolhas] = useState<('aqui' | 'nuvem')[]>(() => c.partes.map(() => 'aqui'));
  const [ocupado, setOcupado] = useState(false);
  const apagado = c.tipo === 'apagado', n = c.partes.length;
  const guardar = async (): Promise<void> => {
    setOcupado(true);
    try {
      const token = await api().nuvemResolver({ id: c.id, marca: c.marca, escolhas });
      setOcupado(false); aoFechar(); aoResolver();
      avisar({ titulo: t.guardada, detalhe: c.titulo, desfazer: async () => { try { await api().nuvemReabrir(token); aoResolver(); } catch (e) { falhou(e); } } });
    } catch (e) { falhou(e); setOcupado(false); aoResolver(); }
  };
  const lado = (i: number, l: 'aqui' | 'nuvem', texto: string | null): ReactElement => (
    <label className="chg-lado">
      <input type="radio" name={c.id + '-' + i} checked={escolhas[i] === l} onChange={() => setEscolhas(escolhas.map((x, k) => (k === i ? l : x)))} />
      <span className="nv-rot">{apagado ? (texto === null ? t.apagar : t.manter) : t[l]}</span>
      <span className={'corpo' + (texto ? '' : ' vazio')}>{texto || (apagado ? t.some : t.nada)}</span>
    </label>
  );
  return (
    <Moldura icone={RAMOS} topo={c.onde} rotulo={t.painelConflito} aoFechar={aoFechar} chave={c.id} pe={<>
      <button type="button" className="btn primario" disabled={ocupado} onClick={() => void guardar()}>{t.guardar}</button>
      {c.entidade && <button type="button" className="btn" onClick={() => abrir(c.entidade as string)}>{t.abrir}</button>}
    </>}>
      <h3 className="pend-p-titulo">{c.titulo}</h3>
      {c.partes.map((p, i) => (
        <fieldset key={i} className="chg-escolha">
          <legend>{apagado ? t.apagouLegenda : n > 1 ? f(t.trecho, { i: i + 1, n }) : t.qualFica}</legend>
          {lado(i, 'aqui', p.aqui)}{lado(i, 'nuvem', p.nuvem)}
        </fieldset>
      ))}
    </Moldura>
  );
}

export function Chegou(): ReactElement {
  const t = useT().nuvem.chegou;
  const nuvem = useLoja(e => e.nuvem);
  const [painel, setPainel] = useState<PainelNuvem | null>(null);
  const [conflitos, setConflitos] = useState<ConflitoNuvem[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [vez, setVez] = useState(0);
  const [sel, setSel] = useState<string | null>(null);
  const [ultimo, setUltimo] = useState<Item | null>(null);
  const ligada = nuvem?.ligada ?? false, emDia = nuvem?.emDia ?? null, abertos = nuvem?.conflitos ?? 0;
  // Relê a cada rodada da sincronia (é quando algo novo pode ter chegado) e quando a pessoa pede.
  useEffect(() => {
    let vivo = true;
    if (ligada) api().nuvemPainel().then(p => { if (vivo) { setPainel(p); setErro(null); } }, e => { if (vivo) setErro(mensagemDe(e)); });
    return () => { vivo = false; };
  }, [ligada, emDia, vez]);
  useEffect(() => {
    let vivo = true;
    api().nuvemConflitos().then(c => { if (vivo) setConflitos(c); }, () => { if (vivo) setConflitos([]); });
    return () => { vivo = false; };
  }, [abertos, emDia, vez]);

  const fechar = (): void => setSel(null);
  useEscFecha(sel, fechar);
  const cs = conflitos ?? [], es = ligada ? painel?.entregas ?? [] : [], gs = ligada ? painel?.gravacoes ?? [] : [];
  const itens: Item[] = [...cs.map(c => ({ chave: 'c' + c.id, c })), ...es.map(e => ({ chave: 'e' + e.n, e })), ...gs.map(g => ({ chave: 'g' + g.n, g }))];
  const atual = sel ? itens.find(i => i.chave === sel) : undefined;
  // O painel fecha com a largura animando; enquanto isso ele segue mostrando o último aberto.
  if (atual && atual.chave !== ultimo?.chave) setUltimo(atual);
  const mostrado = atual ?? ultimo;
  const linha = (chave: string, i: number, icone: string, quem: string, texto: string, quando: string, desfeita = false): ReactElement =>
    <Linha key={chave} chave={chave} i={i} aberta={sel === chave} icone={icone} quem={quem} texto={texto} quando={quando} desfeita={desfeita} onAbrir={() => setSel(sel === chave ? null : chave)} />;

  const lendo = conflitos === null || (ligada && !painel && !erro);
  const resumo = [cs.length ? plural(cs.length, t.paraEscolher) : '', emDia ? f(t.sincronizou, { quando: quandoMudou(emDia) }) : ''].filter(Boolean).join(' · ');
  return (
    <div className="pend">
      <div className="cabecalho-frente">
        <span className="nota-g" aria-hidden="true"><Svg de={NUVEM} /></span>
        <div><h2>{t.titulo}</h2><p className="rotulo">{lendo ? t.lendo : resumo}</p></div>
      </div>
      {!ligada && nuvem && <div className="vazio-visao chg-estado">{t.desligada}<button type="button" className="btn" onClick={() => abrirAjustes('nuvem')}>{t.abrirAjustes}</button></div>}
      {ligada && erro && <div className="vazio-visao chg-estado" role="status">{erro}<button type="button" className="btn" onClick={() => setVez(vez + 1)}>{t.denovo}</button></div>}
      {ligada && !erro && !lendo && itens.length === 0 && <div className="vazio-visao chg-estado">{t.vazio}</div>}
      {itens.length > 0 && (
        <div className={'pend-grade' + (atual ? ' com-painel' : '')}>
          <div className="prs-lista pend-lista" role="group" aria-label={t.titulo} onKeyDown={ev => andarNasLinhas(ev, sel !== null, setSel)}>
            {cs.length > 0 && <GrupoLista titulo={t.grupo.conflitos} n={cs.length}>{cs.map((c, i) => linha('c' + c.id, i, RAMOS, c.onde, c.titulo, quandoMudou(c.quando)))}</GrupoLista>}
            {es.length > 0 && <GrupoLista titulo={t.grupo.entregas} n={es.length}>{es.map((e, i) => linha('e' + e.n, i, PAGINA, e.quem, umaLinha(e.texto), t.situacao[e.situacao]))}</GrupoLista>}
            {(['hoje', 'ontem', 'antes'] as const).map(d => {
              const doDia = gs.filter(g => diaDe(g.quando) === d);
              return doDia.length > 0 && <GrupoLista key={d} titulo={t.grupo[d]} n={doDia.length}>{doDia.map((g, i) => linha('g' + g.n, i, iconeDe(g.tipo), g.quem, (g.tipo !== 'nota' && g.depois && umaLinha(g.depois)) || tituloDe(g, t), quandoMudou(g.quando), g.desfeita !== null))}</GrupoLista>;
            })}
          </div>
          <div className="pend-painel-caixa" inert={!atual}>
            {mostrado && ('c' in mostrado ? <PainelConflito key={mostrado.chave + mostrado.c.marca} c={mostrado.c} aoFechar={fechar} aoResolver={() => setVez(v => v + 1)} />
              : 'e' in mostrado ? <PainelEntrega e={mostrado.e} aoFechar={fechar} />
              : <PainelGravacao key={mostrado.chave} g={mostrado.g} aoFechar={fechar} trocar={setPainel} />)}
          </div>
        </div>
      )}
    </div>
  );
}
