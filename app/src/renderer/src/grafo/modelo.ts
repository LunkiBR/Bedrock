// O modelo do grafo em faixas, tirado da base: frentes, os projetos de cada uma, e como os projetos se ligam.
// Link é o [[link]] escrito numa nota; menção é o nome de outro projeto citado sem link. Funções puras.
import type { Base, Entidade } from '@contrato/base';
import { norm } from '@/dominio';
import { f, localeAtual, plural, tt } from '@/i18n';

export interface Lugar { id: string; titulo: string; notas: number; e: Entidade }
export interface Grupo { nome: string; projetos: Lugar[] }
export interface Faixa { id: string; titulo: string; grupos: Grupo[]; projetos: Lugar[]; notas: number; e: Entidade | null }
// Duas pontas (a < b) e o que as sustenta; `exemplo` é a primeira nota que liga ou cita, para dizer o porquê.
export interface Ligacao { a: string; b: string; links: number; mencoes: number; exemplo: { de: string; para: string; link: boolean } }
export interface Tecnica { id: string; nome: string; conta: Map<string, number> }
export interface Grafo { faixas: Faixa[]; ligacoes: Ligacao[]; tecnicas: Tecnica[]; notas: number }

// Um lugar conta para uma técnica a partir de 2 notas.
export const MINIMO_TECNICA = 2;
const ehTexto = (e: Entidade): boolean => e.tipo === 'nota' || e.tipo === 'pessoa';
const escapar = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Cada nota e cada projeto apontam para o projeto em que moram. O atalho não conta: só se desce pelos filhos que têm ali a casa.
function lugares(b: Base): Map<string, string> {
  const dono = new Map<string, string>();
  const descer = (id: string, projeto: string): void => {
    if (dono.has(id)) return;
    dono.set(id, projeto);
    for (const f of b.entidades[id]?.filhos ?? []) { const c = b.entidades[f]; if (c && (!c.casa || c.casa === id)) descer(f, projeto); }
  };
  for (const e of Object.values(b.entidades)) if (e.tipo === 'projeto') descer(e.id, e.id);
  return dono;
}

// O nome do projeto e os apelidos viram uma expressão; nomes curtos e genéricos ficam de fora (só siglas de 3 letras passam).
function nomesDe(e: Entidade): RegExp | null {
  const nomes = [e.titulo, ...(e.apelidos ?? [])].map(n => n.trim()).filter(n => n.length >= 4 || /^[A-Z]{3}$/.test(n));
  return nomes.length ? new RegExp(`(?<![\\p{L}\\p{N}_])(?:${nomes.map(escapar).join('|')})(?![\\p{L}\\p{N}_])`, 'iu') : null;
}

export function construir(b: Base): Grafo {
  const dono = lugares(b), projetos = Object.values(b.entidades).filter(e => e.tipo === 'projeto');
  const notas = new Map<string, number>();
  for (const [id, p] of dono) if (ehTexto(b.entidades[id] as Entidade)) notas.set(p, (notas.get(p) ?? 0) + 1);
  const lugar = (e: Entidade): Lugar => ({ id: e.id, titulo: e.titulo, notas: notas.get(e.id) ?? 0, e });
  const ordena = (l: Lugar[]): Lugar[] => l.slice().sort((x, y) => y.notas - x.notas || x.titulo.localeCompare(y.titulo, localeAtual()));

  // Os projetos de uma frente: os que aparecem nela, direto ou por uma subfrente (cada subfrente vira um grupo).
  const projetosAbaixo = (e: Entidade, vistos = new Set<string>()): Lugar[] => e.filhos.flatMap(id => {
    const c = b.entidades[id];
    if (!c || vistos.has(id)) return [];
    vistos.add(id);
    return c.tipo === 'projeto' ? [lugar(c)] : c.tipo === 'frente' ? projetosAbaixo(c, vistos) : [];
  });
  const notasAbaixo = (e: Entidade, vistos = new Set<string>()): number => e.filhos.reduce((n, id) => {
    const c = b.entidades[id];
    if (!c || vistos.has(id)) return n;
    vistos.add(id);
    return n + (ehTexto(c) ? 1 : 0) + notasAbaixo(c, vistos);
  }, 0);
  const faixas: Faixa[] = b.raizFrentes.flatMap(id => {
    const f = b.entidades[id];
    if (!f) return [];
    const grupos: Grupo[] = [{ nome: '', projetos: ordena(f.filhos.flatMap(x => b.entidades[x]?.tipo === 'projeto' ? [lugar(b.entidades[x] as Entidade)] : [])) }];
    for (const x of f.filhos) { const s = b.entidades[x]; if (s?.tipo === 'frente') grupos.push({ nome: s.titulo, projetos: ordena(projetosAbaixo(s)) }); }
    const cheios = grupos.filter(g => g.projetos.length);
    const todos = cheios.flatMap(g => g.projetos);
    return [{ id: f.id, titulo: f.titulo, grupos: cheios, projetos: todos, notas: notasAbaixo(f), e: f }];
  });
  // Projetos que nenhuma frente mostra ainda aparecem juntos, no fim.
  const emFrente = new Set(faixas.flatMap(f => f.projetos.map(p => p.id)));
  const soltos = ordena(projetos.filter(p => !emFrente.has(p.id)).map(lugar));
  if (soltos.length) faixas.push({ id: 'projetos', titulo: tt().grafo.projetosSoltos, grupos: [{ nome: '', projetos: soltos }], projetos: soltos, notas: soltos.reduce((s, p) => s + p.notas, 0), e: null });

  // Ligações entre projetos, juntando os dois sentidos. Um nome citado numa nota que já liga ao mesmo projeto não conta de novo.
  const pares = new Map<string, Ligacao>();
  const par = (x: string, y: string, de: string, para: string, link: boolean): Ligacao => {
    const [a, c] = x < y ? [x, y] : [y, x], k = `${a}|${c}`;
    let l = pares.get(k);
    if (!l) { l = { a, b: c, links: 0, mencoes: 0, exemplo: { de, para, link } }; pares.set(k, l); }
    else if (link && !l.exemplo.link) l.exemplo = { de, para, link }; // o link é a frase mais forte do par
    return l;
  };
  const porNome = new Map<string, string>(); // nome normalizado -> id, para resolver [[link]]
  for (const e of Object.values(b.entidades)) { for (const n of [e.id, e.titulo, ...(e.apelidos ?? [])]) if (!porNome.has(norm(n))) porNome.set(norm(n), e.id); }
  const nomes = projetos.map(p => ({ p, re: nomesDe(p) }));
  for (const n of Object.values(b.entidades)) {
    const de = dono.get(n.id);
    if (!de || !ehTexto(n) || !n.conteudo) continue;
    const ligados = new Set<string>();
    for (const m of n.conteudo.matchAll(/\[\[([^\]|#]+)/g)) {
      const alvo = b.entidades[porNome.get(norm(m[1] as string)) ?? ''], para = alvo && dono.get(alvo.id);
      if (!alvo || !para || para === de) continue;
      par(de, para, n.titulo, alvo.titulo, true).links++;
      ligados.add(para);
    }
    for (const { p, re } of nomes) {
      if (p.id === de || ligados.has(p.id) || !re?.test(n.conteudo)) continue;
      par(de, p.id, n.titulo, p.titulo, false).mencoes++;
    }
  }
  const ligacoes = [...pares.values()];

  // Técnicas: a faceta "tecnica" das notas, contada por projeto.
  const contas = new Map<string, Map<string, number>>();
  for (const n of Object.values(b.entidades)) {
    const p = dono.get(n.id);
    if (!p || !ehTexto(n)) continue;
    for (const t of n.facetas?.['tecnica'] ?? []) { const c = contas.get(t) ?? new Map<string, number>(); c.set(p, (c.get(p) ?? 0) + 1); contas.set(t, c); }
  }
  const tecnicas = [...contas].map(([nome, conta]) => ({ id: norm(nome), nome, conta })).filter(t => [...t.conta.values()].some(k => k >= MINIMO_TECNICA)).sort((x, y) => x.nome.localeCompare(y.nome, localeAtual()));
  return { faixas, ligacoes, tecnicas, notas: Object.values(b.entidades).filter(ehTexto).length };
}

export const forte = (t: Tecnica | null, id: string): boolean => !!t && (t.conta.get(id) ?? 0) >= MINIMO_TECNICA;
export const ligacoesDe = (g: Grafo, id: string): (Ligacao & { outro: string })[] =>
  g.ligacoes.filter(l => l.a === id || l.b === id).map(l => ({ ...l, outro: l.a === id ? l.b : l.a })).sort((x, y) => (y.links * 2 + y.mencoes) - (x.links * 2 + x.mencoes));

export const textoLigacao = (l: Ligacao): string => { const t = tt().grafo; return [l.links && plural(l.links, t.links), l.mencoes && plural(l.mencoes, t.mencoes)].filter(Boolean).join(t.e); };

// Frase curta sobre uma ligação: o que a sustenta.
export function porque(l: Ligacao): string {
  const t = tt().grafo, { de, para, link } = l.exemplo, k = (link ? l.links : l.mencoes) - 1;
  if (link) return f(k ? t.ligaMais : t.liga, { de, para, mais: plural(k, t.links) });
  return f(k ? t.citaMais : t.cita, { de, para, mais: plural(k, t.notas) });
}
