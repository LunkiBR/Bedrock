// Desenha um ícone SVG constante (de icones-svg.ts) como elementos React, sem innerHTML.
// Só para texto SVG escrito por nós: nunca passe conteúdo vindo do usuário ou da rede.
import { cloneElement, createElement, type ReactElement, type ReactNode } from 'react';

const cache = new Map<string, ReactElement>();
const ATRIBUTO: Record<string, string> = { class: 'className', 'fill-rule': 'fillRule', 'clip-rule': 'clipRule', 'stroke-width': 'strokeWidth', 'stroke-linecap': 'strokeLinecap', 'stroke-linejoin': 'strokeLinejoin', 'stroke-dasharray': 'strokeDasharray', 'stroke-opacity': 'strokeOpacity', 'fill-opacity': 'fillOpacity', 'xmlns:xlink': 'xmlnsXlink' };

function converter(n: Element, chave: number): ReactElement {
  const props: Record<string, unknown> = { key: chave };
  for (const a of Array.from(n.attributes)) {
    if (a.name.startsWith('on')) continue;
    if (a.name === 'style') continue;
    props[ATRIBUTO[a.name] ?? a.name] = a.value;
  }
  const filhos: ReactNode[] = Array.from(n.children).map((c, i) => converter(c, i));
  return createElement(n.tagName, props, ...filhos);
}

function elemento(svg: string): ReactElement {
  let e = cache.get(svg);
  if (!e) {
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    e = converter(doc.documentElement, 0);
    cache.set(svg, e);
  }
  return e;
}

// <Svg de={CASA} /> ou com uma classe a mais: <Svg de={DOC} className="ic" />
export function Svg({ de, className }: { de: string; className?: string }): ReactElement {
  const e = elemento(de);
  if (!className) return e;
  const atual = (e.props as { className?: string }).className;
  return cloneElement(e as ReactElement<{ className?: string }>, { className: atual ? atual + ' ' + className : className });
}
