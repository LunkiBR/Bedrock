// O que o agente grava pelo MCP (.bedrock/atividade.jsonl, uma linha por escrita) virando histórico, aviso e a faixa "Desde ontem".
import { readFile } from 'node:fs/promises';
import type { Base } from '@contrato/base';
import { LinhaAtividade, Quem, type Evento, type NovaNotificacao } from '@contrato/registro';
import { f, plural, tm } from './i18n';
import { en } from './i18n/en';
import { pt } from './i18n/pt';

// O rótulo do que mudou na pasta sem linha do agente (Explorador, Obsidian, outro programa). Linhas antigas sem `quem` usam só ele.
export const rotuloPasta = (): string => tm().atividade.pasta;
// O rótulo já gravado no histórico vale em qualquer idioma: o de quando foi escrito.
const ehRotuloPasta = (r: unknown): boolean => r === pt.atividade.pasta || r === en.atividade.pasta;

type Objeto = Record<string, unknown>;
const ehObjeto = (x: unknown): x is Objeto => typeof x === 'object' && x !== null && !Array.isArray(x);

// As linhas que casam com o contrato; uma linha quebrada ou de outro formato fica de fora.
export function linhasDe(lista: unknown[]): LinhaAtividade[] {
  return lista.flatMap(x => { const p = LinhaAtividade.safeParse(x); return p.success ? [p.data] : []; });
}

export function lerLinhas(texto: string): LinhaAtividade[] {
  return linhasDe(texto.split('\n').flatMap(l => { try { return l.trim() ? [JSON.parse(l) as unknown] : []; } catch { return []; } }));
}

const salvou = (l: LinhaAtividade): string | undefined => {
  if (l.ferramenta !== 'anotar') return undefined;
  const t = tm().atividade;
  return ({ decisao: t.decisao, fato: t.fato, em_aberto: t.pendencia } as Record<string, string>)[l.tipo];
};

// Quem gravou, pelo nome que a pessoa deu ao acesso na nuvem ("Claude do celular"). Aqui no computador vem o nome técnico
// do programa (claude-code), que não diz nada: vale "O agente". De mais de um, também.
function quemGravou(ls: LinhaAtividade[]): string {
  const nomes = new Set(ls.map(l => (l.origem && !/^[a-z0-9_.-]+$/.test(l.origem) ? l.origem : null))), [n] = nomes;
  return nomes.size === 1 && n ? n : tm().atividade.oAgente;
}

// Uma escrita do agente em palavras, para o histórico da entidade.
export function rotuloDoAgente(l: LinhaAtividade): string {
  const o = salvou(l);
  return o ? f(tm().atividade.agenteSalvou, { quem: quemGravou([l]), o, resumo: l.resumo }) : f(tm().atividade.agente, { quem: quemGravou([l]), resumo: l.resumo });
}

export const rotuloDasLinhas = (ls: LinhaAtividade[]): string =>
  ls.length === 1 && ls[0] ? rotuloDoAgente(ls[0]) : plural(ls.length, tm().atividade.agenteFez, { quem: quemGravou(ls) });

// O aviso da barra: abre a primeira entidade que ainda existe.
export function avisoDoAgente(ls: LinhaAtividade[], b: Base): NovaNotificacao {
  const alvo = ls.map(l => l.entidade).find((id): id is string => !!id && !!b.entidades[id]);
  const entidade = alvo ? { entidade: alvo } : {};
  const [l] = ls;
  if (ls.length !== 1 || !l) {
    const resto = ls.length - 3;
    return { tipo: 'agente', titulo: plural(ls.length, tm().atividade.agenteFez, { quem: quemGravou(ls) }), detalhe: ls.slice(0, 3).map(x => x.resumo).join(' · ') + (resto > 0 ? f(tm().atividade.eMais, { n: resto }) : ''), ...entidade };
  }
  const t = tm().atividade;
  const onde = l.titulo ?? (alvo ? b.entidades[alvo]?.titulo : undefined);
  const o = salvou(l), quem = quemGravou(ls);
  return {
    tipo: 'agente',
    titulo: o ? f(onde ? t.agenteSalvouEm : t.agenteSalvouSo, { quem, o, onde: onde ?? '' }) : f(t.agenteAtualizou, { quem, onde: onde ?? t.oBedrock }),
    detalhe: l.resumo + (l.substituiu ? f(t.substituiu, { texto: l.substituiu }) : ''),
    ...entidade
  };
}

// O que uma linha do histórico fez com uma entidade, em uma linha para a faixa; null quando é só barulho (filhos, datas).
function mudancaDe(antes: unknown, depois: Objeto): { tipo: string; resumo: string } | null {
  const titulo = String(depois.titulo), nota = depois.tipo === 'nota', a = tm().atividade;
  const nomeTipo = ({ frente: a.frente, subfrente: a.subfrente, projeto: a.projeto, pessoa: a.pessoa } as Record<string, string>)[String(depois.tipo)] ?? a.entidade;
  if (!ehObjeto(antes)) return nota ? { tipo: 'nota', resumo: f(a.notaNova, { titulo }) } : { tipo: 'estrutura', resumo: f(a.criou, { o: nomeTipo, titulo }) };
  if (antes.conteudo !== depois.conteudo) return { tipo: 'nota', resumo: f(a.notaEditada, { titulo }) };
  if (antes.titulo !== depois.titulo) return { tipo: 'estrutura', resumo: f(a.renomeou, { titulo }) };
  return null;
}

// As mudanças desde `desde` (ms), lidas do historico.jsonl: as do agente vêm das linhas de atividade guardadas com a leitura;
// as suas e as da pasta, do antes e depois. A mesma mudança repetida (salvar a nota de novo) conta uma vez, a mais nova.
// Uma entidade apagada fica de fora: não tem mais onde aparecer.
export function eventosDe(texto: string, desde: number): Evento[] {
  const eventos = new Map<string, Evento>();
  const por = (e: Evento): void => { eventos.delete(e.entidade + '\n' + e.resumo); eventos.set(e.entidade + '\n' + e.resumo, e); };
  for (const linha of texto.split('\n')) {
    if (!linha.trim()) continue;
    let r: unknown;
    try { r = JSON.parse(linha); } catch { continue; }
    if (!ehObjeto(r) || typeof r.quando !== 'string' || !(Date.parse(r.quando) >= desde)) continue;
    if (Array.isArray(r.atividade)) {
      for (const l of linhasDe(r.atividade)) {
        if (!l.entidade || !(Date.parse(l.quando) >= desde)) continue;
        por({ entidade: l.entidade, quando: new Date(l.quando).toISOString(), quem: 'agente', tipo: l.tipo, resumo: l.resumo, ...(l.substituiu ? { substituiu: l.substituiu } : {}) });
      }
      continue;
    }
    // Uma fonte lida ou tirada não muda a entidade.
    if (typeof r.entidade === 'string' || !ehObjeto(r.depois)) continue;
    const quem = Quem.safeParse(r.quem).data ?? (ehRotuloPasta(r.rotulo) ? 'pasta' : 'voce');
    const antes = ehObjeto(r.antes) ? r.antes : {};
    for (const [id, depois] of Object.entries(r.depois)) {
      if (!ehObjeto(depois) || typeof depois.titulo !== 'string') continue;
      const m = mudancaDe(antes[id], depois);
      if (m) por({ entidade: id, quando: new Date(r.quando).toISOString(), quem, ...m });
    }
  }
  return [...eventos.values()];
}

// shortcut: lê o histórico inteiro a cada pedido; quando ele passar de alguns MB, ler de trás para frente até ontem.
export async function desdeOntem(historico: string, agora = new Date()): Promise<Evento[]> {
  const d = new Date(agora);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - 1);
  try { return eventosDe(await readFile(historico, 'utf8'), d.getTime()); } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw e;
  }
}
