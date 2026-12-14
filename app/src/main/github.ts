// Leitura do GitHub, só leitura: PRs de um repositório, os arquivos delas com o patch e o estado dos checks.
// A rede fica aqui no principal (a interface tem CSP connect-src 'self'). Sem token os repositórios públicos funcionam.
// Nada neste arquivo escreve no GitHub: só GET.
import { z } from 'zod';
import { ChecksPr, InfoRepo, ListaPrs, NomeRepo, PrDetalhe, PrLinha, type ArquivoPr, type EstadoPr } from '@contrato/github';
import type { ResultadoGithub } from '@contrato/github';
import { f, localeMain, tm } from './i18n';

const API = 'https://api.github.com';
const TTL_MS = 5 * 60_000;
const TEMPO_MS = 15_000;
const PRS_NA_LISTA = 30;
// Cada PR da lista pede o detalhe (tamanho) e os checks: sem token, poucas, para não gastar as 60 consultas por hora.
const ENRIQUECER_SEM_TOKEN = 6, ENRIQUECER_COM_TOKEN = 12;
const PAGINAS_DE_ARQUIVOS = 3, ARQUIVOS_MAX = 200;
const LINHAS_POR_ARQUIVO = 400, LINHAS_NO_TOTAL = 4000, LINHA_MAX = 2000;

export class ErroGithub extends Error {}

const Usuario = z.object({ login: z.string() }).nullable().optional();
const PrBruta = z.object({
  number: z.number().int().positive(),
  title: z.string(),
  state: z.string(),
  draft: z.boolean().optional(),
  body: z.string().nullable().optional(),
  created_at: z.string(),
  closed_at: z.string().nullable().optional(),
  merged_at: z.string().nullable().optional(),
  updated_at: z.string().optional(),
  user: Usuario,
  head: z.object({ ref: z.string(), sha: z.string() }),
  base: z.object({ ref: z.string() }),
  additions: z.number().int().optional(),
  deletions: z.number().int().optional(),
  changed_files: z.number().int().optional()
});
type PrBruta = z.infer<typeof PrBruta>;
const ArquivoBruto = z.object({ filename: z.string(), status: z.string(), additions: z.number().int(), deletions: z.number().int(), patch: z.string().optional() });
const ChecksBrutos = z.object({ check_runs: z.array(z.object({ status: z.string(), conclusion: z.string().nullable().optional() })) });
const RepoBruto = z.object({ full_name: z.string(), default_branch: z.string(), private: z.boolean() });

const dataIso = (s: string | null | undefined, reserva: string): string => {
  const t = s ? new Date(s) : null;
  return t && !Number.isNaN(t.getTime()) ? t.toISOString() : reserva;
};

// Uma PR do GitHub no nosso esquema. Tamanho e checks ficam nulos: a lista do GitHub não os traz.
export function lerPr(bruta: unknown): PrLinha {
  const p = PrBruta.parse(bruta);
  const estado: EstadoPr = p.state === 'open' ? 'aberta' : p.merged_at ? 'entrou' : 'fechada';
  const quando = estado === 'aberta' ? p.created_at : estado === 'entrou' ? p.merged_at : (p.closed_at ?? p.updated_at ?? p.created_at);
  const tem = p.additions !== undefined && p.deletions !== undefined;
  return PrLinha.parse({
    numero: p.number, titulo: p.title, estado, rascunho: p.draft === true,
    quando: dataIso(quando, new Date(0).toISOString()),
    autor: p.user?.login ?? 'ghost', ramo: p.head.ref, ramoBase: p.base.ref,
    mais: tem ? p.additions : null, menos: tem ? p.deletions : null, arquivos: p.changed_files ?? null, checks: null
  });
}

// Falhou vence rodando, que vence passaram; sem nenhum check, nulo.
export function estadoChecks(bruto: unknown): ChecksPr | null {
  const rs = ChecksBrutos.parse(bruto).check_runs;
  if (!rs.length) return null;
  const ruim = new Set(['failure', 'timed_out', 'cancelled', 'action_required', 'startup_failure', 'stale']);
  if (rs.some(r => r.status === 'completed' && ruim.has(r.conclusion ?? ''))) return 'falharam';
  if (rs.some(r => r.status !== 'completed')) return 'rodando';
  return 'passaram';
}

// Os arquivos da PR com o patch cortado nos limites do Bedrock: um patch grande demais vira nulo ("Ver no GitHub").
export function lerArquivos(brutos: unknown[]): { arquivos: ArquivoPr[]; cortada: boolean } {
  let total = 0;
  const arquivos = brutos.slice(0, ARQUIVOS_MAX).map((b): ArquivoPr => {
    const f = ArquivoBruto.parse(b);
    let patch: string | null = null;
    if (f.patch !== undefined) {
      const ls = f.patch.split('\n');
      if (ls.length <= LINHAS_POR_ARQUIVO && total + ls.length <= LINHAS_NO_TOTAL) {
        patch = ls.map(l => l.length > LINHA_MAX ? l.slice(0, LINHA_MAX) + '…' : l).join('\n');
        total += ls.length;
      }
    }
    return { nome: f.filename, status: f.status, mais: f.additions, menos: f.deletions, patch };
  });
  return { arquivos, cortada: brutos.length > arquivos.length };
}

// "Closes #22", "fixes #3": a issue que a PR fecha quando entra.
export function issueDaPr(corpo: string): number | null {
  const m = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s*:?\s+#(\d+)/i.exec(corpo);
  return m?.[1] ? Number(m[1]) : null;
}

export interface Dependencias {
  token: () => string | null;
  fetch?: typeof fetch;
  agora?: () => number;
}

export function criarGithub(dep: Dependencias) {
  // Lido a cada chamada, para os testes trocarem o fetch global.
  const buscar: typeof fetch = (...a) => (dep.fetch ?? fetch)(...a);
  const agora = dep.agora ?? Date.now;
  const cache = new Map<string, { t: number; v: Promise<unknown> }>();

  const hora = (epoch: string | null): string => {
    const n = Number(epoch);
    return n ? new Date(n * 1000).toLocaleTimeString(localeMain(), { hour: '2-digit', minute: '2-digit' }) : tm().github.daquiAPouco;
  };

  async function ler(caminho: string, token: string | null): Promise<unknown> {
    let r: Response;
    try {
      r = await buscar(API + caminho, {
        method: 'GET',
        // O token só vai a api.github.com: um redirecionamento (para qualquer lugar) é recusado, nunca seguido.
        redirect: 'error',
        headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'Bedrock', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
        signal: AbortSignal.timeout(TEMPO_MS)
      });
    } catch {
      throw new ErroGithub(tm().github.semRede);
    }
    if (r.ok) return r.json();
    const sem = r.headers.get('x-ratelimit-remaining') === '0';
    if (r.status === 429 || (r.status === 403 && sem)) {
      throw new ErroGithub(f(token ? tm().github.limiteComToken : tm().github.limiteSemToken, { hora: hora(r.headers.get('x-ratelimit-reset')) }));
    }
    if (r.status === 401) throw new ErroGithub(tm().github.tokenRecusado);
    if (r.status === 404) throw new ErroGithub(token ? tm().github.naoAcheiComToken : tm().github.naoAcheiSemToken);
    if (r.status === 403) throw new ErroGithub(tm().github.negado);
    throw new ErroGithub(f(tm().github.erroHttp, { status: r.status }));
  }

  // Respostas ficam na memória por alguns minutos; uma consulta igual em andamento é a mesma promessa.
  function pegar(caminho: string): Promise<unknown> {
    const token = dep.token();
    const chave = (token ? 't' : 'p') + caminho;
    const c = cache.get(chave);
    if (c && agora() - c.t < TTL_MS) return c.v;
    const v = ler(caminho, token);
    cache.set(chave, { t: agora(), v });
    v.catch(() => { if (cache.get(chave)?.v === v) cache.delete(chave); });
    return v;
  }

  const rota = (repo: string): string => {
    NomeRepo.parse(repo);
    return '/repos/' + repo;
  };

  async function repo(nome: string): Promise<InfoRepo> {
    const r = RepoBruto.parse(await pegar(rota(nome)));
    return InfoRepo.parse({ nome: r.full_name, ramo: r.default_branch, privado: r.private });
  }

  const SHA = /^[0-9a-f]{40}$/;
  async function checksDe(nome: string, sha: string): Promise<ChecksPr | null> {
    if (!SHA.test(sha)) return null;
    try { return estadoChecks(await pegar(`${rota(nome)}/commits/${sha}/check-runs?per_page=100`)); } catch { return null; }
  }

  // A PR com tamanho e (se pedido) checks: o que o cartão e a lista mostram.
  async function detalhe(nome: string, numero: number, comChecks: boolean): Promise<{ bruta: PrBruta; linha: PrLinha }> {
    const bruta = PrBruta.parse(await pegar(`${rota(nome)}/pulls/${z.number().int().positive().parse(numero)}`));
    const linha = lerPr(bruta);
    return { bruta, linha: { ...linha, checks: comChecks ? await checksDe(nome, bruta.head.sha) : null } };
  }

  async function prs(nome: string): Promise<ListaPrs> {
    const info = await repo(nome);
    const lista = z.array(z.unknown()).parse(await pegar(`${rota(nome)}/pulls?state=all&sort=updated&direction=desc&per_page=${PRS_NA_LISTA}`));
    // Em andamento, entrou, fechada, do número maior ao menor: a ordem da tela, para as primeiras linhas serem as completas.
    const ordem: Record<EstadoPr, number> = { aberta: 0, entrou: 1, fechada: 2 };
    const linhas = lista.map(lerPr).sort((a, b) => ordem[a.estado] - ordem[b.estado] || b.numero - a.numero);
    const n = dep.token() ? ENRIQUECER_COM_TOKEN : ENRIQUECER_SEM_TOKEN;
    await Promise.all(linhas.slice(0, n).map(async (p, i) => {
      // Se o limite do GitHub chegar no meio, a linha fica sem tamanho em vez de falhar a lista inteira.
      try { linhas[i] = (await detalhe(nome, p.numero, !!dep.token() || p.estado === 'aberta')).linha; } catch { /* fica sem tamanho */ }
    }));
    return ListaPrs.parse({ repo: info.nome, ramo: info.ramo, privado: info.privado, lidoEm: new Date(agora()).toISOString(), prs: linhas });
  }

  async function prLinha(nome: string, numero: number): Promise<PrLinha> {
    return (await detalhe(nome, numero, true)).linha;
  }

  async function pr(nome: string, numero: number): Promise<PrDetalhe> {
    const { bruta, linha } = await detalhe(nome, numero, true);
    const info = await repo(nome);
    const brutos: unknown[] = [];
    for (let pagina = 1; pagina <= PAGINAS_DE_ARQUIVOS && brutos.length < ARQUIVOS_MAX; pagina++) {
      const p = z.array(z.unknown()).parse(await pegar(`${rota(nome)}/pulls/${numero}/files?per_page=100&page=${pagina}`));
      brutos.push(...p);
      if (p.length < 100) break;
    }
    const { arquivos, cortada } = lerArquivos(brutos);
    const corpo = (bruta.body ?? '').slice(0, 20_000);
    return PrDetalhe.parse({ ...linha, ramoPadrao: info.ramo, corpo, issue: issueDaPr(corpo), arquivosLidos: arquivos, cortada: cortada || (bruta.changed_files ?? 0) > arquivos.length });
  }

  // Os repositórios do usuário (públicos e privados, até 300), para o menu de ligar. Sem token não há "seus repositórios".
  async function repos(): Promise<string[]> {
    if (!dep.token()) return [];
    const todos: string[] = [];
    const vistos = new Set<string>();
    for (let pagina = 1; pagina <= 3; pagina++) {
      const l = z.array(RepoBruto).parse(
        await pegar(`/user/repos?visibility=all&affiliation=owner,collaborator,organization_member&sort=pushed&per_page=100&page=${pagina}`)
      );
      for (const r of l) {
        if (!vistos.has(r.full_name) && NomeRepo.safeParse(r.full_name).success) {
          vistos.add(r.full_name);
          todos.push(r.full_name);
        }
      }
      if (l.length < 100) break;
    }
    return todos;
  }

  // Confere um token (o digitado ou o guardado) e diz de quem ele é e se enxerga repositórios privados. Nunca passa pelo cache.
  async function testar(token: string | null): Promise<ResultadoGithub> {
    const t = token ?? dep.token();
    if (!t) return { ok: false, mensagem: tm().github.semTokenParaTestar, login: null };
    try {
      const u = z.object({ login: z.string() }).parse(await ler('/user', t));
      let detalhe = '';
      try {
        const bruto = await ler('/user/repos?visibility=all&affiliation=owner,collaborator,organization_member&per_page=100&page=1', t);
        if (Array.isArray(bruto)) {
          const rs = z.array(RepoBruto).parse(bruto);
          const priv = rs.filter(r => r.private).length;
          const pub = rs.length - priv;
          if (priv > 0) detalhe = f(tm().github.privados, { priv, pub });
          else if (pub > 0) detalhe = f(tm().github.soPublicos, { pub });
        }
      } catch { /* mantém a confirmação básica do login */ }
      return { ok: true, mensagem: f(tm().github.conectado, { login: u.login, detalhe }), login: u.login };
    } catch (e) {
      return { ok: false, mensagem: e instanceof Error ? e.message : String(e), login: null };
    }
  }

  return { repo, prs, pr, prLinha, repos, testar, limpar: () => cache.clear() };
}

export type Github = ReturnType<typeof criarGithub>;
