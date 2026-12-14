// A ordem dos resultados da busca (Ctrl K), com o motor do agente: várias palavras (todas precisam aparecer), apelidos,
// a seção da nota com o trecho, decisões e pendências com vigente e substituída, e filtros por tipo, lugar e semana.
// Pesos do motor do MCP: título 4, apelidos 3,5, seção 2, corpo 1. Função pura: recebe a base e devolve a lista; a tela só desenha.
import type { Base, Entidade, TipoEntidade } from '@contrato/base';
import type { AchadoAgente, AfirmacaoBusca } from '@contrato/busca';
import { caminhoDe, ehNota, frentes, projetos, todas } from '@/dominio';
import { tt } from '@/i18n';

export interface Resultado {
  // A entidade que se abre ao escolher (a dona da fonte ou da decisão, quando o achado é um deles).
  id: string;
  grupo: string;
  trecho?: string;
  // Nome do arquivo, quando o achado é texto de fonte.
  fonte?: string;
  // A seção da nota em que as palavras aparecem.
  secao?: string;
  // O apelido que casou, quando o título não casa ("Também chamado AutoCAD MCP").
  apelido?: string;
  // A decisão, pendência ou fato achado.
  a?: AfirmacaoBusca;
}

export type TipoFiltro = 'tudo' | 'decisoes' | 'notas';
export interface Filtro { tipo: TipoFiltro; em: string | null; semana: boolean }
export const SEM_FILTRO: Filtro = { tipo: 'tudo', em: null, semana: false };
export const TIPOS_FILTRO: TipoFiltro[] = ['tudo', 'decisoes', 'notas'];

// O que vem de fora da base: as decisões dos estados, o que o motor do agente achou (null: sem ele) e a hora, para "esta semana".
export interface Contexto { afirmacoes: AfirmacaoBusca[]; agente: AchadoAgente[] | null; agora: Date }

const ORDEM_TIPO: TipoEntidade[] = ['frente', 'projeto', 'nota', 'pessoa'];
// Os nomes dos grupos, no idioma de agora (lidos na hora de montar a lista).
export const grupoDecisoes = (): string => tt().busca.grupo.decisoes;
export const grupoNotas = (): string => tt().busca.grupo.notas;
export const grupoFontes = (): string => tt().busca.grupo.fontes;
const LIMITE = { titulo: 8, notas: 5, fontes: 4, recentes: 6, decisoes: 4, soDecisoes: 12 } as const;
const SEMANA_MS = 7 * 86_400_000;

// Minúsculas e sem acento, sem mudar o comprimento do texto (para o índice valer no original).
export const dobrar = (t: string): string => t.replace(/[^ -~\n\t]/g, c => c.normalize('NFD')[0] ?? c).toLowerCase();

// Tira a marcação do Markdown de uma linha: [[link]], **negrito** e `código`.
export const limpar = (t: string): string => t.replace(/\[\[([^\]]+)\]\]/g, '$1').replace(/\*\*|`/g, '').trim();

// Palavras que não dizem nada, em português e em inglês.
const PARADAS = new Set('a o as os um uma de da do das dos e em no na nos nas que se por para pra com sem onde fica ficou qual quais quem como quando foi esta este essa esse isso sobre the of and to in on for with is are where what how which who when about this that'.split(' '));

// As palavras da consulta sem as que não dizem nada ("onde fica o"); se só sobrarem essas, valem elas.
// Como no FTS5 do MCP, hífen e sublinhado separam palavras: "autocad-mcp" acha "AutoCAD MCP".
export function termosDe(q: string): string[] {
  const t = dobrar(q).split(/[^\p{L}\p{N}]+/u).filter(Boolean), s = t.filter(x => !PARADAS.has(x));
  return s.length ? s : t;
}

// Soma, por palavra, o maior peso entre os campos (já dobrados) em que ela aparece; uma palavra que não aparece em nenhum zera.
export function pontos(campos: [string, number][], ts: string[]): number {
  let s = 0;
  for (const t of ts) {
    let m = 0;
    for (const [x, p] of campos) if (p > m && x.includes(t)) m = p;
    if (!m) return 0;
    s += m;
  }
  return s;
}

// Os pedaços do texto, marcados onde as palavras aparecem. Um hífen ou sublinhado entre duas marcas entra nelas: "autocad-mcp" inteiro.
export function marcas(t: string, ts: string[]): [string, boolean][] {
  const n = dobrar(t), m = Array.from({ length: t.length }, () => false);
  for (const x of ts) for (let i = n.indexOf(x); i >= 0; i = n.indexOf(x, i + 1)) m.fill(true, i, i + x.length);
  for (let i = 1; i < t.length - 1; i++) if (!m[i] && m[i - 1] && m[i + 1] && /[-_]/.test(t[i] ?? '')) m[i] = true;
  const r: [string, boolean][] = [];
  for (let i = 0, j = 0; i < t.length; i = j) {
    for (j = i; j < t.length && m[j] === m[i]; j++);
    r.push([t.slice(i, j), !!m[i]]);
  }
  return r;
}

// O trecho começa um pouco antes da primeira palavra achada; o fim corta pelo CSS.
export function trechoDe(l: string, ts: string[]): string {
  const n = dobrar(l), is = ts.map(t => n.indexOf(t)).filter(i => i >= 0), i = is.length ? Math.min(...is) : -1;
  return i > 48 ? '…' + l.slice(l.lastIndexOf(' ', i - 24) + 1) : l;
}

// A linha que tem mais palavras da consulta.
const melhorLinha = (ls: string[], ts: string[]): string =>
  ls.map(l => ({ l, n: ts.filter(t => dobrar(l).includes(t)).length })).sort((a, b) => b.n - a.n)[0]?.l ?? '';

// A nota em seções: a introdução (sem título) e cada ##, com as linhas sem marcação de lista. Dobradas uma vez por versão da nota.
interface Secao { titulo: string; linhas: string[]; tituloD: string; corpoD: string }
const secoes = new WeakMap<Entidade, Secao[]>();
function secoesDe(e: Entidade): Secao[] {
  let s = secoes.get(e);
  if (!s) {
    const l: { titulo: string; linhas: string[] }[] = [{ titulo: '', linhas: [] }];
    for (const x of (e.conteudo ?? '').split('\n')) {
      const h = /^(#{1,3})\s+(.*)/.exec(x);
      if (h) { if ((h[1] ?? '').length > 1) l.push({ titulo: limpar(h[2] ?? ''), linhas: [] }); }
      else if (x.trim()) l.at(-1)?.linhas.push(limpar(x.replace(/^\s*[-*]\s+(\[.\]\s+)?/, '')));
    }
    s = l.filter(x => x.linhas.length).map(x => ({ ...x, tituloD: dobrar(x.titulo), corpoD: dobrar(x.linhas.join(' ')) }));
    secoes.set(e, s);
  }
  return s;
}

// O texto das fontes pode ter milhões de caracteres: dobra uma vez por fonte e guarda.
const dobrados = new WeakMap<object, string>();
function textoDobrado(dono: object, texto: string): string {
  let d = dobrados.get(dono);
  if (d === undefined) { d = dobrar(texto); dobrados.set(dono, d); }
  return d;
}

function linhaEm(texto: string, i: number): string {
  const ini = texto.lastIndexOf('\n', i) + 1, fim = texto.indexOf('\n', i);
  return texto.slice(ini, fim < 0 ? texto.length : fim);
}

const nomes = (x: Entidade): string => dobrar((x.apelidos ?? []).join(' · '));

export function resultadosBusca(base: Base, q: string, recentes: string[], f: Filtro = SEM_FILTRO, ctx: Partial<Contexto> = {}): Resultado[] {
  const ts = termosDe(q), agora = (ctx.agora ?? new Date()).getTime();
  if (!ts.length && f.tipo === 'tudo' && !f.em && !f.semana) {
    const r = recentes.map(id => base.entidades[id]).filter((x): x is Entidade => !!x);
    return r.length
      ? r.slice(0, LIMITE.recentes).map(x => ({ id: x.id, grupo: tt().busca.grupo.recentes }))
      : [...frentes(base), ...projetos(base)].slice(0, LIMITE.recentes).map(x => ({ id: x.id, grupo: tt().busca.grupo.frentesProjetos }));
  }
  const dentro = (id: string): boolean => !f.em || caminhoDe(base, id).includes(f.em);
  const recente = (iso: string): boolean => !f.semana || agora - new Date(iso).getTime() < SEMANA_MS;
  const res: Resultado[] = [];

  if (f.tipo !== 'notas') {
    // A vigente vem antes da que ela trocou; sem palavras (só filtros), as mais novas.
    res.push(...(ctx.afirmacoes ?? []).flatMap(a => {
      const e = base.entidades[a.entidade];
      if (!e || !dentro(e.id) || !recente(a.data + 'T00:00')) return [];
      // O nome da entidade ajuda a refinar ("pac autocad"), mas ao menos uma palavra precisa estar no texto da decisão.
      const texto = dobrar(a.texto);
      const s = !ts.length ? 1 : ts.some(t => texto.includes(t)) ? pontos([[texto, 4], [dobrar(e.titulo), 1], [nomes(e), 1]], ts) : 0;
      return s ? [{ a, s }] : [];
    }).sort((x, y) => y.s - x.s || Number(x.a.substituida) - Number(y.a.substituida) || y.a.data.localeCompare(x.a.data))
      .slice(0, f.tipo === 'decisoes' ? LIMITE.soDecisoes : LIMITE.decisoes).map(({ a }) => ({ id: a.entidade, grupo: grupoDecisoes(), a })));
    if (f.tipo === 'decisoes') return res;
  }

  const ents = todas(base).filter(x => x.id !== 'entrada' && dentro(x.id) && recente(x.mudouEm) && (f.tipo === 'tudo' || x.tipo === 'nota'));
  const porNome = ents.flatMap(x => {
    const s = ts.length ? pontos([[dobrar(x.titulo), 4], [nomes(x), 3.5], [dobrar(x.frase ?? ''), 1]], ts) : 1;
    return s ? [{ x, s }] : [];
  }).sort((a, b) => b.s - a.s).slice(0, LIMITE.titulo).sort((a, b) => ORDEM_TIPO.indexOf(a.x.tipo) - ORDEM_TIPO.indexOf(b.x.tipo))
    .map(({ x }): Resultado => {
      const apelido = ts.length && !pontos([[dobrar(x.titulo), 4]], ts) ? x.apelidos?.find(p => pontos([[dobrar(p), 1]], ts)) : undefined;
      return { id: x.id, grupo: tt().busca.grupo[x.tipo], ...(apelido ? { apelido } : {}) };
    });
  res.push(...porNome);
  if (!ts.length) return res;

  // Dentro das notas: a seção que mais casa, com o trecho.
  const ja = new Set(porNome.map(r => r.id));
  const locais = ents.filter(x => ehNota(x) && !ja.has(x.id)).flatMap(x => {
    const campos: [string, number][] = [[dobrar(x.titulo), 4], [nomes(x), 3.5]];
    let melhor: { s: number; r: Resultado } | null = null;
    for (const sec of secoesDe(x)) {
      const s = pontos([...campos, [sec.tituloD, 2], [sec.corpoD, 1]], ts);
      if (s && (!melhor || s > melhor.s)) melhor = { s, r: { id: x.id, grupo: grupoNotas(), ...(sec.titulo ? { secao: sec.titulo } : {}), trecho: trechoDe(melhorLinha(sec.linhas, ts), ts) } };
    }
    return melhor ? [melhor] : [];
  }).sort((a, b) => b.s - a.s).map(m => m.r);
  // O motor do agente completa com o que acha pelo radical ("técnicas" por "técnico"). O que ele trouxe só pelo sentido,
  // sem nenhuma palavra em comum, numa caixa de busca mais atrapalha que ajuda.
  const radicais = ts.map(t => t.slice(0, Math.max(4, t.length - 2)));
  const doAgente = (ctx.agente ?? []).flatMap((c): Resultado[] => {
    const x = base.entidades[c.entidade];
    if (!x || !ehNota(x) || ja.has(x.id) || !ents.includes(x) || locais.some(r => r.id === x.id)) return [];
    // O título da seção já vai ao lado do nome da nota: o trecho fica com as linhas.
    const ls = c.trecho.split('\n').filter(l => !/^\s*#/.test(l)).map(l => limpar(l.replace(/^\s*[-*]\s+(\[.\]\s+)?/, ''))).filter(Boolean);
    if (!radicais.some(r => dobrar([x.titulo, c.secao, ...ls].join(' ')).includes(r))) return [];
    const secao = dobrar(c.secao) === dobrar(x.titulo) ? '' : c.secao;
    return [{ id: x.id, grupo: grupoNotas(), ...(secao ? { secao } : {}), trecho: trechoDe(melhorLinha(ls, radicais), radicais) }];
  });
  res.push(...[...locais, ...doAgente].slice(0, LIMITE.notas));
  if (f.tipo !== 'tudo') return res;

  const nasFontes: Resultado[] = [];
  for (const fo of Object.values(base.fontes)) {
    if (nasFontes.length >= LIMITE.fontes) break;
    if (fo.estado !== 'pronta' || !fo.entidade || !base.entidades[fo.entidade] || !fo.texto || !dentro(fo.entidade) || !recente(fo.criadaEm)) continue;
    const d = textoDobrado(fo, fo.texto);
    if (!ts.every(t => d.includes(t))) continue;
    nasFontes.push({ id: fo.entidade, grupo: grupoFontes(), fonte: fo.nome, trecho: trechoDe(limpar(linhaEm(fo.texto, d.indexOf(ts[0] ?? ''))), ts) });
  }
  return [...res, ...nasFontes];
}
