// O Bedrock na nuvem, do lado do app: liga a sincronia da pasta de um perfil, guarda a chave, fala com o painel do servidor
// e aplica as escolhas da pessoa onde os dois lados mudaram. A sincronia em si é nuvem/cliente.mjs, a mesma da linha de comando:
// os dois usam os mesmos arquivos em ~/.config/bedrock/nuvem/<pasta>/, fora da pasta do Bedrock, e se esperam por uma trava.
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { Base, Mudanca, ResultadoMudanca } from '@contrato/base';
import { CodigoNuvem, normalizarEndereco, type Acesso, type ConflitoNuvem, type EntregaNuvem, type EscolhaConflito, type EstadoNuvem, type GravacaoNuvem, type NovoAcesso, type PainelNuvem, type ResultadoLigar } from '@contrato/nuvem';
import type { NovaNotificacao } from '@contrato/registro';
import { caminhoValido } from '../../../../nuvem/arquivos.mjs';
import type { Opcoes, Rodada } from '../../../../nuvem/cliente.mjs';
import { gravarAtomico } from '../armazem';
import { cifrar, decifrar } from '../cofre';
import { f, plural, tm } from '../i18n';
import { ConflitoGuardado, entidadeDaNota, montarTexto, mostrar, noRegistro, porEm, REGISTRO, semEntidade, trechosDaNota, type Contexto } from './conflitos';
import type { Motor } from './motor';

// O que a nuvem precisa do armazém do perfil.
export interface Pasta {
  raiz: string;
  interna: string;
  atual(): Base;
  mudar(m: Mudanca): Promise<ResultadoMudanca>;
  desfazer(token: string): Promise<Base>;
  sincronizar(): Promise<boolean>;
  idDoCaminho(rel: string): string | undefined;
}
export interface Ligacoes {
  armazem: Pasta;
  // A pasta da ligação (dirDaNuvem de nuvem/cliente.mjs).
  dir: string;
  motor: Motor;
  aoMudar: (e: EstadoNuvem) => void;
  avisar: (n: NovaNotificacao) => void;
  buscar?: typeof fetch;
}

const Configuracao = z.object({ endereco: z.string(), pasta: z.string() });
const Situacao = z.object({ quando: z.iso.datetime(), ok: z.boolean(), codigo: z.string().optional(), erro: z.string().optional(), fora: z.array(z.string()).optional() });

// O que o painel responde (nuvem/servidor.mjs). Um servidor mais novo pode mandar mais; o que falta vira nada.
const texto = z.string().nullish().transform(x => x ?? null);
const lugar = z.object({ id: texto, titulo: texto }).nullish().transform(x => x ?? null);
const Painel = z.object({
  tokens: z.array(z.object({ nome: z.string(), escopo: z.enum(['leitura', 'escrita', 'dono']), usado: texto, revogado: texto })),
  contas: z.array(z.object({ nome: z.string(), dono: z.boolean().nullish(), revogada: texto })),
  gravacoes: z.array(z.object({ n: z.number(), quando: z.string(), nome: z.string(), acao: z.string(), tipo: texto, titulo: texto, antes: texto, depois: texto, quem: texto, secao: texto, projeto: lugar, alvo: lugar, entrega: z.number().nullish(), desfeitaPor: z.number().nullish() })),
  entregas: z.array(z.object({ n: z.number(), quando: z.string(), nome: z.string(), situacao: z.string(), texto: z.string(), perguntas: z.array(z.object({ pergunta: z.string(), resposta: texto })).nullish() }))
});

const TIPO_DA_ACAO: Record<string, string> = { escrever: 'nota', editar: 'nota', organizar: 'estrutura', lixeira: 'estrutura', cadastrar: 'estrutura', revisar: 'revisao', aplicar_revisao: 'revisao' };
const SITUACAO: Record<string, EntregaNuvem['situacao']> = { fila: 'fila', processando: 'fila', pergunta: 'pergunta', falhou: 'falhou' };

export function lerPainel(cru: unknown, base: Base): PainelNuvem {
  const p = Painel.parse(cru), entregas = new Map(p.entregas.map(e => [e.n, e]));
  const acessos: Acesso[] = [
    ...p.tokens.filter(t => !t.revogado).map((t): Acesso => ({ nome: t.nome, pode: t.escopo, usado: t.usado })),
    ...p.contas.filter(c => !c.revogada && !c.dono).map((c): Acesso => ({ nome: c.nome, pode: 'site', usado: null }))
  ];
  const gravacoes = p.gravacoes.filter(g => g.acao !== 'desfazer').map((g): GravacaoNuvem => {
    const daqui = [g.alvo, g.projeto].find(l => l?.id && base.entidades[l.id]);
    return {
      n: g.n, quando: g.quando, quem: g.nome, tipo: g.tipo ?? TIPO_DA_ACAO[g.acao] ?? '', titulo: g.titulo ?? '', antes: g.antes, depois: g.depois,
      entidade: daqui?.id ?? null, onde: g.projeto?.titulo ?? g.alvo?.titulo ?? null, secao: g.secao, disse: g.quem && g.quem !== g.nome ? g.quem : null,
      entrega: (g.entrega && entregas.get(g.entrega)?.texto) || null, desfeita: g.desfeitaPor ?? null
    };
  });
  const paradas = p.entregas.flatMap((e): EntregaNuvem[] => {
    const situacao = SITUACAO[e.situacao];
    const perguntas = (e.perguntas ?? []).filter(q => !q.resposta).map(q => q.pergunta);
    return situacao ? [{ n: e.n, quando: e.quando, quem: e.nome, texto: e.texto, situacao, perguntas }] : [];
  });
  return { acessos, gravacoes, entregas: paradas };
}

// "Esta rodada apagaria 45 arquivos na nuvem": quantos e de que lado.
const somem = (erro: string): { n: number; aqui: boolean } | undefined => {
  const m = /(\d+) arquivos (na nuvem|neste computador)/.exec(erro);
  return m ? { n: Number(m[1]), aqui: m[2] === 'neste computador' } : undefined;
};

export class Nuvem {
  private config: { endereco: string } | null = null;
  private chave = '';
  private emDia: string | null = null;
  private erro: EstadoNuvem['erro'] = null;
  private fora: string[] = [];
  private abertos = 0;
  private fechada = false;
  // Como voltar atrás em cada escolha desta sessão.
  private voltas = new Map<string, () => Promise<void>>();
  constructor(private readonly l: Ligacoes) {}

  estado(): EstadoNuvem {
    return { ligada: this.config !== null, endereco: this.config?.endereco ?? null, emDia: this.emDia, erro: this.erro, fora: this.fora, conflitos: this.abertos };
  }
  private contar(): void { if (!this.fechada) this.l.aoMudar(this.estado()); }
  private opcoes(mais: Partial<Opcoes> = {}): Opcoes {
    return { pasta: this.l.armazem.raiz, dir: this.l.dir, endereco: this.config?.endereco ?? '', token: this.chave, ...mais };
  }

  // Ao entrar num perfil. Uma pasta já ligada (por aqui ou pela linha de comando) volta a sincronizar; as outras não fazem nada.
  async abrir(): Promise<void> {
    const ler = async (nome: string): Promise<unknown> => { try { return JSON.parse(await readFile(join(this.l.dir, nome), 'utf8')); } catch { return null; } };
    const config = Configuracao.safeParse(await ler('config.json')).data, endereco = config && normalizarEndereco(config.endereco);
    this.abertos = (await this.conflitos()).length;
    if (!endereco) { this.contar(); return; }
    const s = Situacao.safeParse(await ler('situacao.json')).data;
    if (s?.ok) { this.emDia = s.quando; this.fora = s.fora ?? []; }
    this.config = { endereco };
    this.contar();
    try { this.chave = await decifrar(await readFile(join(this.l.dir, 'token'), 'utf8')); } catch { this.falhou('token', ''); return; }
    this.vigiar();
  }

  private vigiar(): void { if (!this.fechada && this.config) this.l.motor.vigiar(this.opcoes(), r => { void this.rodou(r); }); }

  private falhou(codigo: CodigoNuvem, cru: string): void {
    const antes = this.erro?.codigo, some = codigo === 'apagar_muito' ? somem(cru) : undefined;
    this.erro = { codigo, texto: cru, ...(some ? { somem: some } : {}) };
    // Só o que pede uma decisão vira aviso; sem internet ele tenta de novo sozinho.
    if (codigo !== antes && (codigo === 'token' || codigo === 'apagar_muito')) this.l.avisar({ tipo: 'nuvem', titulo: codigo === 'token' ? tm().nuvem.avisoChave : tm().nuvem.avisoApagar, detalhe: tm().nuvem.avisoDetalhe, erro: true });
    this.contar();
  }

  private async rodou(r: Rodada): Promise<void> {
    if (this.fechada || !this.config) return;
    const quando = new Date().toISOString();
    await writeFile(join(this.l.dir, 'situacao.json'), JSON.stringify({ quando, ...r }, null, 2), 'utf8').catch(() => undefined);
    if (!r.ok) { this.falhou(CodigoNuvem.safeParse(r.codigo).data ?? 'falhou', r.erro); return; }
    this.emDia = quando; this.erro = null; this.fora = r.fora;
    // O que desceu já está na pasta: a base lê agora, antes que uma edição na tela parta do que havia.
    if (r.desceu || r.apagou.aqui) await this.l.armazem.sincronizar().catch((e: unknown) => console.error('Bedrock: não li o que chegou da nuvem', e));
    if (!r.igual) {
      const antes = this.abertos;
      this.abertos = (await this.conflitos()).length;
      if (r.conflitos.length && this.abertos > antes) this.l.avisar({ tipo: 'nuvem', titulo: plural(this.abertos - antes, tm().nuvem.avisoConflito), detalhe: tm().nuvem.avisoConflitoDetalhe });
    }
    this.contar();
  }

  // Confere o endereço e a chave, vê o que mudaria e só então liga. A chave tem de ser de dono: é ela que sincroniza e administra.
  async ligar(p: { endereco: string; chave: string; juntar: boolean }): Promise<ResultadoLigar> {
    await this.pedir('ver', {}, p.endereco, p.chave);
    const r = await this.l.motor.uma(this.opcoes({ endereco: p.endereco, token: p.chave, ensaio: true }));
    if (!r.ok && r.codigo !== 'apagar_muito') throw new Error(this.frase(r.codigo, r.erro));
    if (r.ok && !p.juntar && this.config?.endereco !== p.endereco && r.subiu > 1 && r.desceu > 1) return { ligou: false, subiriam: r.subiu, desceriam: r.desceu };
    await mkdir(this.l.dir, { recursive: true });
    await writeFile(join(this.l.dir, 'token'), await cifrar(p.chave), { mode: 0o600 });
    await gravarAtomico(join(this.l.dir, 'config.json'), JSON.stringify({ endereco: p.endereco, pasta: this.l.armazem.raiz }, null, 2));
    this.config = { endereco: p.endereco };
    this.chave = p.chave;
    this.erro = null;
    const agora = await this.l.motor.uma(this.opcoes());
    await this.rodou(agora);
    this.vigiar();
    return { ligou: true, estado: this.estado() };
  }

  // Desligar não apaga nada: as notas ficam aqui, e a cópia fica na nuvem. Some só a ligação.
  async desligar(): Promise<EstadoNuvem> {
    this.config = null; this.chave = ''; this.erro = null; this.emDia = null; this.fora = [];
    this.l.motor.parar();
    // Uma rodada no meio ainda escreve na pasta da ligação: espera ela soltar a trava.
    for (let i = 0; i < 300 && existsSync(join(this.l.dir, 'rodando')); i++) await new Promise(r => setTimeout(r, 100));
    await rm(this.l.dir, { recursive: true, force: true });
    this.contar();
    return this.estado();
  }

  async agora(confirmarApagar = false): Promise<EstadoNuvem> {
    if (!this.config) throw new Error(tm().nuvem.desligada);
    await this.rodou(await this.l.motor.uma(this.opcoes(confirmarApagar ? { confirmarApagar } : {})));
    return this.estado();
  }

  fechar(): void { this.fechada = true; this.l.motor.parar(); }

  // ---------- O painel do servidor ----------

  private frase(codigo: string, cru: string): string {
    const t = tm().nuvem;
    return ({ sem_rede: t.semRede, token: t.chaveRecusada, pasta: t.pastaRuim, endereco: t.enderecoRuim } as Record<string, string>)[codigo] ?? f(t.recusou, { erro: cru });
  }

  private async pedir(acao: string, corpo: object, endereco = this.config?.endereco, chave = this.chave): Promise<unknown> {
    if (!endereco) throw new Error(tm().nuvem.desligada);
    let r: Response;
    try {
      // Um redirecionamento é recusado: a chave só vai para o endereço que a pessoa digitou.
      r = await (this.l.buscar ?? fetch)(`${endereco}/painel/${acao}`, { method: 'POST', redirect: 'error', headers: { Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(20_000) });
    } catch { throw new Error(tm().nuvem.semRede); }
    const dados = (await r.json().catch(() => null)) as { erro?: unknown } | null;
    if (r.ok && dados) return dados;
    if (r.status === 401) throw new Error(tm().nuvem.chaveRecusada);
    if (r.status === 403) throw new Error(tm().nuvem.chaveSemPoder);
    if (r.status === 429) throw new Error(tm().nuvem.muitasTentativas);
    if (typeof dados?.erro !== 'string') throw new Error(tm().nuvem.naoEhNuvem);
    throw new Error(dados.erro.slice(0, 400));
  }

  async painel(): Promise<PainelNuvem> {
    const cru = await this.pedir('ver', {});
    try { return lerPainel(cru, this.l.armazem.atual()); } catch { throw new Error(tm().nuvem.naoEhNuvem); }
  }

  // Devolve o segredo, que o servidor mostra uma vez só e o app não guarda.
  async darAcesso(a: NovoAcesso): Promise<string> {
    const r = await this.pedir(a.pode === 'site' ? 'conta-criar' : 'token-criar', { nome: a.nome, ...(a.pode === 'site' ? {} : { escopo: a.pode }) });
    return z.object({ segredo: z.string() }).parse({ segredo: (r as { token?: unknown; senha?: unknown }).token ?? (r as { senha?: unknown }).senha }).segredo;
  }
  async revogar(a: { nome: string; pode: NovoAcesso['pode'] }): Promise<void> { await this.pedir(a.pode === 'site' ? 'conta-revogar' : 'token-revogar', { nome: a.nome }); }

  // O desfazer acontece no servidor; a rodada seguinte traz o resultado para esta pasta.
  async desfazer(n: number): Promise<PainelNuvem> {
    await this.pedir('desfazer', { gravacao: n });
    await this.agora();
    return this.painel();
  }

  // ---------- O que mudou nos dois lados ----------

  private get pastaConflitos(): string { return join(this.l.armazem.interna, 'conflitos'); }
  private abs(rel: string): string { return join(this.l.armazem.raiz, ...rel.split('/')); }

  private async lerConflito(id: string): Promise<{ c: ConflitoGuardado; cru: string } | null> {
    try {
      const cru = await readFile(join(this.pastaConflitos, id + '.json'), 'utf8'), c = ConflitoGuardado.parse(JSON.parse(cru));
      // O arquivo também vem da nuvem: um caminho fora da base não é lido nem gravado.
      return c.id === id && caminhoValido(c.caminho) ? { c, cru } : null;
    } catch { return null; }
  }
  private async contexto(c: ConflitoGuardado): Promise<Contexto> {
    const a = this.l.armazem;
    let json: unknown = null;
    if (c.caminho.endsWith('.json') && c.caminho !== REGISTRO) try { json = JSON.parse(await readFile(this.abs(c.caminho), 'utf8')); } catch { /* saiu ou não abre: não há com o que comparar */ }
    return { base: a.atual(), idDoCaminho: rel => a.idDoCaminho(rel), json };
  }

  async conflitos(): Promise<ConflitoNuvem[]> {
    const nomes = await readdir(this.pastaConflitos).catch(() => [] as string[]);
    const vistos = await Promise.all(nomes.filter(n => /^[0-9a-f]{12}\.json$/.test(n)).map(async n => {
      const x = await this.lerConflito(n.slice(0, -5));
      return x && mostrar(x.c, await this.contexto(x.c));
    }));
    return vistos.filter(v => v !== null).sort((a, b) => b.quando.localeCompare(a.quando));
  }

  // Aplica a escolha e guarda como voltar. O arquivo do conflito fica, resolvido, com a versão que não ficou inteira dentro dele.
  async resolver(e: EscolhaConflito): Promise<string> {
    const x = await this.lerConflito(e.id), ctx = x && (await this.contexto(x.c)), visto = x && ctx && mostrar(x.c, ctx);
    if (!x || !ctx || !visto || visto.marca !== e.marca || visto.partes.length !== e.escolhas.length) throw new Error(tm().nuvem.mudouAntes);
    const voltar = e.escolhas.includes('nuvem') ? await this.aplicar(x.c, ctx, e) : async () => undefined;
    const arq = join(this.pastaConflitos, e.id + '.json'), token = randomUUID();
    await gravarAtomico(arq, JSON.stringify({ ...x.c, situacao: 'resolvido', resolvidoEm: new Date().toISOString() }));
    this.voltas.set(token, async () => { await voltar(); await gravarAtomico(arq, x.cru); });
    await this.recontar();
    return token;
  }
  async reabrir(token: string): Promise<void> {
    const v = this.voltas.get(token);
    if (!v) throw new Error(tm().armazem.naoDesfaz);
    this.voltas.delete(token);
    await v();
    await this.recontar();
  }
  private async recontar(): Promise<void> { this.abertos = (await this.conflitos()).length; this.contar(); }

  private async aplicar(c: ConflitoGuardado, x: Contexto, { escolhas }: EscolhaConflito): Promise<() => Promise<void>> {
    const a = this.l.armazem, rotulo = tm().nuvem.rotulo, agora = new Date().toISOString();
    const mudar = async (m: Omit<Mudanca, 'rotulo'>): Promise<() => Promise<void>> => { const r = await a.mudar({ ...m, rotulo }); return async () => { await a.desfazer(r.desfazer); }; };
    const nota = /\.md$/i.test(c.caminho) && !c.onde ? entidadeDaNota(c, x) : undefined;
    if (nota) {
      if (c.outro === null) return mudar(semEntidade(x.base, nota.id));
      const daqui = nota.conteudo ?? '';
      return mudar({ entidades: { [nota.id]: { ...nota, conteudo: montarTexto(trechosDaNota(daqui, String(c.outro)), escolhas, daqui.includes('\r\n') ? '\r\n' : '\n'), mudouEm: agora } } });
    }
    const reg = noRegistro(c, x.base), e = reg && x.base.entidades[reg.id];
    if (reg && e) return mudar(reg.resto ? { entidades: { [reg.id]: { ...(porEm(e, reg.resto, c.outro) as typeof e), mudouEm: agora } } } : semEntidade(x.base, reg.id));
    if (c.caminho === REGISTRO) throw new Error(tm().nuvem.lugarSumiu);
    // O estado de um projeto ou um arquivo solto: grava direto na pasta, com o texto de antes à mão para voltar.
    const arq = this.abs(c.caminho), antes = await readFile(arq).catch(() => null);
    const por = async (b: Buffer | string | null): Promise<void> => { if (b === null) await unlink(arq).catch(() => undefined); else if (typeof b === 'string') await gravarAtomico(arq, b); else await writeFile(arq, b); };
    if (c.onde) {
      const cru = antes?.toString('utf8') ?? '', recuo = cru.match(/^[[{]\r?\n( +)/)?.[1]?.length ?? 0;
      await por(JSON.stringify(porEm(x.json, c.onde, c.outro), null, recuo) + (cru.endsWith('\n') ? '\n' : ''));
    } else await por(c.outro === null ? null : Buffer.from(String(c.outro), c.binario ? 'base64' : 'utf8'));
    return () => por(antes);
  }
}

