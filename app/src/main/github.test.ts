import { describe, expect, it } from 'vitest';
import { ArquivoPr, NomeRepo, PrLinha, lerPatch, mudadasEm, primeiroParagrafo, quadradinhos } from '@contrato/github';
import { criarGithub, estadoChecks, issueDaPr, lerArquivos, lerPr } from './github';

const base = {
  number: 25, title: 'Trilha com lugares ao lado', state: 'open', draft: false, body: 'Corpo', created_at: '2026-12-04T10:00:00Z',
  closed_at: null, merged_at: null, user: { login: 'LunkiBR' }, head: { ref: 'trilha-irmaos', sha: 'a'.repeat(40) }, base: { ref: 'main' }
};

describe('NomeRepo', () => {
  it('aceita dono/nome e recusa o resto antes de virar URL', () => {
    expect(NomeRepo.safeParse('facebook/react').success).toBe(true);
    expect(NomeRepo.safeParse('LunkiBR/bedrock.js').success).toBe(true);
    for (const ruim of ['react', 'a/b/c', '../x', 'a/..', 'a/b?x=1', 'a/b#1', 'a b/c', '/x', 'x/', 'a/b%2f']) expect(NomeRepo.safeParse(ruim).success, ruim).toBe(false);
  });
});

describe('lerPr', () => {
  it('lê uma PR aberta da lista, sem tamanho', () => {
    const p = lerPr(base);
    expect(PrLinha.safeParse(p).success).toBe(true);
    expect(p).toMatchObject({ numero: 25, estado: 'aberta', autor: 'LunkiBR', ramo: 'trilha-irmaos', ramoBase: 'main', mais: null, menos: null, arquivos: null, checks: null, quando: '2026-12-04T10:00:00.000Z' });
  });
  it('separa entrou de fechada sem entrar pelo merged_at', () => {
    expect(lerPr({ ...base, state: 'closed', merged_at: '2026-12-05T08:00:00Z', closed_at: '2026-12-05T08:00:00Z' })).toMatchObject({ estado: 'entrou', quando: '2026-12-05T08:00:00.000Z' });
    expect(lerPr({ ...base, state: 'closed', closed_at: '2026-12-06T08:00:00Z' })).toMatchObject({ estado: 'fechada', quando: '2026-12-06T08:00:00.000Z' });
  });
  it('lê o tamanho do detalhe e aceita usuário apagado', () => {
    expect(lerPr({ ...base, user: null, additions: 12, deletions: 3, changed_files: 2 })).toMatchObject({ autor: 'ghost', mais: 12, menos: 3, arquivos: 2 });
  });
  it('recusa o que não é uma PR', () => {
    expect(() => lerPr({ number: 1 })).toThrow();
  });
});

describe('estadoChecks', () => {
  it('falhou vence rodando, que vence passaram; sem checks, nulo', () => {
    expect(estadoChecks({ check_runs: [] })).toBeNull();
    expect(estadoChecks({ check_runs: [{ status: 'completed', conclusion: 'success' }, { status: 'completed', conclusion: 'skipped' }] })).toBe('passaram');
    expect(estadoChecks({ check_runs: [{ status: 'completed', conclusion: 'success' }, { status: 'in_progress', conclusion: null }] })).toBe('rodando');
    expect(estadoChecks({ check_runs: [{ status: 'in_progress' }, { status: 'completed', conclusion: 'failure' }] })).toBe('falharam');
  });
});

describe('lerArquivos', () => {
  const arq = (filename: string, patch?: string) => ({ filename, status: 'modified', additions: 2, deletions: 1, ...(patch === undefined ? {} : { patch }) });
  it('lê os arquivos e deixa o patch nulo quando o GitHub não o manda', () => {
    const { arquivos, cortada } = lerArquivos([arq('a.ts', '@@ -1 +1 @@\n-x\n+y'), arq('b.png')]);
    expect(arquivos.every(a => ArquivoPr.safeParse(a).success)).toBe(true);
    expect(arquivos[0]).toMatchObject({ nome: 'a.ts', mais: 2, menos: 1, patch: '@@ -1 +1 @@\n-x\n+y' });
    expect(arquivos[1]?.patch).toBeNull();
    expect(cortada).toBe(false);
  });
  it('corta o patch grande demais e o total', () => {
    const grande = '@@ -1,500 +1,500 @@\n' + Array.from({ length: 500 }, () => '+x').join('\n');
    expect(lerArquivos([arq('g.ts', grande)]).arquivos[0]?.patch).toBeNull();
    const medio = '@@ -1,390 +1,390 @@\n' + Array.from({ length: 390 }, () => '+x').join('\n');
    const todos = lerArquivos(Array.from({ length: 12 }, (_, i) => arq(`m${i}.ts`, medio))).arquivos;
    expect(todos.filter(a => a.patch !== null)).toHaveLength(10);
  });
  it('avisa quando a PR tem arquivos demais', () => {
    expect(lerArquivos(Array.from({ length: 205 }, (_, i) => arq(`f${i}`))).cortada).toBe(true);
  });
});

describe('lerPatch', () => {
  const patch = '@@ -12,6 +12,8 @@ export function lerPrs(repo) {\n   const a = 1;\n-  const b = 2;\n+  const b = 3;\n+  const c = 4;\n   return a;\n\\ No newline at end of file\n@@ -40,3 +42,3 @@\n x\n-y\n+z\n';
  it('numera as duas versões e reinicia a cada trecho', () => {
    const ls = lerPatch(patch);
    expect(ls[0]).toEqual({ t: 'trecho', n: 12, ctx: 'export function lerPrs(repo) {' });
    expect(ls.slice(1, 6)).toEqual([
      { t: 'igual', a: 12, b: 12, texto: '  const a = 1;' },
      { t: 'menos', a: 13, b: null, texto: '  const b = 2;' },
      { t: 'mais', a: null, b: 13, texto: '  const b = 3;' },
      { t: 'mais', a: null, b: 14, texto: '  const c = 4;' },
      { t: 'igual', a: 14, b: 15, texto: '  return a;' }
    ]);
    expect(ls[6]).toEqual({ t: 'trecho', n: 42, ctx: '' });
    expect(ls[8]).toEqual({ t: 'menos', a: 41, b: null, texto: 'y' });
    expect(ls).toHaveLength(10);
    expect(mudadasEm(ls)).toBe(5);
  });
  it('arquivo novo: trecho em 1 e linha em branco de contexto', () => {
    const ls = lerPatch('@@ -0,0 +1,2 @@\n+a\n+\n');
    expect(ls).toEqual([{ t: 'trecho', n: 1, ctx: '' }, { t: 'mais', a: null, b: 1, texto: 'a' }, { t: 'mais', a: null, b: 2, texto: '' }]);
    expect(lerPatch(' \n')[0]).toEqual({ t: 'igual', a: 0, b: 0, texto: '' });
  });
});

describe('quadradinhos', () => {
  it('cinco quadrados pela proporção, com pelo menos um para cada lado que mudou', () => {
    expect(quadradinhos(0, 0)).toEqual({ v: 0, r: 0 });
    expect(quadradinhos(48, 19)).toEqual({ v: 4, r: 1 });
    expect(quadradinhos(100, 1)).toEqual({ v: 5, r: 0 });
    expect(quadradinhos(36, 0)).toEqual({ v: 5, r: 0 });
  });
});

describe('primeiroParagrafo', () => {
  it('pega o primeiro parágrafo de texto, sem comentários, tags nem títulos', () => {
    expect(primeiroParagrafo('<!-- modelo -->\n## Resumo\n\nLiga o projeto ao GitHub.\nSó leitura.\n\nOutro parágrafo.')).toBe('Liga o projeto ao GitHub.\nSó leitura.');
    expect(primeiroParagrafo('<img src=x>\n\n```\ncodigo\n```\n\nTexto')).toBe('Texto');
  });
  it('vazio quando não há texto, e corta o muito longo', () => {
    expect(primeiroParagrafo('')).toBe('');
    expect(primeiroParagrafo('<!-- só isso -->\n\n## Título')).toBe('');
    expect(primeiroParagrafo('a'.repeat(700))).toHaveLength(601);
  });
});

describe('issueDaPr', () => {
  it('acha a issue que a PR fecha', () => {
    expect(issueDaPr('Resolve o problema.\n\nCloses #22')).toBe(22);
    expect(issueDaPr('fixes: #7')).toBe(7);
    expect(issueDaPr('veja #5')).toBeNull();
  });
});

describe('criarGithub (sem rede)', () => {
  const resposta = (corpo: unknown, init: ResponseInit = {}): Response => new Response(JSON.stringify(corpo), { status: 200, headers: { 'content-type': 'application/json' }, ...init });

  it('lista as PRs, completa o tamanho e guarda em cache', async () => {
    const chamadas: string[] = [];
    const f = (async (url: string) => {
      chamadas.push(url);
      if (url.endsWith('/repos/o/r')) return resposta({ full_name: 'o/r', default_branch: 'main', private: false });
      if (url.includes('/pulls?')) return resposta([base]);
      if (url.includes('/pulls/25')) return resposta({ ...base, additions: 5, deletions: 2, changed_files: 1 });
      if (url.includes('/check-runs')) return resposta({ check_runs: [{ status: 'completed', conclusion: 'success' }] });
      return resposta({}, { status: 404 });
    }) as unknown as typeof fetch;
    const gh = criarGithub({ token: () => null, fetch: f });
    const l = await gh.prs('o/r');
    expect(l.ramo).toBe('main');
    expect(l.prs[0]).toMatchObject({ numero: 25, mais: 5, menos: 2, arquivos: 1, checks: 'passaram' });
    const n = chamadas.length;
    await gh.prs('o/r');
    expect(chamadas).toHaveLength(n);
  });

  it('diz em português quando o limite do GitHub acabou', async () => {
    const f = (async () => resposta({ message: 'rate limit' }, { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1900000000' } })) as unknown as typeof fetch;
    await expect(criarGithub({ token: () => null, fetch: f }).repo('o/r')).rejects.toThrow(/limitou as consultas sem token/);
  });

  it('não monta URL com nome inválido', async () => {
    let chamou = false;
    const f = (async () => { chamou = true; return resposta({}); }) as unknown as typeof fetch;
    await expect(criarGithub({ token: () => null, fetch: f }).repo('../x')).rejects.toThrow();
    expect(chamou).toBe(false);
  });
  it('manda o token só a api.github.com e recusa redirecionamento', async () => {
    let visto: { url: string; redirect: RequestRedirect | undefined; auth: string | undefined } | null = null;
    const f = (async (url: string, init: RequestInit) => { visto = { url, redirect: init.redirect, auth: (init.headers as Record<string, string>).Authorization }; return resposta({ login: 'LunkiBR' }); }) as unknown as typeof fetch;
    await criarGithub({ token: () => null, fetch: f }).testar('github_pat_abcdefghij');
    expect(visto).toMatchObject({ redirect: 'error', auth: 'Bearer github_pat_abcdefghij' });
    expect((visto as unknown as { url: string }).url.startsWith('https://api.github.com/')).toBe(true);
  });
  it('lista repositórios públicos e privados com paginação e avisa no testar quando só vêm públicos', async () => {
    const urls: string[] = [];
    const f = (async (url: string) => {
      urls.push(url);
      if (url.endsWith('/user')) return resposta({ login: 'LunkiBR' });
      if (url.includes('&page=1')) return resposta(
        Array.from({ length: 100 }, (_, i) => ({ full_name: `LunkiBR/pub-${i}`, default_branch: 'main', private: false }))
      );
      return resposta([{ full_name: 'LunkiBR/privado-x', default_branch: 'main', private: true }]);
    }) as unknown as typeof fetch;
    const g = criarGithub({ token: () => 'ghp_12345678901234567890', fetch: f });
    const rs = await g.repos();
    expect(rs).toHaveLength(101);
    expect(rs).toContain('LunkiBR/privado-x');
    expect(urls.some(u => u.includes('visibility=all') && u.includes('per_page=100'))).toBe(true);
    const res = await g.testar('ghp_12345678901234567890');
    expect(res.mensagem).toContain('só vieram 100 públicos');
  });
});
