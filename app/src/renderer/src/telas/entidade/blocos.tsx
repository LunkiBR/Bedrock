// Os blocos da visão: uma linha que abre direto (mini), os painéis das subfrentes, o organograma e a seção de cada subfrente.
// `ch` é sempre o caminho até a entidade (os ids da raiz até ela), como a chave do protótipo.
import type { ReactElement } from 'react';
import type { Base, Entidade } from '@contrato/base';
import { ehNota, filhosDe } from '@/dominio';
import { f, tt, useT } from '@/i18n';
import { abrir, useLoja } from '@/loja';
import { IconeNo } from '@/ui/IconeNo';
import { Peca } from '@/ui/Peca';
import { Svg } from '@/ui/Svg';
import { ATALHO } from '@/ui/icones-svg';

const MAX_PAINEL = 6;

// O que mora dentro, sem voltar por um atalho ao próprio caminho.
export const dentroSem = (b: Base, x: Entidade, ch: string[]): Entidade[] => filhosDe(b, x).filter(y => !ch.includes(y.id));

function Atalho({ y, ch }: { y: Entidade; ch: string[] }): ReactElement | null {
  const base = useLoja(e => e.base) as Base;
  const t = useT().telas.blocos;
  if (!y.casa || y.casa === ch.at(-2)) return null;
  return <><span className="atalho-no" title={f(t.atalhoMora, { onde: base.entidades[y.casa]?.titulo ?? tt().dominio.projetos })}><Svg de={ATALHO} /></span><span className="so-leitor">{t.atalho}</span></>;
}

// Uma linha que abre direto: nota, pessoa, ou um lugar mais fundo (com quantos itens tem).
export function Mini({ z, ch, frase = false, cls }: { z: Entidade; ch: string[]; frase?: boolean; cls?: string }): ReactElement {
  const base = useLoja(e => e.base) as Base;
  const n = ehNota(z) ? 0 : dentroSem(base, z, ch).length;
  const paiAtual = ch.at(-2);
  const subtexto = (paiAtual && z.papeis?.[paiAtual]) || z.frase;
  return (
    <button type="button" className={'mini' + (frase && subtexto ? ' com-frase' : '') + (cls ? ' ' + cls : '')} onClick={() => abrir(z.id, ch)}>
      <IconeNo e={z} />
      <span className="t">{z.titulo}{frase && subtexto && <small>{subtexto}</small>}</span>
      <Atalho y={z} ch={ch} />
      {n > 0 && <span className="qtd">{n}</span>}
    </button>
  );
}

// Um lugar de segundo nível: o nome e até seis itens; o resto abre com "Mais".
function Painel({ y, ch }: { y: Entidade; ch: string[] }): ReactElement {
  const base = useLoja(e => e.base) as Base;
  const t = useT().telas.blocos;
  const fl = dentroSem(base, y, ch);
  return (
    <div className="painel">
      <Mini z={y} ch={ch} cls="painel-cab" />
      {fl.slice(0, MAX_PAINEL).map(z => <Mini key={z.id} z={z} ch={[...ch, z.id]} />)}
      {fl.length > MAX_PAINEL && <button type="button" className="mini mais" onClick={() => abrir(y.id, ch)}>{f(t.mais, { n: fl.length - MAX_PAINEL })}</button>}
      {!fl.length && <p className="painel-vazio">{t.nada}</p>}
    </div>
  );
}

// Com hierarquia: true na frente, as pessoas viram uma árvore: quem lidera em cima, e embaixo quem responde a ela.
export function Organograma({ ps, ch }: { ps: Entidade[]; ch: string[] }): ReactElement {
  const t = useT().telas.blocos;
  const ids = new Set(ps.map(p => p.id)), abaixo = (p: Entidade): Entidade[] => ps.filter(y => y.chefe === p.id);
  const no = (p: Entidade): ReactElement => {
    const filhas = abaixo(p);
    return <li key={p.id}><Mini z={p} ch={[...ch, p.id]} frase />{filhas.length > 0 && <ul>{filhas.map(no)}</ul>}</li>;
  };
  return <ul className="organo" aria-label={t.hierarquia}>{ps.filter(p => !p.chefe || !ids.has(p.chefe)).map(no)}</ul>;
}

// Uma subfrente dentro da tela: título, frase, as notas e pessoas dela, e as subfrentes de baixo em painéis.
export function SecaoSub({ x, ch }: { x: Entidade; ch: string[] }): ReactElement {
  const base = useLoja(e => e.base) as Base;
  const t = useT().telas.blocos;
  const fl = dentroSem(base, x, ch), folhas = fl.filter(ehNota), lugares = fl.filter(y => !ehNota(y));
  const org = x.hierarquia ? folhas.filter(z => z.tipo === 'pessoa') : [], soltas = folhas.filter(z => !org.includes(z));
  return (
    <section className="bloco-visao">
      <div className="sub-cab">
        <button type="button" className="sub-titulo" onClick={() => abrir(x.id, ch)}><Peca chave={x.icone} cor={x.cor} projeto={x.tipo === 'projeto'} /><h3>{x.titulo}</h3></button>
        <Atalho y={x} ch={ch} />
      </div>
      {x.frase && <p className="sub-frase">{x.frase}</p>}
      <div className="sub-corpo">
        {org.length > 0 && <Organograma ps={org} ch={ch} />}
        {soltas.length > 0 && <div className="folhas">{soltas.map(z => <Mini key={z.id} z={z} ch={[...ch, z.id]} frase />)}</div>}
        {lugares.length > 0 && <div className="paineis">{lugares.map(y => <Painel key={y.id} y={y} ch={[...ch, y.id]} />)}</div>}
        {!fl.length && <p className="painel-vazio">{t.nada}</p>}
      </div>
    </section>
  );
}
