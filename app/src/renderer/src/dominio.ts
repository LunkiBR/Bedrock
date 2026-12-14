// Leitura da base: achar, árvore, caminhos e datas. Funções puras, sem estado.
import type { Base, Entidade, Estado } from '@contrato/base';
import { f, tt } from '@/i18n';
import { pt } from '@/i18n/pt';

// Getters: o texto sai do dicionário de agora, a cada leitura (o idioma pode mudar com o app aberto).
export const ROTULO: Record<Estado, string> = {
  get firme() { return tt().dominio.estado.firme; },
  get incerto() { return tt().dominio.estado.incerto; },
  get conflito() { return tt().dominio.estado.conflito; },
  get entregue() { return tt().dominio.estado.entregue; }
};

// O título para mostrar: a Entrada é uma entidade do sistema e o nome dela acompanha o idioma (o título guardado não muda).
export const nomeDe = (e: Entidade): string => (e.id === 'entrada' && e.titulo === 'Entrada' ? tt().dominio.entrada : e.titulo);

// A frase que o app dá à Entrada ao criá-la acompanha o idioma; uma frase que a pessoa escreveu fica como está.
export const fraseDe = (e: Entidade): string | undefined => (e.id === 'entrada' && e.frase === pt.dominio.entradaFrase ? tt().dominio.entradaFrase : e.frase);

export const achar = (b: Base, id: string | null | undefined): Entidade | undefined => (id ? b.entidades[id] : undefined);
export const ehNota = (e: Entidade | undefined): boolean => e?.tipo === 'nota' || e?.tipo === 'pessoa';
export const frentes = (b: Base): Entidade[] => b.raizFrentes.map(id => b.entidades[id]).filter((e): e is Entidade => !!e);
export const projetos = (b: Base): Entidade[] => b.raizProjetos.map(id => b.entidades[id]).filter((e): e is Entidade => !!e);
export const filhosDe = (b: Base, e: Entidade | undefined): Entidade[] => (e?.filhos ?? []).map(id => b.entidades[id]).filter((x): x is Entidade => !!x);
export const todas = (b: Base): Entidade[] => Object.values(b.entidades);

// Os lugares onde a entidade aparece: a casa e os atalhos.
export function lugaresDe(b: Base, id: string): string[] {
  const l = todas(b).filter(x => x.filhos.includes(id)).map(x => x.titulo);
  if (b.raizProjetos.includes(id)) l.unshift(tt().dominio.projetos);
  return l;
}

// O caminho até a entidade, pela casa dela (um atalho não conta como caminho).
export function caminhoDe(b: Base, id: string): string[] {
  let achado: string[] | null = null;
  const busca = (ids: string[], cam: string[], pai: string): void => {
    for (const x of ids) {
      if (achado) return;
      const f = b.entidades[x];
      if (!f || cam.includes(x) || (f.casa && f.casa !== pai)) continue;
      const c = [...cam, x];
      if (x === id) { achado = c; return; }
      busca(f.filhos, c, x);
    }
  };
  busca(b.raizFrentes, [], 'frentes');
  if (!achado) busca(b.raizProjetos, [], 'projetos');
  if (!achado && b.entidades.entrada) busca(['entrada'], [], 'frentes');
  return achado ?? [id];
}

// O alvo está dentro de id (é descendente dele), para não soltar uma frente dentro dela mesma.
export function dentroDe(b: Base, id: string, alvo: string): boolean {
  const vistos = new Set<string>(), pilha = [...(b.entidades[id]?.filhos ?? [])];
  while (pilha.length) {
    const x = pilha.pop() as string;
    if (x === alvo) return true;
    if (vistos.has(x)) continue;
    vistos.add(x);
    pilha.push(...(b.entidades[x]?.filhos ?? []));
  }
  return false;
}

// "há 20 min", "há 2 h", "ontem", "há 3 dias", "30/11", "set.": o jeito do protótipo de dizer quando mudou.
export function quandoMudou(iso: string, agora: Date = new Date()): string {
  const q = tt().dominio.quando, d = new Date(iso), min = (agora.getTime() - d.getTime()) / 60000;
  if (min < 1) return q.agora;
  if (min < 60) return f(q.min, { n: Math.floor(min) });
  const ontem = new Date(agora); ontem.setDate(agora.getDate() - 1);
  if (d.toDateString() === agora.toDateString()) return f(q.h, { n: Math.floor(min / 60) });
  if (d.toDateString() === ontem.toDateString()) return q.ontem;
  const dias = Math.floor(min / 1440);
  if (dias < 7) return f(q.dias, { n: Math.max(2, dias) });
  if (dias < 14) return q.semana;
  if (dias < 60) return f(q.dataCurta, { d: String(d.getDate()).padStart(2, '0'), m: String(d.getMonth() + 1).padStart(2, '0') });
  return q.meses.split(' ')[d.getMonth()] + (d.getFullYear() !== agora.getFullYear() ? ' ' + d.getFullYear() : '');
}

export const idadeMin = (iso: string, agora: Date = new Date()): number => (agora.getTime() - new Date(iso).getTime()) / 60000;

// Um ponto só na sidebar, e só quando pede atenção.
export const marcaDe = (e: Entidade): Estado | undefined => (['conflito', 'incerto', 'entregue'] as const).find(x => e.itens.some(([y]) => y === x));

export const norm = (t: string): string => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
export const slugDe = (t: string): string => norm(t).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'sem-nome';

// Resolve [[alvo]] por id, título exato, sameAs ou apelido inequívoco (evita ligar apelido ambíguo como "João" ao alvo errado).
export function resolverPorNome(b: Base, alvo: string): Entidade | undefined {
  const q = norm(alvo.replace(/\.md$/i, ''));
  if (!q) return undefined;
  const direto = b.entidades[alvo] ?? b.entidades[q];
  if (direto) return direto;
  const lista = todas(b);
  const porTitulo = lista.find(x => norm(x.titulo) === q);
  if (porTitulo) return porTitulo;
  const porSameAs = lista.find(x => (x.sameAs ?? []).some(s => norm(s) === q));
  if (porSameAs) return porSameAs;
  const porApelido = lista.filter(x => (x.apelidos ?? []).some(a => norm(a) === q));
  return porApelido.length === 1 ? porApelido[0] : undefined;
}

// Id novo e livre: dentro de um pai vira "pai/slug" (como o protótipo); no topo, só o slug.
export function novoId(b: Base, titulo: string, pai: string | null): string {
  const base = ((pai && pai !== 'entrada' ? pai + '/' : pai === 'entrada' ? 'entrada/' : '') + slugDe(titulo)).slice(0, 180);
  let id = base, n = 2;
  while (b.entidades[id]) id = base + '-' + n++;
  return id;
}

export const agoraIso = (): string => new Date().toISOString();
