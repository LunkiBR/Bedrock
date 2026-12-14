// O que cruza o IPC sobre o GitHub. O Bedrock só lê: PRs, os arquivos delas com o patch e o estado dos checks.
import { z } from 'zod';

// "dono/nome", como no GitHub. Validado com rigor antes de virar parte de uma URL.
const PARTE = /^[A-Za-z0-9_.-]{1,100}$/;
export const NomeRepo = z.string().max(201).refine(s => {
  const p = s.split('/');
  return p.length === 2 && p.every(x => PARTE.test(x) && x !== '.' && x !== '..');
}, 'Use o formato dono/nome, por exemplo facebook/react');
export type NomeRepo = z.infer<typeof NomeRepo>;

export const EstadoPr = z.enum(['aberta', 'entrou', 'fechada']);
export type EstadoPr = z.infer<typeof EstadoPr>;
export const ChecksPr = z.enum(['passaram', 'rodando', 'falharam']);
export type ChecksPr = z.infer<typeof ChecksPr>;

const Data = z.iso.datetime();

// Uma PR como aparece em lista, chip e cartão. Tamanho e checks vêm nulos quando ainda não foram lidos.
export const PrLinha = z.object({
  numero: z.number().int().positive(),
  titulo: z.string().max(500),
  estado: EstadoPr,
  rascunho: z.boolean(),
  // Quando abriu (aberta), entrou (entrou) ou fechou (fechada).
  quando: Data,
  autor: z.string().max(100),
  ramo: z.string().max(250),
  ramoBase: z.string().max(250),
  mais: z.number().int().nonnegative().nullable(),
  menos: z.number().int().nonnegative().nullable(),
  arquivos: z.number().int().nonnegative().nullable(),
  checks: ChecksPr.nullable()
});
export type PrLinha = z.infer<typeof PrLinha>;

export const ListaPrs = z.object({
  repo: NomeRepo,
  ramo: z.string().max(250),
  privado: z.boolean(),
  lidoEm: Data,
  prs: z.array(PrLinha).max(100)
});
export type ListaPrs = z.infer<typeof ListaPrs>;

export const ArquivoPr = z.object({
  nome: z.string().max(1000),
  status: z.string().max(40),
  mais: z.number().int().nonnegative(),
  menos: z.number().int().nonnegative(),
  // Nulo: binário, grande demais para o GitHub ou cortado pelo limite do Bedrock.
  patch: z.string().max(200_000).nullable()
});
export type ArquivoPr = z.infer<typeof ArquivoPr>;

export const PrDetalhe = PrLinha.extend({
  // O ramo principal do repositório (a PR pode apontar para outro ramo).
  ramoPadrao: z.string().max(250),
  corpo: z.string().max(20_000),
  issue: z.number().int().positive().nullable(),
  arquivosLidos: z.array(ArquivoPr).max(300),
  // Há mais arquivos na PR do que os lidos.
  cortada: z.boolean()
});
export type PrDetalhe = z.infer<typeof PrDetalhe>;

export const InfoRepo = z.object({ nome: NomeRepo, ramo: z.string().max(250), privado: z.boolean() });
export type InfoRepo = z.infer<typeof InfoRepo>;

export const EstadoGithub = z.object({ conectado: z.boolean() });
export type EstadoGithub = z.infer<typeof EstadoGithub>;

export const ResultadoGithub = z.object({ ok: z.boolean(), mensagem: z.string().max(400), login: z.string().max(100).nullable() });
export type ResultadoGithub = z.infer<typeof ResultadoGithub>;

// O token que o usuário digita: só caracteres de token, nunca volta para a interface.
export const TokenGithub = z.string().trim().min(10).max(300).regex(/^[A-Za-z0-9_-]+$/, 'O token tem só letras, números, _ e -');

export const PR_RE = /https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)/;
export const urlPr = (repo: string, n: number): string => `https://github.com/${repo}/pull/${n}`;
export const urlRepo = (repo: string): string => `https://github.com/${repo}`;

export type LinhaDiff =
  | { t: 'trecho'; n: number; ctx: string }
  | { t: 'mais' | 'menos' | 'igual'; a: number | null; b: number | null; texto: string };

// Lê o patch unificado de um arquivo: cada "@@ -a,b +c,d @@ contexto" abre um trecho e reinicia as duas contagens.
export function lerPatch(patch: string): LinhaDiff[] {
  const saida: LinhaDiff[] = [];
  const linhas = patch.split('\n');
  if (linhas[linhas.length - 1] === '') linhas.pop();
  let o = 0, n = 0;
  for (const l of linhas) {
    const m = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@ ?(.*)/.exec(l);
    if (m) { o = Number(m[1]); n = Number(m[2]); saida.push({ t: 'trecho', n, ctx: m[3] ?? '' }); continue; }
    // "\ No newline at end of file" não é linha do arquivo.
    if (l.startsWith('\\')) continue;
    const s = l[0], texto = l.slice(1);
    if (s === '+') saida.push({ t: 'mais', a: null, b: n++, texto });
    else if (s === '-') saida.push({ t: 'menos', a: o++, b: null, texto });
    else saida.push({ t: 'igual', a: o++, b: n++, texto });
  }
  return saida;
}

// Quantas linhas mudadas o patch mostra (para dizer quantas ficaram de fora).
export const mudadasEm = (ls: LinhaDiff[]): number => ls.filter(l => l.t === 'mais' || l.t === 'menos').length;

// Cinco quadradinhos, como no GitHub: a proporção do que entrou e saiu.
export function quadradinhos(m: number, n: number): { v: number; r: number } {
  const t = m + n;
  if (!t) return { v: 0, r: 0 };
  const v = Math.max(m ? 1 : 0, Math.round(5 * m / t));
  const r = Math.min(5 - v, Math.max(n ? 1 : 0, Math.round(5 * n / t)));
  return { v, r };
}

// O resumo da PR: o primeiro parágrafo da descrição, em texto puro. Tira comentários e tags HTML (modelos de PR
// vêm cheios deles), os títulos e os blocos de código; nada é inventado, se não sobra texto o resultado é vazio.
export function primeiroParagrafo(corpo: string, max = 600): string {
  const limpo = corpo.replace(/\r/g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, '');
  for (const bloco of limpo.split(/\n\s*\n/)) {
    const t = bloco.trim();
    if (!t || t.startsWith('```') || /^[-*_]{3,}$/.test(t)) continue;
    const texto = t.split('\n').filter(l => !/^\s*#{1,6}\s/.test(l)).join('\n').trim();
    if (texto) return texto.length > max ? texto.slice(0, max).trimEnd() + '…' : texto;
  }
  return '';
}
