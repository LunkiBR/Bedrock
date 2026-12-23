// As artes de rocha (public/arte/estratos-*.webp) são máscaras sem cor: o CSS pinta por elas com o matiz (--h) de quem as usa, nos dois temas.
import type { CSSProperties } from 'react';
import { HUE, type Cor } from '@contrato/base';

export type Arte = 'arco' | 'morro';
// O roxo do Bedrock, para o que não tem dono.
const MARCA = 285;

export const estiloArte = (arte: Arte, cor?: Cor | undefined): CSSProperties =>
  ({ '--h': cor ? HUE[cor] : MARCA, '--arte': 'url("' + new URL('arte/estratos-' + arte + '.webp', document.baseURI).href + '")' }) as CSSProperties;

// Cada projeto mostra um pedaço diferente da mesma rocha, sempre o mesmo para ele.
export function corteDe(id: string): string {
  let n = 0;
  for (const c of id) n = (n * 31 + (c.codePointAt(0) ?? 0)) % 9973;
  return (n % 101) + '% ' + (14 + (n % 23)) + '%';
}
