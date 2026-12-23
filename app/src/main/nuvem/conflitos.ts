// Os lugares que mudaram nos dois lados (.bedrock/conflitos/<id>.json, escritos por nuvem/juntar.mjs): o que mostrar e como aplicar a escolha.
// Puro: recebe a base e os textos, devolve o que muda. Quem lê e grava é nuvem/index.ts.
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { Base, Entidade } from '@contrato/base';
import type { ConflitoNuvem } from '@contrato/nuvem';
import { f, tm } from '../i18n';
import { separarId } from '../pasta';

export const ConflitoGuardado = z.object({
  id: z.string().regex(/^[0-9a-f]{12}$/),
  quando: z.iso.datetime({ offset: true }),
  situacao: z.string(),
  caminho: z.string().max(400),
  onde: z.string().max(4000),
  ficou: z.unknown(),
  outro: z.unknown(),
  binario: z.boolean().optional()
}).loose();
export type ConflitoGuardado = z.infer<typeof ConflitoGuardado>;
export type Escolha = 'aqui' | 'nuvem';

export const REGISTRO = '.bedrock/entidades.json';
const ESTADO = /^\.bedrock\/estado\/(.+)\.json$/;
// O que o app acerta sozinho pela pasta: não há o que escolher.
const TECNICO = /\/(caminho|arquivo|criadaEm|mudouEm)$/;

type Objeto = Record<string, unknown>;
const ehObjeto = (x: unknown): x is Objeto => typeof x === 'object' && x !== null && !Array.isArray(x);

// ---------- Um lugar dentro de um JSON, como juntar.mjs o escreve: chaves separadas por /, itens de lista pelo id ----------

const chaveDe = (x: unknown): string => (typeof x === 'string' ? x : ehObjeto(x) && typeof x.id === 'string' ? x.id : JSON.stringify(x));
// Um id pode ter / (liga/growth): vale a maior chave que casa com o começo.
function passo(x: unknown, onde: string): { chave: string; resto: string } {
  const chaves = Array.isArray(x) ? x.map(chaveDe) : ehObjeto(x) ? Object.keys(x) : [];
  const chave = chaves.filter(k => onde === k || onde.startsWith(k + '/')).sort((a, b) => b.length - a.length)[0] ?? onde;
  return { chave, resto: onde.slice(chave.length + 1) };
}
const filho = (x: unknown, chave: string): unknown => (Array.isArray(x) ? x.find(i => chaveDe(i) === chave) : ehObjeto(x) ? x[chave] : undefined);

export function lerEm(x: unknown, onde: string): unknown {
  if (!onde) return x;
  const { chave, resto } = passo(x, onde), v = filho(x, chave);
  return resto && v !== undefined ? lerEm(v, resto) : v;
}

// Uma cópia de x com `valor` no lugar; null tira o que está lá.
export function porEm(x: unknown, onde: string, valor: unknown): unknown {
  if (!onde) return valor;
  const { chave, resto } = passo(x, onde), novo = resto ? porEm(filho(x, chave), resto, valor) : valor, sai = !resto && valor === null;
  if (Array.isArray(x)) {
    if (sai) return x.filter(i => chaveDe(i) !== chave);
    return x.some(i => chaveDe(i) === chave) ? x.map((i: unknown) => (chaveDe(i) === chave ? novo : i)) : [...x, novo];
  }
  if (!ehObjeto(x)) throw new Error(tm().nuvem.lugarSumiu);
  const { [chave]: _, ...outros } = x;
  return sai ? outros : { ...x, [chave]: novo };
}

// ---------- Os trechos diferentes entre dois textos, por linha ----------

export interface Trecho { igual?: string[]; aqui?: string[]; nuvem?: string[] }

export function trechos(aqui: string, nuvem: string): Trecho[] {
  const a = aqui.replace(/\r\n/g, '\n').split('\n'), b = nuvem.replace(/\r\n/g, '\n').split('\n');
  let ini = 0, fa = a.length, fb = b.length;
  while (ini < fa && ini < fb && a[ini] === b[ini]) ini++;
  while (fa > ini && fb > ini && a[fa - 1] === b[fb - 1]) { fa--; fb--; }
  const n = fa - ini, m = fb - ini, larg = m + 1, saida: Trecho[] = [];
  const por = (lado: 'igual' | 'aqui' | 'nuvem', l: string): void => {
    let u = saida.at(-1);
    if (!u || (lado === 'igual') !== !!u.igual) { u = lado === 'igual' ? { igual: [] } : { aqui: [], nuvem: [] }; saida.push(u); }
    u[lado]?.push(l);
  };
  for (let i = 0; i < ini; i++) por('igual', a[i] ?? '');
  // shortcut: a tabela inteira na memória, até 4 milhões de células (2 mil por 2 mil linhas mudadas); acima disso o miolo vira um trecho só.
  const t = n * m <= 4e6 ? new Uint16Array((n + 1) * larg) : null;
  const em = (i: number, j: number): number => t?.[i * larg + j] ?? 0;
  if (t) for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i * larg + j] = a[ini + i] === b[ini + j] ? em(i + 1, j + 1) + 1 : Math.max(em(i + 1, j), em(i, j + 1));
  let i = 0, j = 0;
  while (i < n || j < m) {
    if (t && i < n && j < m && a[ini + i] === b[ini + j]) { por('igual', a[ini + i] ?? ''); i++; j++; }
    else if (i < n && (j >= m || em(i + 1, j) >= em(i, j + 1))) por('aqui', a[ini + i++] ?? '');
    else por('nuvem', b[ini + j++] ?? '');
  }
  for (let k = fa; k < a.length; k++) por('igual', a[k] ?? '');
  return saida;
}

// O texto com o lado escolhido em cada trecho diferente.
export function montarTexto(ts: Trecho[], escolhas: Escolha[], quebra = '\n'): string {
  let k = 0;
  return ts.flatMap(t => t.igual ?? (escolhas[k++] === 'nuvem' ? t.nuvem : t.aqui) ?? []).join(quebra);
}

// A data do topo da nota muda a cada gravação e não diz nada: a de lá fica igual à daqui antes de comparar.
function semCarimbo(aqui: string, nuvem: string): string {
  return ['atualizado', 'mudouEm'].reduce((t, c) => {
    const l = aqui.match(new RegExp(`^${c}: .*$`, 'm'))?.[0];
    return l && t.startsWith('---') ? t.replace(new RegExp(`^${c}: .*$`, 'm'), () => l.replace(/\r$/, '')) : t;
  }, nuvem);
}
export const trechosDaNota = (aqui: string, outro: string): Trecho[] => trechos(aqui, semCarimbo(aqui, separarId(outro).conteudo));

// ---------- O que mostrar ----------

export interface Contexto {
  base: Base;
  idDoCaminho: (rel: string) => string | undefined;
  // O JSON de agora de um arquivo da pasta (null: não existe ou não abre) e o nome do projeto de um estado.
  json: unknown;
}

const texto = (x: unknown): string | null => (typeof x === 'string' ? x : null);
// Um valor em palavras: o texto de uma decisão, o nome de uma entidade, uma lista em linhas. Nunca o JSON.
export function emPalavras(v: unknown, base: Base): string | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'boolean') return v ? tm().nuvem.sim : tm().nuvem.nao;
  if (typeof v !== 'object') return base.entidades[String(v)]?.titulo ?? String(v);
  if (Array.isArray(v)) return v.map(i => emPalavras(Array.isArray(i) ? i.at(-1) : i, base)).filter(Boolean).join('\n') || null;
  const o = v as Objeto;
  return texto(o.texto) ?? texto(o.titulo) ?? (Object.values(o).map(i => emPalavras(i, base)).filter(Boolean).join(' · ') || null);
}

const marcaDe = (...x: unknown[]): string => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);
const ultimo = (onde: string): string => onde.split('/').at(-1) ?? '';
const nomeDoArquivo = (c: string): string => (c.split('/').at(-1) ?? c).replace(/\.md$/i, '');

export function entidadeDaNota(c: ConflitoGuardado, x: Contexto): Entidade | undefined {
  const t = texto(c.outro) ?? texto(c.ficou), id = (t && separarId(t).id) || x.idDoCaminho(c.caminho);
  return id ? x.base.entidades[id] : undefined;
}
// A entidade de um conflito no registro e o que vem depois dela no caminho ('' quando é ela inteira).
export function noRegistro(c: ConflitoGuardado, base: Base): { id: string; resto: string } | null {
  if (c.caminho !== REGISTRO || !c.onde.startsWith('entidades/')) return null;
  const { chave, resto } = passo(base.entidades, c.onde.slice('entidades/'.length));
  return { id: chave, resto };
}

// O conflito como a pessoa vê, ou null se não há o que escolher (os dois lados já são iguais, ou é só um dado técnico).
export function mostrar(c: ConflitoGuardado, x: Contexto): ConflitoNuvem | null {
  const t = tm().nuvem, base = x.base;
  if (c.situacao !== 'aberto' || TECNICO.test(c.onde)) return null;
  const visto = (tipo: ConflitoNuvem['tipo'], titulo: string, onde: string, entidade: string | null, partes: ConflitoNuvem['partes'], ...marca: unknown[]): ConflitoNuvem =>
    ({ id: c.id, quando: new Date(c.quando).toISOString(), tipo, titulo, onde, entidade, partes, marca: marcaDe(partes, ...marca) });
  if (/\.md$/i.test(c.caminho) && !c.onde) {
    const e = entidadeDaNota(c, x);
    if (!e) return null;
    const lugar = base.entidades[e.casa ?? '']?.titulo, onde = lugar ? f(t.notaEm, { onde: lugar }) : t.nota;
    if (c.outro === null) return visto('apagado', e.titulo, onde, e.id, [{ aqui: separarId(e.conteudo ?? '').conteudo.trim() || null, nuvem: null }]);
    if (typeof c.outro !== 'string' || c.binario) return null;
    const dif = trechosDaNota(e.conteudo ?? '', c.outro).filter(p => !p.igual);
    const junto = (l: string[] | undefined): string | null => l?.join('\n').trim() || null;
    return dif.length ? visto('nota', e.titulo, onde, e.id, dif.map(p => ({ aqui: junto(p.aqui), nuvem: junto(p.nuvem) })), e.conteudo ?? '') : null;
  }
  if (c.caminho.endsWith('.json') && c.onde) {
    const reg = noRegistro(c, base), estado = ESTADO.exec(c.caminho)?.[1];
    // Uma entidade que saiu, ou a ordem das raízes: nada a escolher.
    if (c.caminho === REGISTRO && (!reg || !base.entidades[reg.id])) return null;
    const agora = lerEm(c.caminho === REGISTRO ? base : x.json, c.onde);
    if (JSON.stringify(agora ?? null) === JSON.stringify(c.outro ?? null)) return null;
    const e = reg ? base.entidades[reg.id] : estado ? Object.values(base.entidades).find(i => i.id === (x.json as Objeto | null)?.projeto) : undefined;
    const rotulo = estado
      ? ({ decisoes: t.decisao, emAberto: t.pendencia, agora: t.fato } as Record<string, string>)[c.onde.split('/')[0] ?? ''] ?? t.registro
      : (t.campos as Record<string, string>)[ultimo(c.onde)] ?? (reg?.resto ? t.registro : t.entidade);
    const partes = [{ aqui: emPalavras(agora, base), nuvem: emPalavras(c.outro, base) }];
    return visto(c.outro === null ? 'apagado' : 'campo', e?.titulo ?? nomeDoArquivo(c.caminho), rotulo, e?.id ?? null, partes, agora);
  }
  // Um arquivo inteiro (imagem, PDF, JSON que não abre): sem texto para comparar, só o nome.
  return visto(c.outro === null ? 'apagado' : 'arquivo', nomeDoArquivo(c.caminho), t.arquivo, null, [{ aqui: t.arquivoAqui, nuvem: c.outro === null ? null : t.arquivoNuvem }], c.id);
}

// Tirar uma entidade: ela, e o nome dela de onde aparece. Com coisas dentro não: quem apaga uma árvore é a pessoa, olhando para ela.
export function semEntidade(base: Base, id: string): { entidades: Record<string, Entidade | null>; raizFrentes: string[]; raizProjetos: string[] } {
  if (base.entidades[id]?.filhos.length) throw new Error(tm().nuvem.temCoisasDentro);
  const pais = Object.values(base.entidades).filter(e => e.filhos.includes(id)).map(e => [e.id, { ...e, filhos: e.filhos.filter(x => x !== id) }] as const);
  const sem = (l: string[]): string[] => l.filter(x => x !== id);
  return { entidades: { ...Object.fromEntries(pais), [id]: null }, raizFrentes: sem(base.raizFrentes), raizProjetos: sem(base.raizProjetos) };
}
