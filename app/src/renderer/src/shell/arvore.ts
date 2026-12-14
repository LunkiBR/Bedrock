// A lógica pura da árvore da sidebar: onde cada coisa pode nascer, ser solta ou ser apagada, e as mudanças que isso gera.
// Sem estado nem DOM: recebe a base e devolve o que mandar ao principal (mudar() em acoes.ts e criar.ts).
// "Chave" é o caminho de uma linha na árvore ("pessoal>perfil"); as listas de topo são 'raiz:frentes' e 'raiz:projetos'.
import { HUE, type Base, type Cor, type Entidade, type MudancaEntrada } from '@contrato/base';
import { achar, agoraIso, caminhoDe, dentroDe, ehNota, filhosDe, frentes, nomeDe, novoId, projetos, slugDe, todas } from '@/dominio';
import { f, localeAtual, plural, tt } from '@/i18n';
import type { Vista } from '@/loja';
import { PECAS } from '@/ui/Peca';

export type TipoNovo = 'nota' | 'subfrente' | 'pessoa' | 'frente' | 'projeto';
// Getters: o rótulo sai do dicionário de agora, a cada leitura (o idioma pode mudar com o app aberto).
export const TIPOS_NOVO: Record<TipoNovo, string> = {
  get nota() { return tt().shell.arvore.tipos.nota; },
  get subfrente() { return tt().shell.arvore.tipos.subfrente; },
  get pessoa() { return tt().shell.arvore.tipos.pessoa; },
  get frente() { return tt().shell.arvore.tipos.frente; },
  get projeto() { return tt().shell.arvore.tipos.projeto; }
};

// Uma linha da árvore: a entidade, a chave dela e a lista onde está ('raiz:frentes' ou a chave do lugar).
export interface Origem { id: string; ch: string; pai: string }

export const ehRaiz = (ch: string): boolean => ch.startsWith('raiz:');
export const idDaChave = (ch: string): string | null => (ehRaiz(ch) ? null : (ch.split('>').pop() ?? null));
export const prefixos = (ch: string): string[] => { const p = ch.split('>'); return p.map((_, i) => p.slice(0, i + 1).join('>')); };
export const paiDaChave = (ch: string): string => ch.split('>').slice(0, -1).join('>');

// De um id de lugar (ou de uma chave, ou 'raiz:...') para a chave da lista na árvore.
export const chaveDeLugar = (b: Base, onde: string): string => (ehRaiz(onde) || onde.includes('>') ? onde : caminhoDe(b, onde).join('>'));

export function tiposEm(b: Base, ch: string): TipoNovo[] {
  if (ch === 'raiz:frentes') return ['frente'];
  if (ch === 'raiz:projetos') return ['projeto'];
  const e = achar(b, idDaChave(ch));
  if (!e || ehNota(e)) return [];
  if (e.id === 'entrada') return ['nota'];
  return e.tipo === 'projeto' ? ['nota', 'subfrente'] : ['nota', 'subfrente', 'pessoa'];
}

// O lugar onde uma coisa nova entra: a frente ou subfrente aberta na tela; na Início, a Entrada.
export function lugarAtual(b: Base, vista: Vista): string {
  if (vista.tipo === 'inicio' || vista.tipo === 'grafo' || vista.tipo === 'pendencias') return 'entrada';
  if (vista.tipo === 'pr') { const c = vista.de ? caminhoDe(b, vista.de) : []; return c.length ? c.join('>') : 'entrada'; }
  const e = achar(b, vista.id), c = vista.caminho;
  if (!e) return 'entrada';
  if (!ehNota(e)) return e.id === 'entrada' ? 'entrada' : c.join('>');
  return c.length > 1 ? c.slice(0, -1).join('>') : 'entrada';
}

export const tituloLugar = (b: Base, ch: string): string =>
  ch === 'raiz:frentes' ? tt().shell.arvore.frentes : ch === 'raiz:projetos' ? tt().shell.arvore.projetos : ch.split('>').map(id => { const e = achar(b, id); return e ? nomeDe(e) : undefined; }).join(' › ');

// Ordem da árvore, em todos os níveis.
// Ordena pelo idioma de agora; o colador é refeito só quando o idioma muda.
let colador: { locale: string; c: Intl.Collator } | undefined;
const nomes = { compare: (a: string, b: string): number => {
  const locale = localeAtual();
  if (colador?.locale !== locale) colador = { locale, c: new Intl.Collator(locale, { sensitivity: 'base', numeric: true }) };
  return colador.c.compare(a, b);
} };
const quando = (iso: string): number => Date.parse(iso);
export const ORDENS = {
  'nome-az': (a, b) => nomes.compare(a.titulo, b.titulo),
  'nome-za': (a, b) => nomes.compare(b.titulo, a.titulo),
  'edicao-recentes': (a, b) => quando(b.mudouEm) - quando(a.mudouEm),
  'edicao-antigas': (a, b) => quando(a.mudouEm) - quando(b.mudouEm),
  'criacao-recentes': (a, b) => quando(b.criadaEm) - quando(a.criadaEm),
  'criacao-antigas': (a, b) => quando(a.criadaEm) - quando(b.criadaEm)
} satisfies Record<string, (a: Entidade, b: Entidade) => number>;
export type Ordem = keyof typeof ORDENS;
export const gruposOrdem = (): { rotulo: string; itens: [Ordem, string][] }[] => {
  const t = tt().shell.arvore;
  return [
    { rotulo: t.ordemNome, itens: [['nome-az', t.az], ['nome-za', t.za]] },
    { rotulo: t.ordemEdicao, itens: [['edicao-recentes', t.recentes], ['edicao-antigas', t.antigas]] },
    { rotulo: t.ordemCriacao, itens: [['criacao-recentes', t.recentes], ['criacao-antigas', t.antigas]] }
  ];
};
export const ordenarArvore = (lista: Entidade[], ordem: Ordem): Entidade[] => [...lista].sort((a, b) => ORDENS[ordem](a, b) || nomes.compare(a.titulo, b.titulo));

export function proximaCor(b: Base): Cor {
  const usadas = [...frentes(b), ...projetos(b)].map(x => x.cor);
  return (Object.keys(HUE) as Cor[]).find(k => !usadas.includes(k)) ?? 'azul';
}

export const nomes2 = (l: string[]): string => {
  const t = tt().shell.arvore;
  return l.length > 2 ? f(t.nomes2Mais, { a: l[0] as string, b: l[1] as string, n: l.length - 2 }) : l.length === 2 ? f(t.nomes2E, { a: l[0] as string, b: l[1] as string }) : l.join('');
};

// ---------- criar ----------

export interface PlanoCriar { id: string; caminho: string[]; mudanca: MudancaEntrada; titulo: string; detalhe?: string }

// A entidade nova e a mudança que a coloca no lugar: projeto vai para raizProjetos, frente para raizFrentes, o resto para os filhos do pai.
export function planoCriar(b: Base, chave: string, tipo: TipoNovo, nome: string): PlanoCriar | null {
  const paiId = idDaChave(chave), pai = paiId ? achar(b, paiId) : undefined;
  if (!ehRaiz(chave) && !pai) return null;
  const slug = slugDe(nome), agora = agoraIso();
  const id = novoId(b, nome, tipo === 'projeto' || tipo === 'frente' ? null : paiId);
  const base = { id, titulo: nome, filhos: [], itens: [], criadaEm: agora, mudouEm: agora };
  const cor = pai?.cor ?? proximaCor(b);
  let novo: Entidade;
  if (tipo === 'nota' || tipo === 'pessoa') novo = { ...base, tipo, arquivo: slug + '.md', conteudo: '# ' + nome + '\n' };
  else if (tipo === 'projeto') novo = { ...base, tipo: 'projeto', icone: 'novo-projeto', cor, conta: 'novo', atividade: 'hoje', casa: 'projetos' };
  else novo = { ...base, tipo: 'frente', ...(PECAS[slug] ? { icone: slug } : {}), cor, conta: '0 notas' };

  const rotulo = f(tt().shell.arvore.criou, { nome });
  let mudanca: MudancaEntrada;
  if (tipo === 'projeto') mudanca = { entidades: { [id]: novo }, raizProjetos: [...b.raizProjetos, id], rotulo };
  else if (tipo === 'frente') mudanca = { entidades: { [id]: novo }, raizFrentes: [...b.raizFrentes, id], rotulo };
  else if (pai) mudanca = { entidades: { [id]: novo, [pai.id]: { ...pai, filhos: [...pai.filhos, id] } }, rotulo };
  else return null;
  const lugar = tituloLugar(b, chave);
  return {
    id, mudanca,
    caminho: ehRaiz(chave) ? [id] : [...chave.split('>'), id],
    titulo: f(tt().shell.arvore.criado[tipo], { lugar }),
    ...(paiId === 'entrada' ? { detalhe: tt().shell.arvore.agentePropoe } : {})
  };
}

// ---------- mover ----------

// Atalhos ficam onde estão (move-se a entidade na casa dela), menos projetos: esses moram em Projetos e podem estar numa frente.
// pai: a chave da lista onde a linha está.
export function podeArrastar(e: Entidade, pai: string): boolean {
  if (e.id === 'entrada') return false;
  if (e.tipo === 'projeto') return true;
  const dono = ehRaiz(pai) ? pai.slice(5) : idDaChave(pai);
  return !(e.casa && e.casa !== dono);
}

// Uma linha que mostra a entidade fora da casa dela (o projeto dentro de Clientes, o Núcleo dentro do Coletivo).
export const ehAtalhoEm = (e: Entidade, pai: string): boolean => !ehRaiz(pai) && !!e.casa && e.casa !== idDaChave(pai);

// Onde dá para soltar a linha `a`: ch é um lugar da árvore ou uma das listas de topo.
export function podeSoltar(b: Base, a: Origem, ch: string | null | undefined): boolean {
  const e = achar(b, a.id);
  if (!e || !ch || ch === a.pai) return false;
  if (e.tipo === 'projeto') {
    // Um projeto entra numa frente ou subfrente; soltar na caixa de Projetos tira ele da frente onde estava.
    if (ch === 'raiz:projetos') return !ehRaiz(a.pai);
    if (ehRaiz(ch)) return false;
    const alvo = achar(b, idDaChave(ch));
    return alvo?.tipo === 'frente' && alvo.id !== 'entrada' && !alvo.filhos.includes(a.id) && !ch.split('>').includes(a.id) && !dentroDe(b, a.id, alvo.id);
  }
  if (ch === 'raiz:projetos') return false;
  if (ch === 'raiz:frentes') return e.tipo === 'frente';
  const alvo = achar(b, idDaChave(ch));
  if (!alvo || ch.split('>').includes(a.id) || dentroDe(b, a.id, alvo.id)) return false; // nem nele mesmo, nem dentro dele (nem por atalho)
  return alvo.id === 'entrada' ? ehNota(e) : true;
}

export interface Destino { ch: string; titulo: string; nivel: number; e: Entidade | null }

// "Mover para…": a mesma árvore, só com os lugares onde dá para soltar.
export function destinosPara(b: Base, a: Origem, ordem: Ordem): Destino[] {
  const out: Destino[] = [];
  if (podeSoltar(b, a, 'raiz:frentes')) out.push({ ch: 'raiz:frentes', titulo: tt().shell.arvore.topoFrentes, nivel: 0, e: null });
  if (podeSoltar(b, a, 'raiz:projetos')) out.push({ ch: 'raiz:projetos', titulo: tt().shell.arvore.soProjetos, nivel: 0, e: null });
  const andar = (ids: string[], cam: string[], pai: string, nivel: number): void => {
    for (const x of ordenarArvore(ids.map(i => achar(b, i)).filter((e): e is Entidade => !!e), ordem)) {
      if (ehNota(x) || cam.includes(x.id) || (x.casa && x.casa !== pai)) continue;
      const ch = [...cam, x.id].join('>');
      if (podeSoltar(b, a, ch)) out.push({ ch, titulo: nomeDe(x), nivel, e: x });
      if (!ch.split('>').includes(a.id)) andar(x.filhos, [...cam, x.id], x.id, nivel + 1);
    }
  };
  andar(['entrada'], [], 'entrada', 0);
  andar(b.raizFrentes, [], 'frentes', 0);
  andar(b.raizProjetos, [], 'projetos', 0);
  return out;
}

export const rotuloDestino = (b: Base, a: Origem, ch: string): string =>
  ch === 'raiz:projetos' ? f(tt().shell.arvore.tirarDeDestino, { nome: achar(b, idDaChave(a.pai))?.titulo ?? tt().shell.arvore.frentes }) : ch === 'raiz:frentes' ? tt().shell.arvore.paraTopoFrentes : f(tt().shell.arvore.para, { nome: achar(b, idDaChave(ch))?.titulo ?? '' });

export interface PlanoAviso { mudanca: MudancaEntrada; titulo: string; detalhe?: string }

const semFilho = (e: Entidade, id: string): Entidade => ({ ...e, filhos: e.filhos.filter(x => x !== id) });
const comFilho = (e: Entidade, id: string): Entidade => ({ ...e, filhos: [...e.filhos.filter(x => x !== id), id] });

export function planoMover(b: Base, a: Origem, para: string): PlanoAviso | null {
  const e = achar(b, a.id), paraId = idDaChave(para);
  if (!e || (paraId && !achar(b, paraId))) return null;
  const entidades: Record<string, Entidade | null> = {};
  const t = tt().shell.arvore, rotulo = f(t.moveu, { nome: e.titulo });
  if (e.tipo === 'projeto') {
    // Um projeto fica numa frente só: sai da anterior. Em Projetos ele continua sempre.
    const saiu: string[] = [];
    for (const x of todas(b)) if (x.filhos.includes(a.id)) { entidades[x.id] = semFilho(x, a.id); if (x.id !== paraId) saiu.push(x.titulo); }
    const raizProjetos = b.raizProjetos.includes(a.id) ? undefined : [...b.raizProjetos, a.id];
    if (paraId) {
      const alvo = entidades[paraId] ?? b.entidades[paraId];
      if (!alvo) return null;
      entidades[paraId] = comFilho(alvo, a.id);
      entidades[a.id] = { ...e, casa: 'projetos' };
    }
    const mudanca: MudancaEntrada = { entidades, rotulo, ...(raizProjetos ? { raizProjetos } : {}) };
    return para === 'raiz:projetos'
      ? { mudanca, titulo: f(t.saiuDe, { nome: e.titulo, de: nomes2(saiu) }), detalhe: t.continuaProjetos }
      : { mudanca, titulo: f(t.agoraEm, { nome: e.titulo, lugar: tituloLugar(b, para) }), detalhe: (saiu.length ? f(t.saiuDeFrase, { de: nomes2(saiu) }) + ' ' : '') + t.continuaProjetos };
  }
  let raizFrentes: string[] | undefined;
  if (a.pai === 'raiz:frentes') raizFrentes = b.raizFrentes.filter(x => x !== a.id);
  else { const pai = achar(b, idDaChave(a.pai)); if (!pai) return null; entidades[pai.id] = semFilho(pai, a.id); }
  if (para === 'raiz:frentes') raizFrentes = [...(raizFrentes ?? b.raizFrentes), a.id];
  else if (paraId) { const alvo = entidades[paraId] ?? b.entidades[paraId]; if (!alvo) return null; entidades[paraId] = comFilho(alvo, a.id); }
  // A casa acompanha a entidade: no topo ela deixa de ter uma.
  if (e.casa) { const { casa: _fora, ...resto } = e; entidades[a.id] = paraId ? { ...resto, casa: paraId } : resto; }
  return { mudanca: { entidades, rotulo, ...(raizFrentes ? { raizFrentes } : {}) }, titulo: f(t.foiPara, { nome: e.titulo, lugar: tituloLugar(b, para) }) };
}

// Tirar um atalho de um lugar: a entidade continua na casa dela.
export function planoTirar(b: Base, a: Origem): PlanoAviso | null {
  const e = achar(b, a.id), pai = achar(b, idDaChave(a.pai));
  if (!e || !pai) return null;
  const t = tt().shell.arvore;
  return {
    mudanca: { entidades: { [pai.id]: semFilho(pai, a.id) }, rotulo: f(t.tirou, { nome: e.titulo, pai: pai.titulo }) },
    titulo: f(t.saiuDe, { nome: e.titulo, de: pai.titulo }),
    detalhe: f(t.continuaEm, { lugar: achar(b, e.casa)?.titulo ?? t.projetos })
  };
}

// ---------- renomear ----------

// Só o título muda; o id e o lugar ficam. Nome vazio ou igual não manda nada.
export function planoRenomear(b: Base, id: string, nome: string): PlanoAviso | null {
  const e = achar(b, id), novo = nome.trim().slice(0, 200);
  if (!e || !novo || novo === e.titulo) return null;
  return {
    mudanca: { entidades: { [id]: { ...e, titulo: novo, mudouEm: agoraIso() } }, rotulo: f(tt().shell.arvore.renomeou, { de: e.titulo, para: novo }) },
    titulo: f(tt().shell.arvore.agoraE, { de: e.titulo, para: novo })
  };
}

// ---------- apagar ----------

// O que vai junto ao apagar: o que mora só dentro dela. Projetos e atalhos de outros lugares ficam.
export function aApagar(b: Base, id: string): Set<string> {
  const fora = new Set([id]), fila = [id];
  while (fila.length) {
    for (const f of filhosDe(b, achar(b, fila.shift()))) {
      if (fora.has(f.id) || f.tipo === 'projeto' || (f.casa && !fora.has(f.casa))) continue;
      fora.add(f.id);
      fila.push(f.id);
    }
  }
  return fora;
}

export function planoApagar(b: Base, id: string): (PlanoAviso & { fora: Set<string> }) | null {
  const e = achar(b, id);
  if (!e || id === 'entrada') return null;
  const fora = aApagar(b, id), n = fora.size - 1;
  const entidades: Record<string, Entidade | null> = {};
  for (const k of fora) entidades[k] = null;
  for (const x of todas(b)) {
    if (fora.has(x.id)) continue;
    const filhos = x.filhos.filter(k => !fora.has(k)), semChefe = !!x.chefe && fora.has(x.chefe);
    if (filhos.length === x.filhos.length && !semChefe) continue;
    const { chefe: _chefe, ...resto } = x;
    entidades[x.id] = { ...(semChefe ? resto : x), filhos };
  }
  const raizFrentes = b.raizFrentes.filter(k => !fora.has(k)), raizProjetos = b.raizProjetos.filter(k => !fora.has(k));
  return {
    fora,
    mudanca: {
      entidades, rotulo: f(tt().shell.arvore.apagou, { nome: e.titulo }),
      ...(raizFrentes.length !== b.raizFrentes.length ? { raizFrentes } : {}),
      ...(raizProjetos.length !== b.raizProjetos.length ? { raizProjetos } : {})
    },
    titulo: f(tt().shell.arvore.apagou, { nome: e.titulo }),
    ...(n ? { detalhe: plural(n, tt().shell.arvore.comDentro) } : {})
  };
}

// Todas as chaves de lugares que têm filhos, para "Expandir tudo / Recolher tudo".
export function chavesComFilhos(b: Base): string[] {
  const out: string[] = [];
  const andar = (ids: string[], cam: string[]): void => {
    for (const id of ids) {
      const e = achar(b, id);
      if (!e || ehNota(e) || cam.includes(id)) continue;
      const fl = filhosDe(b, e), c = [...cam, id];
      if (fl.length) { out.push(c.join('>')); andar(fl.map(x => x.id), c); }
    }
  };
  andar(['entrada'], []);
  andar(b.raizFrentes, []);
  andar(b.raizProjetos, []);
  return out;
}

// Os lugares ao lado de um nível da trilha, sem quem já está no caminho.
export function irmaosNaTrilha(b: Base, c: string[], k: number): { rotulo: string; lista: Entidade[] } {
  const pai = k ? achar(b, c[k - 1]) : undefined, acima = c.slice(0, k);
  if (pai) return { rotulo: f(tt().shell.arvore.em, { nome: nomeDe(pai) }), lista: filhosDe(b, pai).filter(y => !acima.includes(y.id)) };
  if (b.raizFrentes.includes(c[0] ?? '')) return { rotulo: tt().shell.arvore.frentes, lista: frentes(b) };
  if (b.raizProjetos.includes(c[0] ?? '')) return { rotulo: tt().shell.arvore.projetos, lista: projetos(b) };
  return { rotulo: tt().shell.arvore.frentes, lista: [achar(b, c[0])].filter((e): e is Entidade => !!e) };
}

