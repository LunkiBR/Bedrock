// Leitura do Markdown do Obsidian: frontmatter, registro de projetos, ESTADO-ATUAL, capturas e INDEX.
// Puro e determinístico: recebe texto e devolve dados; quem lê e escreve disco é migrar.ts.
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { Afirmacao, EstadoProjeto, PassoLinha } from '../contrato/estado';

export type AfirmacaoEntrada = z.input<typeof Afirmacao>;
export type EstadoEntrada = z.input<typeof EstadoProjeto>;

const DATA = /\b(20\d{2}-\d{2}-\d{2})\b/;
// Data no começo de um item: "2026-12-03:", "**2026-11-04** -", "2026-12-03 (tarde):".
const DATA_INICIO = /^\**(20\d{2}-\d{2}-\d{2})\**(?:\s*\([^)]*\))?\s*(?:[:\-\u2013\u2014]\s*)?/;
const ID_VALIDO = /^[a-z0-9][a-z0-9/_.-]*$/;
export const diaValido = (d: string): boolean => z.iso.date().safeParse(d).success;
export const hash = (t: string, n = 12): string => createHash('sha1').update(t).digest('hex').slice(0, n);
export const idValido = (t: string): boolean => t.length <= 200 && ID_VALIDO.test(t);

export const semAcento = (t: string): string => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export const slug = (t: string): string => semAcento(t).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'sem-nome';
const cortar = (t: string, max: number): string => (t.length > max ? t.slice(0, max - 3).trimEnd() + '...' : t);

// ---------- frontmatter ----------

const FM = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

export function separar(md: string): { fm: string | null; corpo: string } {
  const m = FM.exec(md);
  return m ? { fm: m[1] ?? '', corpo: md.slice(m[0].length) } : { fm: null, corpo: md };
}

// Um campo escalar do topo do frontmatter, sem aspas (o vault tem até '"2026-12-03"').
export function campo(fm: string | null, nome: string): string | undefined {
  const m = fm && new RegExp('^' + nome + ':[ \\t]*(.+)$', 'm').exec(fm);
  if (!m?.[1]) return undefined;
  let v = m[1].trim();
  while (/^(['"]).*\1$/.test(v)) v = v.slice(1, -1).trim();
  return v || undefined;
}

// Põe o id (e a vigência arquivado, faceta do modelo de conhecimento) no frontmatter, sem tocar no resto do arquivo.
export function comId(md: string, id: string, arquivado: boolean): string {
  const extra = (fm: string | null): string[] => [
    ...(campo(fm, 'id') === id ? [] : ['id: ' + id]),
    ...(arquivado && campo(fm, 'vigencia') !== 'arquivado' ? ['vigencia: arquivado'] : [])
  ];
  const m = FM.exec(md);
  if (!m) return ['---', ...extra(null), '---', ''].join('\n') + md;
  const fm = m[1] ?? '';
  const linhas = extra(fm);
  if (!linhas.length) return md;
  const nl = m[0].includes('\r\n') ? '\r\n' : '\n';
  // Só sai a linha que está sendo trocada: uma vigência de outro valor fica se a nota não é arquivada.
  const trocadas = new Set(linhas.map(l => l.slice(0, l.indexOf(':') + 1)));
  const sem = (fm ? fm.split(/\r?\n/) : []).filter(l => !trocadas.has(l.slice(0, l.indexOf(':') + 1)));
  return '---' + nl + [...linhas, ...sem].join(nl) + nl + md.slice(m[0].indexOf(nl + '---') + nl.length);
}

export function tituloH1(corpo: string): string | undefined {
  const m = /^#[ \t]+(.+)$/m.exec(corpo);
  return m?.[1]?.trim();
}

// ---------- Sistema/projetos.md ----------

export interface LinhaRegistro { slug: string; apelidos: string[]; pasta: string; repo?: string; escopo?: string }

export function lerRegistro(md: string): LinhaRegistro[] {
  const celulas = (l: string): string[] => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
  const linhas = md.split(/\r?\n/);
  const i = linhas.findIndex(l => l.trim().startsWith('|') && /\bslug\b/i.test(l) && /\bpasta\b/i.test(l));
  if (i < 0) return [];
  const cab = celulas(linhas[i] ?? '').map(c => semAcento(c));
  const col = (nome: RegExp): number => cab.findIndex(c => nome.test(c));
  const [cs, ca, cp, cr, ce] = [col(/^slug$/), col(/alias|apelido/), col(/^pasta$/), col(/^repo/), col(/linha|escopo|resumo/)];
  const saida: LinhaRegistro[] = [];
  for (const l of linhas.slice(i + 2)) {
    if (!l.trim().startsWith('|')) break;
    const c = celulas(l);
    const s = c[cs] ?? '', pasta = (c[cp] ?? '').replace(/\\/g, '/').replace(/\/$/, '');
    if (!idValido(s) || !pasta) continue;
    const repo = c[cr]?.trim(), escopo = c[ce]?.trim();
    saida.push({
      slug: s, pasta,
      apelidos: (c[ca] ?? '').split(';').map(a => a.trim()).filter(Boolean).map(a => cortar(a, 100)),
      ...(repo && repo !== '-' ? { repo } : {}),
      ...(escopo ? { escopo } : {})
    });
  }
  return saida;
}

// ---------- blocos de texto ----------

export interface Bloco { texto: string; lista: boolean; marca?: ' ' | 'x'; cru: boolean; paragrafo: number }
export interface Secao { nivel: number; titulo: string; tipo: TipoSecao; data?: string | undefined; blocos: Bloco[]; cru: string[] }
type TipoSecao = 'preambulo' | 'resumo' | 'situacao' | 'changelog' | 'decisoes' | 'aberto' | 'livre';

const ITEM = /^( {0,1})(?:[-*+]|\d+[.)])\s+(?:\[([ xX])\]\s+)?(.*)$/;

// Corta o corpo em seções por título e cada seção em blocos: um item de lista (com subitens e continuações) ou uma linha de prosa.
export function secoes(corpo: string): Secao[] {
  const saida: Secao[] = [{ nivel: 1, titulo: '', tipo: 'preambulo', blocos: [], cru: [] }];
  let atual = saida[0] as Secao, paragrafo = 0, cerca = false;
  for (const linha of corpo.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(linha)) cerca = !cerca;
    const h = !cerca && /^(#{1,6})[ \t]+(.+?)[ \t#]*$/.exec(linha);
    if (h) {
      const nivel = (h[1] ?? '#').length, titulo = (h[2] ?? '').trim();
      if (nivel === 1) continue;
      // Subtítulo sem tipo próprio herda o tipo e a data do título de cima.
      const pai = [...saida].reverse().find(s => s.nivel < nivel && s.tipo !== 'preambulo');
      let tipo = tipoDaSecao(titulo);
      const data = DATA.exec(titulo)?.[1] ?? (tipo === 'livre' ? pai?.data : undefined);
      if (tipo === 'livre' && pai && pai.tipo !== 'livre') tipo = pai.tipo;
      atual = { nivel, titulo, tipo, data, blocos: [], cru: [] };
      saida.push(atual);
      paragrafo++;
      continue;
    }
    atual.cru.push(linha);
    if (!linha.trim()) { paragrafo++; continue; }
    const ultimo = atual.blocos.at(-1);
    if (cerca || /^\s*(\||>|```|~~~|<)/.test(linha) || /^\s*([-*_])(\s*\1){2,}\s*$/.test(linha)) {
      atual.blocos.push({ texto: linha, lista: false, cru: true, paragrafo });
      continue;
    }
    const item = ITEM.exec(linha);
    if (item) {
      const marca = item[2] === undefined ? undefined : item[2] === ' ' ? ' ' : 'x';
      atual.blocos.push({ texto: (item[3] ?? '').trim(), lista: true, cru: false, paragrafo, ...(marca ? { marca } : {}) });
    } else if (ultimo?.lista && (/^\s+\S/.test(linha) || ultimo.paragrafo === paragrafo)) {
      // Subitem, continuação recuada ou continuação "preguiçosa" (linha logo abaixo, sem recuo): entra no item de cima.
      const t = linha.trim().replace(/^(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/, '');
      ultimo.texto += (/[.:;!?]\**$/.test(ultimo.texto) ? ' ' : '; ') + t;
    } else atual.blocos.push({ texto: linha.trim(), lista: false, cru: false, paragrafo });
  }
  return saida;
}

function tipoDaSecao(titulo: string): TipoSecao {
  const n = semAcento(titulo).replace(/[^a-z0-9 -]+/g, ' ').trim();
  if (/changelog|historico|registro de mudancas/.test(n)) return 'changelog';
  if (DATA.test(titulo)) return 'situacao';
  if (/^(resumo|proposito|projeto|visao geral|panorama)\b/.test(n)) return 'resumo';
  if (/pend|proxim|a fazer|metas?\b|em aberto|bloqueio|falta/.test(n)) return 'aberto';
  if (/decis|regras? permanentes/.test(n)) return 'decisoes';
  if (/atualiza|situacao|estado|status|andamento|validacao|riscos?\b/.test(n)) return 'situacao';
  return 'livre';
}

// Nomes do dono da base (dono.json), para o título "para o <nome>" valer como pendência; quem chama planejar() os define.
let nomesDono: string[] = [];
export const definirNomesDono = (nomes: string[]): void => { nomesDono = nomes.map(semAcento).filter(Boolean); };
const escapar = (t: string): string => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

type Tipo = AfirmacaoEntrada['tipo'];
// Tipo deduzido do texto de um item de situação: o prefixo é sinal forte, a palavra no meio é sinal médio.
export function inferirTipo(texto: string): { tipo: Tipo; confianca: 'alta' | 'media' } {
  const n = semAcento(texto).replace(/[*_`]/g, '').trim();
  const dono = ['dono', ...nomesDono].map(escapar).join('|');
  if (new RegExp(`^(proximos?( passos?)?|falta[m]?|pendentes?|pendencias?|em aberto|abertos?|a fazer|a confirmar|para mim|para (o|a) (${dono}))\\b`).test(n)) return { tipo: 'intencao', confianca: 'alta' };
  if (/^(decid\w*|decisao|decisoes|aprovad[oa]s?|aprovou|regra)\b/.test(n)) return { tipo: 'decisao', confianca: 'alta' };
  // "falta" só no começo de frase ou depois de ";" e ",": no meio ("falta de expertise") é substantivo.
  if (/(\bproximo passo|[;,] falta[m]? |\bpendente|\bem aberto|\ba confirmar|\bpor confirmar|\bprecisa (de )?(confirmar|decidir))/.test(n)) return { tipo: 'intencao', confianca: 'media' };
  if (/\b(decidi\w*|decisao|aprovou|aprovad[oa]|definiu|definid[oa] pel[oa])\b/.test(n)) return { tipo: 'decisao', confianca: 'media' };
  return { tipo: 'fato', confianca: 'media' };
}

const FRASE = /(?<=[.!?]\**)\s+(?=[A-ZÀ-Ý"“`(*])/u;
// Item misto ("fez X. Falta Y."): a frase do que falta vira intenção à parte, com o rótulo do item na frente.
export function dividir(texto: string): { texto: string; tipo: Tipo; confianca: 'alta' | 'media' }[] {
  const todo = inferirTipo(texto);
  const frases = texto.split(FRASE);
  if (todo.confianca === 'alta' || frases.length < 2) return [{ texto, ...todo }];
  const rotulo = /^\*\*([^*]{2,80}?)[.:]?\*\*/.exec(texto)?.[1] ?? /^([^:.]{2,40}):\s/.exec(texto)?.[1];
  const resto: string[] = [], abertas: string[] = [];
  frases.forEach((f, i) => (i > 0 && inferirTipo(f).tipo === 'intencao' ? abertas : resto).push(f));
  if (!abertas.length) return [{ texto, ...todo }];
  const r = resto.join(' ');
  return [{ texto: r, ...inferirTipo(r) }, ...abertas.map(f => ({ texto: rotulo ? rotulo + ': ' + f.replace(/^\*\*|\*\*$/g, '') : f, tipo: 'intencao' as const, confianca: 'media' as const }))];
}

const EXECUTADO = /\b(feito|feita|pront[oa]s?|concluid[oa]s?|entrou|entraram|no ar|commit|deploy|implementad[oa]s?|criad[oa]s?|publicad[oa]s?|mesclad[oa]s?|fechad[oa]s?|portad[oa]s?)\b/;

// Data do item: a do começo do texto, a do título, a primeira citada no texto ou a do arquivo; nunca depois do "atualizado".
function dataDo(texto: string, daSecao: string | undefined, padrao: string): { data: string; texto: string } {
  const ini = DATA_INICIO.exec(texto);
  const limpo = ini?.[1] && diaValido(ini[1]) ? texto.slice(ini[0].length).trim() : texto;
  const achada = [ini?.[1], daSecao, DATA.exec(limpo)?.[1]].find((d): d is string => !!d && diaValido(d));
  const data = achada && achada <= padrao ? achada : padrao;
  return { data, texto: limpo || texto };
}

// ---------- ESTADO-ATUAL.md ----------

export interface ContextoEstado {
  projeto: string; titulo: string; apelidos: string[]; escopo?: string | undefined;
  caminho: string; atualizadoPadrao: string; quemDisse: string;
}

export interface EstadoExtraido { estado: EstadoEntrada; avisos: string[]; cortados: number }

export function extrairEstado(md: string, ctx: ContextoEstado): EstadoExtraido {
  const { fm, corpo } = separar(md);
  const avisos: string[] = [];
  let cortados = 0;
  const atualizado = [campo(fm, 'atualizado'), campo(fm, 'data'), ctx.atualizadoPadrao].find((d): d is string => !!d && diaValido(d)) ?? ctx.atualizadoPadrao;
  const etapa = campo(fm, 'etapa');
  const lista = secoes(corpo);
  const agora: AfirmacaoEntrada[] = [], decisoes: AfirmacaoEntrada[] = [], emAberto: AfirmacaoEntrada[] = [];
  const vistos = new Set<string>();
  const resumo: string[] = [], livre: string[] = [];

  const afirmar = (texto0: string, tipo: Tipo, origem: 'lido' | 'inferido', confianca: 'alta' | 'media' | 'baixa' | undefined, sec: Secao, dataPai = sec.data, feito = false): void => {
    const { data, texto: t } = dataDo(texto0, dataPai, atualizado);
    if (!t.trim()) return;
    const texto = cortar(t, 2000);
    if (texto !== t) cortados++;
    const id = ctx.projeto + '/' + hash(texto);
    if (vistos.has(id)) return;
    vistos.add(id);
    const n = semAcento(texto);
    const firmeza = tipo === 'decisao' ? 'decidido' : feito || tipo === 'fato' && EXECUTADO.test(n) && !/\b(ainda sem|ainda nao|sem commit|nao foi)\b/.test(n) ? 'executado' : 'dito';
    const a: AfirmacaoEntrada = {
      id, tipo, texto, quemDisse: ctx.quemDisse, firmeza, origem, data, validaAte: null,
      fonte: { caminho: ctx.caminho },
      ...(origem === 'inferido' && confianca ? { confianca } : {})
    };
    (tipo === 'decisao' ? decisoes : tipo === 'intencao' ? emAberto : agora).push(a);
  };

  for (const sec of lista) {
    if (sec.tipo === 'livre' || sec.tipo === 'preambulo') {
      const texto = sec.cru.join('\n').trim();
      if (texto && !(sec.tipo === 'preambulo' && sec.blocos.every(b => b.cru))) livre.push((sec.titulo ? '## ' + sec.titulo + '\n\n' : '') + texto);
      continue;
    }
    if (sec.tipo === 'resumo') {
      const texto = sec.cru.join('\n').trim();
      if (texto) resumo.push(texto);
      continue;
    }
    // Uma linha que termina em ":" e diz o tipo ("Decisões já tomadas:") vale para a lista logo abaixo.
    let sub: TipoSecao | null = null;
    const cru: string[] = [];
    for (const b of sec.blocos) {
      if (b.cru) { cru.push(b.texto); continue; }
      if (!b.lista) {
        sub = null;
        if (b.texto.endsWith(':')) {
          const t = tipoDaSecao(b.texto);
          if (t === 'decisoes' || t === 'aberto') { sub = t; continue; }
        }
      }
      const tipoSec = b.lista && sub ? sub : sec.tipo;
      if (b.marca === ' ') afirmar(b.texto, 'intencao', 'lido', undefined, sec);
      else if (b.marca === 'x') afirmar(b.texto, 'fato', 'lido', undefined, sec, sec.data, true);
      else if (tipoSec === 'decisoes') afirmar(b.texto, 'decisao', 'lido', undefined, sec);
      else if (tipoSec === 'aberto') afirmar(b.texto, 'intencao', 'lido', undefined, sec);
      else {
        const { data, texto } = dataDo(b.texto, sec.data, atualizado);
        for (const p of dividir(texto)) afirmar(p.texto, p.tipo, 'inferido', p.confianca, sec, data);
      }
    }
    if (cru.length) livre.push('## ' + sec.titulo + '\n\n' + cru.join('\n'));
  }

  // Sem seção de resumo: o primeiro parágrafo da situação sem data, ou a linha do registro.
  if (!resumo.length) {
    const sit = lista.find(s => s.tipo === 'situacao' && !s.data && s.blocos.some(b => !b.lista && !b.cru));
    const p = sit?.blocos.find(b => !b.lista && !b.cru)?.paragrafo;
    const frases = sit?.blocos.filter(b => b.paragrafo === p && !b.lista && !b.cru).map(b => b.texto) ?? [];
    resumo.push(frases.length ? frases.join('\n') : ctx.escopo ?? ctx.titulo);
  }
  let r = resumo.join('\n\n');
  if (r.length > 4000) { avisos.push('resumo cortado em 4000 caracteres'); r = cortar(r, 4000); }
  let l = livre.join('\n\n');
  if (l.length > 20_000) { avisos.push('espaço livre cortado em 20 mil caracteres (' + l.length + ')'); l = cortar(l, 20_000); }
  if (cortados) avisos.push(cortados + ' afirmações cortadas em 2000 caracteres');

  return {
    estado: {
      versao: 1, projeto: ctx.projeto, titulo: cortar(ctx.titulo, 200), apelidos: ctx.apelidos, frentes: [],
      ...(etapa ? { etapa: cortar(etapa, 60) } : {}),
      atualizado, resumo: r, agora, decisoes, emAberto, ligadoA: [],
      indice: { notas: [], fontes: [], prs: [] }, livre: l
    },
    avisos, cortados
  };
}

// ---------- capturas.md ----------

export function extrairLinha(md: string, caminho: string, quemDisse: string): { passos: PassoLinha[]; semData: number } {
  const passos: PassoLinha[] = [];
  let semData = 0;
  for (const sec of secoes(separar(md).corpo)) {
    for (const b of sec.blocos) {
      if (b.cru) continue;
      const ini = DATA_INICIO.exec(b.texto);
      const data = ini?.[1] && diaValido(ini[1]) ? ini[1] : sec.data;
      const texto = ini?.[1] && diaValido(ini[1]) ? b.texto.slice(ini[0].length).trim() : b.texto;
      if (!data || !texto) { semData++; continue; }
      passos.push({ data, texto: cortar(texto, 4000), quemDisse, fonte: { caminho } });
    }
  }
  return { passos, semData };
}

// ---------- INDEX.md ----------

export interface LinkIndice { alvo: string; descricao?: string }

const LINK = /!?\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g;
const textoPlano = (t: string): string => t.replace(LINK, (_m, a: string) => a.split('/').at(-1) ?? a).replace(/[*_`]/g, '').replace(/\s+/g, ' ').trim();

export function linksDoIndice(md: string): LinkIndice[] {
  const saida: LinkIndice[] = [];
  for (const linha of separar(md).corpo.split(/\r?\n/)) {
    const links = [...linha.matchAll(LINK)];
    if (!links.length) continue;
    let descricao: string | undefined;
    if (linha.trim().startsWith('|')) {
      const celulas = linha.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/);
      const ultima = celulas.at(-1) ?? '';
      if (celulas.length > 1 && !ultima.includes('[[')) descricao = textoPlano(ultima);
    } else {
      const ultimo = links.at(-1);
      const depois = ultimo ? linha.slice((ultimo.index ?? 0) + ultimo[0].length) : '';
      descricao = textoPlano(depois.replace(/^[\s:;,\-\u2013\u2014]+/, ''));
    }
    for (const m of links) saida.push({ alvo: (m[1] ?? '').replace(/\\$/, '').trim(), ...(descricao && links.length === 1 ? { descricao } : {}) });
  }
  return saida;
}
