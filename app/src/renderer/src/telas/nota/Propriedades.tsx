// As propriedades da nota: tipo, onde ela mora, para onde aponta, quem aponta para ela e quando mudou.
// Em pessoa de frente com hierarquia, também "responde a" e "lidera".
import { useState, type ReactElement, type ReactNode } from 'react';
import type { Base, Entidade } from '@contrato/base';
import { PrNaNota } from '@/codigo/PrNaNota';
import { agoraIso, ehNota, quandoMudou, resolverPorNome, todas } from '@/dominio';
import { f as fr, useT } from '@/i18n';
import { abrir, mudar, useLoja } from '@/loja';
import { IconeNo } from '@/ui/IconeNo';
import { Menu, MenuConteudo } from '@/ui/Menu';
import { Svg } from '@/ui/Svg';
import { OK, SETA_D } from '@/ui/icones-svg';
import { alvosDe, urlsPr } from '@/ui/md-analise';

const NINGUEM = '__ninguem';
// Aberta ou fechada, o painel lembra a escolha ao passar de uma nota para outra.
let lembrarAberta = true;

function Linha({ k, dica, children }: { k: string; dica?: string; children: ReactNode }): ReactElement {
  return <><dt title={dica}>{k}</dt><dd>{children}</dd></>;
}

const Chip = ({ x, papel }: { x: Entidade; papel?: string | undefined }): ReactElement => (
  <button type="button" className="prop-chip" onClick={() => abrir(x.id)}>
    <IconeNo e={x} />
    <span>{x.titulo}</span>
    {papel && <span className="prop-papel">· {papel}</span>}
  </button>
);
const Vazio = ({ t }: { t: string }): ReactElement => <span className="prop-vazio">{t}</span>;

// Quem lidera f: as pessoas das frentes com hierarquia em que f está, menos quem já responde a f, direta ou indiretamente (sem ciclos).
function candidatosAChefe(b: Base, f: Entidade): { todos: Entidade[]; livres: Entidade[] } {
  const abaixoDeF = (y: Entidade): boolean => {
    for (let z: Entidade | undefined = y, n = 0; z && n < 50; z = z.chefe ? b.entidades[z.chefe] : undefined, n++) if (z.id === f.id) return true;
    return false;
  };
  const ids = new Set(todas(b).filter(x => x.hierarquia && x.filhos.includes(f.id)).flatMap(x => x.filhos));
  const todos = [...ids].map(id => b.entidades[id]).filter((y): y is Entidade => !!y && y.tipo === 'pessoa' && y.id !== f.id);
  return { todos, livres: todos.filter(y => !abaixoDeF(y)) };
}

function EscolherChefe({ f }: { f: Entidade }): ReactElement {
  const b = useLoja(e => e.base) as Base;
  const t = useT().telas.props;
  const { todos, livres } = candidatosAChefe(b, f);
  const escolher = (id: string): void => {
    const novo = id === NINGUEM ? '' : id;
    if ((f.chefe ?? '') === novo) return;
    const e: Entidade = { ...f, mudouEm: agoraIso() };
    if (novo) e.chefe = novo; else delete e.chefe;
    const alvo = b.entidades[novo];
    void mudar({ entidades: { [f.id]: e }, rotulo: novo ? fr(t.rotuloResponde, { nome: f.titulo, alvo: alvo?.titulo ?? '' }) : fr(t.rotuloNaoResponde, { nome: f.titulo }) },
      { titulo: f.titulo, detalhe: alvo ? fr(t.agoraResponde, { alvo: alvo.titulo }) : t.naoRespondeMais });
  };
  const item = (id: string, nome: string, ic?: ReactElement): ReactElement => (
    <Menu.Item key={id} value={id} aria-current={(f.chefe ?? NINGUEM) === id ? 'true' : undefined}>{ic}<span className="nome-ent">{nome}</span><Svg de={OK} /></Menu.Item>
  );
  return (
    <Menu.Root onSelect={d => escolher(d.value)}>
      <Menu.Trigger asChild><button type="button" className="btn btn-p">{f.chefe ? t.trocar : t.escolher}</button></Menu.Trigger>
      <MenuConteudo rotulo={fr(t.respondeATitulo, { nome: f.titulo })} className="lista">
        <div className="rotulo">{fr(t.respondeATitulo, { nome: f.titulo })}</div>
        {livres.map(y => item(y.id, y.titulo, <IconeNo e={y} />))}
        {item(NINGUEM, t.ninguem)}
        {livres.length < todos.length && <p className="texto-menu">{fr(t.quemJaResponde, { nome: f.titulo })}</p>}
      </MenuConteudo>
    </Menu.Root>
  );
}

export function Propriedades({ e, md, salvo }: { e: Entidade; md: string; salvo: boolean }): ReactElement {
  const b = useLoja(s => s.base) as Base;
  const t = useT().telas.props;
  const [aberta, setAberta] = useState(lembrarAberta);
  const todasE = todas(b);
  const lugares = todasE.filter(x => x.filhos.includes(e.id));
  const links = alvosDe(md).map(n => ({ n, x: resolverPorNome(b, n) }));
  const prs = urlsPr(md);
  const citada = todasE.filter(x => x.id !== e.id && ehNota(x) && alvosDe(x.conteudo ?? '').some(n => resolverPorNome(b, n)?.id === e.id));
  const chefe = e.chefe ? b.entidades[e.chefe] : undefined;
  const lidera = todasE.filter(x => x.chefe === e.id);
  const apelidos = e.apelidos ?? [];
  return (
    <section className={'props-nota' + (aberta ? '' : ' fechada')} aria-label={t.propriedades}>
      <div className="props-cab">
        <button type="button" className="props-alternar" aria-expanded={aberta} onClick={() => { lembrarAberta = !aberta; setAberta(!aberta); }}><Svg de={SETA_D} />{t.propriedades}</button>
        <span className="rotulo" aria-live="polite">{salvo ? t.salvo : ''}</span>
      </div>
      <div className="props-corpo" inert={!aberta}>
        <dl className="props-lista">
          <Linha k={t.tipo}>{(t.tipos as Record<string, string>)[e.tipo] ?? e.tipo}</Linha>
          <Linha k={t.estaEm} dica={t.estaEmDica}>
            {lugares.length ? lugares.map(x => <Chip key={x.id} x={x} papel={e.papeis?.[x.id]} />) : <Vazio t={t.emNenhum} />}
          </Linha>
          {e.tipo === 'pessoa' && apelidos.length > 0 && (
            <Linha k={t.tambemE} dica={t.tambemEDica}>
              {apelidos.map(a => <span key={a} className="prop-alias">{a}</span>)}
            </Linha>
          )}
          {e.tipo === 'pessoa' && lugares.some(x => x.hierarquia) && (
            <>
              <Linha k={t.respondeA} dica={t.respondeADica}>
                {chefe ? <Chip x={chefe} /> : <Vazio t={t.ninguemMin} />}<EscolherChefe f={e} />
              </Linha>
              <Linha k={t.lidera} dica={t.lideraDica}>
                {lidera.length ? lidera.map(x => <Chip key={x.id} x={x} />) : <Vazio t={t.ninguemMin} />}
              </Linha>
            </>
          )}
          <Linha k={t.links} dica={t.linksDica}>
            {links.length
              ? links.map(({ n, x }) => x
                ? <Chip key={n} x={x} />
                : <span key={n} className="prop-chip falta" title={t.notaFalta}>{n}</span>)
              : <Vazio t={t.nenhumLink} />}
          </Linha>
          {prs.length > 0 && <Linha k={t.codigo} dica={t.codigoDica}>{prs.map(u => <PrNaNota key={u} url={u} cartao={false} />)}</Linha>}
          <Linha k={t.citadaEm} dica={t.citadaEmDica}>
            {citada.length ? citada.map(x => <Chip key={x.id} x={x} />) : <Vazio t={t.nenhumaCita} />}
          </Linha>
          <Linha k={t.atualizado}>{quandoMudou(e.mudouEm)}</Linha>
        </dl>
      </div>
    </section>
  );
}
