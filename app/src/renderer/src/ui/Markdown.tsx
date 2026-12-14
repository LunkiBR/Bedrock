// Markdown mínimo como elementos React (nada de innerHTML): títulos, parágrafos, listas, tarefas, tabelas, negrito, itálico,
// código, [[links]] entre entidades e PRs do GitHub. O título (# ) fica de fora: ele já está no cabeçalho da tela.
// <Markdown src={texto} aoMarcar={(linha, marcada) => ...} />: sem aoMarcar, as tarefas aparecem travadas.
import type { ReactElement, ReactNode } from 'react';
import { PrNaNota } from '@/codigo/PrNaNota';
import { achar, resolverPorNome } from '@/dominio';
import { abrir, useLoja } from '@/loja';
import { useT } from '@/i18n';
import { analisar, inline, type Lista, type Trecho } from './md-analise';

function Wiki({ alvo, rotulo }: { alvo: string; rotulo: string }): ReactElement {
  const base = useLoja(e => e.base);
  const destino = base ? resolverPorNome(base, alvo) : undefined;
  return base && destino && achar(base, destino.id)
    ? <button type="button" className="wiki" onClick={() => abrir(destino.id)}>{rotulo}</button>
    : <span className="wiki">{rotulo}</span>;
}

function Texto({ trechos }: { trechos: Trecho[] }): ReactNode {
  return trechos.map((t, i) => {
    if (t.t === 'texto') return t.v;
    if (t.t === 'negrito') return <b key={i}><Texto trechos={t.f} /></b>;
    if (t.t === 'italico') return <i key={i}><Texto trechos={t.f} /></i>;
    if (t.t === 'codigo') return <code key={i}>{t.v}</code>;
    if (t.t === 'wiki') return <Wiki key={i} alvo={t.alvo} rotulo={t.rotulo} />;
    return <PrNaNota key={i} url={t.url} cartao={false} />;
  });
}

const Inline = ({ texto }: { texto: string }): ReactNode => <Texto trechos={inline(texto)} />;

function Itens({ lista, aoMarcar }: { lista: Lista; aoMarcar: ((linha: number, marcada: boolean) => void) | undefined }): ReactElement {
  const t = useT().ui.markdown;
  const Tag = lista.ordenada ? 'ol' : 'ul';
  return (
    <Tag>
      {lista.itens.map(it => (
        <li key={it.linha}>
          {it.marca !== null && <input type="checkbox" aria-label={t.feita} checked={it.marca === 'x'} disabled={!aoMarcar} onChange={ev => aoMarcar?.(it.linha, ev.currentTarget.checked)} />}
          <Inline texto={it.texto} />
          {it.falta && <><span className="estado e-incerto">{t.falta}</span><span className="nuance-doc">{t.faltaNuance}</span></>}
          {it.sub.map((s, i) => <Itens key={i} lista={s} aoMarcar={aoMarcar} />)}
        </li>
      ))}
    </Tag>
  );
}

export function Markdown({ src, aoMarcar }: { src: string; aoMarcar?: (linha: number, marcada: boolean) => void }): ReactElement {
  return (
    <>
      {analisar(src).map((n, i) => {
        if (n.t === 'h') return n.nivel === 2 ? <h3 key={i}><Inline texto={n.texto} /></h3> : <h4 key={i}><Inline texto={n.texto} /></h4>;
        if (n.t === 'hr') return <hr key={i} className="md-hr" />;
        if (n.t === 'citacao') return <blockquote key={i}>{n.linhas.map((l, j) => <p key={j}><Inline texto={l} /></p>)}</blockquote>;
        if (n.t === 'p') return <p key={i}><Inline texto={n.texto} /></p>;
        if (n.t === 'tabela') {
          return (
            <div key={i} className="md-tabela">
              <table>
                <thead><tr>{n.cabeca.map((c, j) => <th key={j} style={{ textAlign: n.alinhar[j] ?? undefined }}><Inline texto={c} /></th>)}</tr></thead>
                <tbody>{n.linhas.map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k} style={{ textAlign: n.alinhar[k] ?? undefined }}><Inline texto={c} /></td>)}</tr>)}</tbody>
              </table>
            </div>
          );
        }
        if (n.t === 'pr') return <PrNaNota key={i} url={n.url} cartao />;
        if (n.t === 'codigo') return <pre key={i}><code>{n.texto}</code></pre>;
        return <Itens key={i} lista={n.lista} aoMarcar={aoMarcar} />;
      })}
    </>
  );
}
