// O estado da interface: a base (espelho do principal), os ajustes, a vista aberta e o aviso com Desfazer.
// Toda mudança de dado passa por mudar(), que vai ao principal; a interface nunca edita a base por conta própria.
import { useSyncExternalStore } from 'react';
import type { Ajustes, Base, MudancaEntrada } from '@contrato/base';
import type { ApiBedrock } from '@contrato/ipc';
import type { EstadoNuvem } from '@contrato/nuvem';
import type { ListaPendencias } from '@contrato/pendencias';
import type { Evento, Notificacao } from '@contrato/registro';
import type { EdicaoPerfil, EstadoSessao, NovoPerfil } from '@contrato/perfil';
import { caminhoDe } from './dominio';
import { novos, projetoDe } from './mudou';
import { comTransicao } from './ui/transicao';
import { definirIdioma, f, tt } from './i18n';

declare global { interface Window { bedrock: ApiBedrock } }
export const api = (): ApiBedrock => window.bedrock;

export type Vista =
  | { tipo: 'inicio' }
  | { tipo: 'grafo' }
  | { tipo: 'pendencias' }
  | { tipo: 'chegou' }
  | { tipo: 'entidade'; id: string; caminho: string[]; secao?: string }
  | { tipo: 'pr'; repo: string; numero: number; de: string | null };

export interface Aviso { titulo: string; detalhe?: string; desfazer?: () => Promise<void> | void; erro?: boolean; n: number }

export interface Estado {
  // Quem está usando. Sem perfil aberto, o app mostra a escolha de perfil e não há base.
  sessao: EstadoSessao | null;
  base: Base | null;
  ajustes: Ajustes | null;
  vista: Vista;
  aviso: Aviso | null;
  recentes: string[];
  avisos: Notificacao[];
  // O Windows está no claro (vale quando o tema é "sistema").
  claroNoSistema: boolean;
  // Pedido para a visão abrir as propriedades da entidade aberta (vem do menu do cartão). A visão consome.
  propriedades: boolean;
  // A janela de Configurações (flutua sobre a tela, não é uma vista): a seção aberta e um contador que muda a cada abertura. null = fechada.
  janelaAjustes: { secao: string; n: number } | null;
  // O modal explícito de envio de feedback.
  janelaFeedback: boolean;
  // A lateral recolhida em trilho de ícones (lembrada entre aberturas).
  ladoRecolhido: boolean;
  // A largura da lateral em px, arrastada na alça (lembrada por perfil).
  ladoLargura: number;
  // O que mudou desde ontem (a faixa da Início e o "novo"), quando você abriu cada entidade pela última vez (por perfil)
  // e o que o agente acabou de gravar, que acende uma vez.
  desde: Evento[];
  abertoEm: Record<string, string>;
  chegou: string[];
  // O que falta decidir, perguntar ou esperar em cada projeto (a tela Pendências e o número na lateral), e qual pendência está aberta no painel.
  pendencias: ListaPendencias | null;
  pendSel: string | null;
  // O Bedrock na nuvem, opcional: ligada ou não, a última sincronia e quantos lugares esperam uma escolha.
  nuvem: EstadoNuvem | null;
  // Há para onde voltar ou avançar no histórico de telas (os botões da barra).
  podeVoltar: boolean;
  podeAvancar: boolean;
}

const CHAVE_LADO = 'bedrock.lado-recolhido';
const lerLadoSalvo = (): boolean => { try { return localStorage.getItem(CHAVE_LADO) === '1'; } catch { return false; } };

export const LADO_LARGURA = { min: 220, max: 420, padrao: 252 };
const chaveLargura = (perfil: string | undefined): string => 'bedrock.lado-largura.' + (perfil ?? '');
const limitarLargura = (px: number): number => Math.round(Math.min(LADO_LARGURA.max, Math.max(LADO_LARGURA.min, px)));
function lerLargura(perfil: string | undefined): number {
  try { const n = Number(localStorage.getItem(chaveLargura(perfil))); return n ? limitarLargura(n) : LADO_LARGURA.padrao; } catch { return LADO_LARGURA.padrao; }
}

let estado: Estado = { sessao: null, base: null, ajustes: null, vista: { tipo: 'inicio' }, aviso: null, recentes: [], avisos: [], claroNoSistema: false, propriedades: false, janelaAjustes: null, janelaFeedback: false, ladoRecolhido: lerLadoSalvo(), ladoLargura: LADO_LARGURA.padrao, desde: [], abertoEm: {}, chegou: [], pendencias: null, pendSel: null, nuvem: null, podeVoltar: false, podeAvancar: false };

const midiaClara = (): MediaQueryList => window.matchMedia('(prefers-color-scheme: light)');
export const temaEfetivo = (t: Ajustes['tema'], claro: boolean): 'abissal' | 'rasa' => t === 'sistema' ? (claro ? 'rasa' : 'abissal') : t;
const ouvintes = new Set<() => void>();
let nAviso = 0, tAviso: ReturnType<typeof setTimeout> | undefined;

// O histórico de navegação: cada troca de vista guarda a anterior, para voltar e avançar (botões laterais do mouse, Alt + setas).
const voltarPilha: Vista[] = [], avancarPilha: Vista[] = [];
let viajando = false, ultimaViagem = 0;
const chaveVista = (v: Vista): string => v.tipo === 'entidade' ? 'e:' + v.id : v.tipo === 'pr' ? 'p:' + v.repo + '#' + v.numero : v.tipo;

function definir(p: Partial<Estado>): void {
  if (p.vista && !viajando && chaveVista(p.vista) !== chaveVista(estado.vista)) {
    voltarPilha.push(estado.vista);
    if (voltarPilha.length > 60) voltarPilha.shift();
    avancarPilha.length = 0;
  }
  if (p.sessao !== undefined) { voltarPilha.length = 0; avancarPilha.length = 0; desfaziveis.length = 0; } // outro perfil, outra história
  if (p.base && p.base !== estado.base) {
    if (!p.desde) agendarDesde();
    if (!p.pendencias) agendarPendencias();
  }
  // Abrir, voltar ou receber uma mudança com a entidade aberta: o que está nela você está vendo, não fica como novo.
  if (p.vista?.tipo === 'entidade') p = { ...p, abertoEm: marcarAberto(p.vista.id) };
  if (p.ajustes) definirIdioma(p.ajustes.idioma);
  estado = { ...estado, ...p, podeVoltar: voltarPilha.length > 0, podeAvancar: avancarPilha.length > 0 };
  for (const o of ouvintes) o();
}

export function useLoja<T>(sel: (e: Estado) => T): T {
  return useSyncExternalStore(cb => { ouvintes.add(cb); return () => ouvintes.delete(cb); }, () => sel(estado));
}
export const lerEstado = (): Estado => estado;

export async function iniciar(): Promise<void> {
  const [sessao, ajustes] = await Promise.all([api().sessao(), api().lerAjustes()]);
  aplicarAjustesNaPagina(ajustes);
  definir({ ajustes, claroNoSistema: midiaClara().matches });
  await abrirSessao(sessao, !!sessao.atual);
  midiaClara().addEventListener('change', ev => {
    definir({ claroNoSistema: ev.matches });
    if (estado.ajustes) aplicarAjustesNaPagina(estado.ajustes);
  });
  api().aoAvisar(l => definir({ avisos: l }));
  api().aoMudarNuvem(nuvem => { if (estado.base) definir({ nuvem }); });
  api().aoMudar((b, c) => {
    const agente = c?.origem === 'agente';
    for (let i = desfaziveis.length - 1; i >= 0; i--) if (!c || desfaziveis[i]?.ids.some(id => c.ids.includes(id))) desfaziveis.splice(i, 1);
    definir({ base: b, vista: vistaValida(estado.vista, b), ...(agente ? { chegou: [...new Set(c.ids.flatMap(id => [id, projetoDe(b, id) ?? id]))] } : {}) });
    if (agente) { clearTimeout(tChegou); tChegou = setTimeout(() => definir({ chegou: [] }), 1700); }
  });
}

// A faixa e o "novo" releem o histórico do principal a cada base nova; seguidas (digitando numa nota), contam uma vez.
let tDesde: ReturnType<typeof setTimeout> | undefined, tChegou: ReturnType<typeof setTimeout> | undefined;
function agendarDesde(): void {
  clearTimeout(tDesde);
  tDesde = setTimeout(() => { if (estado.base) api().desdeOntem().then(desde => definir({ desde }), () => {}); }, 250);
}

// As pendências leem os estados da pasta; como a faixa, seguidas contam uma vez.
let tPend: ReturnType<typeof setTimeout> | undefined;
function agendarPendencias(): void {
  clearTimeout(tPend);
  tPend = setTimeout(() => { if (estado.base) api().pendencias().then(pendencias => definir({ pendencias }), () => {}); }, 250);
}

// Quando cada entidade foi aberta, guardado por perfil. Só os últimos dias importam: o "novo" olha desde ontem.
const chaveAbertos = (perfil: string | undefined): string => 'bedrock.aberto.' + (perfil ?? '');
function lerAbertos(perfil: string | undefined): Record<string, string> {
  try { return JSON.parse(localStorage.getItem(chaveAbertos(perfil)) ?? '{}') as Record<string, string>; } catch { return {}; }
}
function marcarAberto(id: string): Record<string, string> {
  const agora = new Date(), velho = new Date(agora.getTime() - 3 * 86_400_000).toISOString();
  const a = Object.fromEntries(Object.entries(estado.abertoEm).filter(([, q]) => q > velho));
  a[id] = agora.toISOString();
  try { localStorage.setItem(chaveAbertos(estado.sessao?.atual?.id), JSON.stringify(a)); } catch { /* sem armazenamento, só não lembra */ }
  return a;
}

// O "novo" de todas as entidades sai de uma conta só, refeita quando a base, as mudanças ou as aberturas mudam.
let cacheNovos: { b: Base | null; d: Evento[]; a: Record<string, string>; s: Set<string> } | undefined;
function novosAgora(e: Estado): Set<string> {
  const c = cacheNovos;
  if (c && c.b === e.base && c.d === e.desde && c.a === e.abertoEm) return c.s;
  const s = e.base ? novos(e.base, e.desde, e.abertoEm) : new Set<string>();
  cacheNovos = { b: e.base, d: e.desde, a: e.abertoEm, s };
  return s;
}
export const useNovo = (id: string): boolean => useLoja(e => novosAgora(e).has(id));
export const useChegou = (id: string): boolean => useLoja(e => e.chegou.includes(id));

// Depois de uma mudança, a vista aberta pode ter sumido (apagada) ou mudado de lugar.
function vistaValida(v: Vista, b: Base): Vista {
  if (v.tipo === 'entidade') {
    if (!b.entidades[v.id]) return { tipo: 'inicio' };
    // O caminho aberto continua valendo (inclusive por um atalho): devolve a mesma vista, senão o App leva o foco e a rolagem ao topo a cada gravação.
    const c = v.caminho, ok = c.at(-1) === v.id && c.every((x, i) => (i ? !!b.entidades[c[i - 1] ?? '']?.filhos.includes(x) : x === 'entrada' || b.raizFrentes.includes(x) || b.raizProjetos.includes(x)));
    return ok ? v : { ...v, caminho: caminhoDe(b, v.id) };
  }
  if (v.tipo === 'pr' && v.de && !b.entidades[v.de]) return { tipo: 'inicio' };
  return v;
}

// A sessão e os dados do perfil que acabou de abrir entram juntos: a tela de dentro nunca vê um perfil sem base.
async function abrirSessao(sessao: EstadoSessao, carregar: boolean): Promise<void> {
  if (!carregar) { definir({ sessao }); return; }
  // Os ajustes trazem a pasta do Bedrock do perfil.
  const [base, avisos, ajustes, desde, pendencias, nuvem] = await Promise.all([api().ler(), api().avisos(), api().lerAjustes(), api().desdeOntem(), api().pendencias().catch(() => null), api().nuvemEstado()]);
  definir({ sessao, base, avisos, ajustes, desde, pendencias, nuvem, pendSel: null, abertoEm: lerAbertos(sessao.atual?.id), ladoLargura: lerLargura(sessao.atual?.id), chegou: [], vista: { tipo: 'inicio' }, recentes: [], aviso: null });
}

export const mensagemDe = (e: unknown): string => e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '') : String(e);

// Entrar, criar e editar devolvem a mensagem de erro (para mostrar junto do campo) ou null.
async function comSessao(f: () => Promise<EstadoSessao>, carregar: boolean): Promise<string | null> {
  try {
    await abrirSessao(await f(), carregar);
    return null;
  } catch (e) { return mensagemDe(e); }
}
export const entrarPerfil = (id: string, senha: string | null): Promise<string | null> => comSessao(() => api().entrar(id, senha), true);
export const criarPerfil = (p: NovoPerfil): Promise<string | null> => comSessao(() => api().criarPerfil(p), true);
export const editarPerfil = (e: EdicaoPerfil): Promise<string | null> => comSessao(() => api().editarPerfil(e), false);
// A foto do perfil é opcional: escolher abre o seletor (cancelar não muda nada) e tirar volta a não ter.
export const escolherFoto = (): Promise<string | null> => comSessao(async () => (await api().escolherFoto()) ?? estado.sessao as EstadoSessao, false);
export const tirarFoto = (): Promise<string | null> => comSessao(() => api().tirarFoto(), false);
export const trocarSenha = (atual: string | null, nova: string | null): Promise<string | null> => comSessao(() => api().trocarSenha(atual, nova), false);

export async function sairPerfil(): Promise<void> {
  try {
    const sessao = await api().sair();
    definir({ sessao, base: null, avisos: [], desde: [], pendencias: null, nuvem: null, pendSel: null, abertoEm: {}, chegou: [], vista: { tipo: 'inicio' }, recentes: [], aviso: null });
  } catch (e) { falhou(e); }
}

// Copiar caminho, pelo botão direito na árvore: o aviso mostra o que foi copiado.
export async function copiarCaminho(id: string, absoluto: boolean): Promise<void> {
  try { avisar({ titulo: tt().loja.caminhoCopiado, detalhe: await api().copiarCaminho(id, absoluto) }); } catch (e) { falhou(e); }
}

// Copiar diagnóstico, em Configurações > Sobre.
export async function copiarDiagnostico(): Promise<void> {
  try { if ((await api().copiarDiagnostico()).ok) avisar({ titulo: tt().loja.diagnosticoCopiado, detalhe: tt().loja.diagnosticoDetalhe }); } catch (e) { falhou(e); }
}

export function avisar(a: Omit<Aviso, 'n'>): void {
  clearTimeout(tAviso);
  const n = ++nAviso;
  definir({ aviso: { ...a, n } });
  tAviso = setTimeout(() => { if (estado.aviso?.n === n) definir({ aviso: null }); }, a.desfazer ? 7000 : 4500);
}
export const fecharAviso = (): void => definir({ aviso: null });

export function falhou(e: unknown): void {
  avisar({ titulo: tt().loja.naoDeuCerto, detalhe: mensagemDe(e), erro: true });
}

// As mudanças desta sessão que ainda dá para desfazer com Ctrl Z, da mais velha à mais nova. Quando alguém de fora (o agente, outro programa)
// mexe numa entidade, o que se fez nela antes sai da fila: desfazer apagaria a mudança que chegou depois.
const desfaziveis: { token: string; rotulo: string; ids: string[] }[] = [];

export async function desfazerUltima(): Promise<void> {
  const u = desfaziveis.at(-1);
  if (!u) { avisar({ titulo: tt().loja.nadaADesfazer }); return; }
  if (await desfazer(u.token)) avisar({ titulo: tt().loja.desfeito, detalhe: u.rotulo });
}

// Manda uma mudança ao principal. Com `aviso`, mostra o aviso com Desfazer.
export async function mudar(m: MudancaEntrada, aviso?: { titulo: string; detalhe?: string }): Promise<boolean> {
  try {
    const r = await api().mudar(m);
    definir({ base: r.base, vista: vistaValida(estado.vista, r.base) });
    desfaziveis.push({ token: r.desfazer, rotulo: m.rotulo, ids: Object.keys(m.entidades ?? {}) });
    if (desfaziveis.length > 50) desfaziveis.shift();
    if (aviso) avisar({ ...aviso, desfazer: async () => { await desfazer(r.desfazer); } });
    return true;
  } catch (e) {
    falhou(e);
    return false;
  }
}

export async function desfazer(token: string): Promise<boolean> {
  const i = desfaziveis.findIndex(x => x.token === token);
  if (i >= 0) desfaziveis.splice(i, 1);
  try {
    const b = await api().desfazer(token);
    definir({ base: b, vista: vistaValida(estado.vista, b), aviso: null });
    return true;
  } catch (e) { falhou(e); return false; }
}

export function trocarBase(b: Base): void { desfaziveis.length = 0; definir({ base: b, vista: { tipo: 'inicio' }, recentes: [] }); }

// Quando há um bloco para voar (o cartão da entidade, ou o cabeçalho que se deixa), a troca roda dentro da transição e só acontece no quadro seguinte;
// por isso o que precisa chegar junto com a vista vai em `junto`, e não depois da chamada.
export function abrir(id: string, caminho?: string[], junto?: Partial<Estado>, secao?: string): void {
  if (!estado.base?.entidades[id]) return;
  const atual = estado.vista.tipo === 'entidade' ? estado.vista.id : undefined;
  comTransicao([id, atual], () => {
    const b = estado.base;
    if (b) definir({ vista: { tipo: 'entidade', id, caminho: caminho ?? caminhoDe(b, id), ...(secao ? { secao } : {}) }, recentes: [id, ...estado.recentes.filter(x => x !== id)].slice(0, 8), ...junto });
  });
}
export const abrirPropriedades = (id: string, caminho?: string[]): void => abrir(id, caminho, { propriedades: true });
export const pedidoPropriedadesFeito = (): void => definir({ propriedades: false });
export const irInicio = (): void => comTransicao([estado.vista.tipo === 'entidade' ? estado.vista.id : undefined], () => definir({ vista: { tipo: 'inicio' } }));
// Vai à vista anterior (ou seguinte) que ainda existe; as que sumiram da base (apagadas) ficam para trás.
// Um intervalo curto entre viagens evita que o mesmo clique, entregue por dois caminhos, ande duas vezes.
function viajar(de: Vista[], para: Vista[]): void {
  const b = estado.base;
  if (!b || Date.now() - ultimaViagem < 150) return;
  let destino: Vista | undefined;
  while (de.length) {
    const v = de.pop() as Vista;
    if (chaveVista(vistaValida(v, b)) === chaveVista(v) && chaveVista(v) !== chaveVista(estado.vista)) { destino = v; break; }
  }
  if (!destino) { definir({}); return; } // as vistas que sumiram já saíram da pilha: os botões da barra se acertam
  ultimaViagem = Date.now();
  const alvo = destino, atual = estado.vista;
  const idDe = (v: Vista): string | undefined => (v.tipo === 'entidade' ? v.id : undefined);
  comTransicao([idDe(alvo), idDe(atual)], () => {
    viajando = true;
    para.push(atual);
    definir({ vista: vistaValida(alvo, estado.base ?? b) });
    viajando = false;
  });
}
export const voltar = (): void => viajar(voltarPilha, avancarPilha);
export const avancar = (): void => viajar(avancarPilha, voltarPilha);
export const irGrafo = (): void => comTransicao([], () => definir({ vista: { tipo: 'grafo' } }));
export const irPendencias = (): void => comTransicao([], () => definir({ vista: { tipo: 'pendencias' } }));
export const irChegou = (): void => comTransicao([], () => definir({ vista: { tipo: 'chegou' } }));
export const selecionarPendencia = (id: string | null): void => definir({ pendSel: id });
export const abrirAjustes = (secao = 'conta'): void => definir({ janelaAjustes: { secao, n: (estado.janelaAjustes?.n ?? 0) + 1 } });
export const fecharAjustes = (): void => definir({ janelaAjustes: null });
export const abrirFeedback = (): void => definir({ janelaFeedback: true });
export const fecharFeedback = (): void => definir({ janelaFeedback: false });
export function alternarLado(): void {
  const ladoRecolhido = !estado.ladoRecolhido;
  try { localStorage.setItem(CHAVE_LADO, ladoRecolhido ? '1' : '0'); } catch { /* sem armazenamento, só não lembra */ }
  definir({ ladoRecolhido });
}
// Arrastar só muda a tela; ao soltar (salvar) ela fica guardada. Sem px volta à largura padrão.
export function definirLargura(px: number | null, salvar = true): void {
  const ladoLargura = px === null ? LADO_LARGURA.padrao : limitarLargura(px);
  if (salvar) try { localStorage.setItem(chaveLargura(estado.sessao?.atual?.id), String(ladoLargura)); } catch { /* sem armazenamento, só não lembra */ }
  definir({ ladoLargura });
}
export const abrirPr = (repo: string, numero: number, de: string | null): void => comTransicao([], () => definir({ vista: { tipo: 'pr', repo, numero, de } }));

export function aplicarAjustesNaPagina(a: Ajustes): void {
  document.documentElement.dataset.tema = temaEfetivo(a.tema, midiaClara().matches);
  document.body.style.setProperty('--corpo', a.corpo + 'px');
  document.body.style.setProperty('--entrelinha', String(a.entrelinha));
}

export async function salvarAjustes(p: Partial<Ajustes>): Promise<void> {
  try {
    const a = await api().salvarAjustes(p);
    aplicarAjustesNaPagina(a);
    definir({ ajustes: a });
  } catch (e) { falhou(e); }
}

// A pasta do Bedrock muda pelo seletor do sistema; a base nova chega por aoMudar.
export async function trocarPasta(): Promise<void> {
  try {
    const a = await api().escolherPasta();
    if (!a) return;
    definir({ ajustes: a });
    avisar({ titulo: tt().loja.pastaTrocada, detalhe: f(tt().loja.pastaDetalhe, { pasta: a.pasta }) });
  } catch (e) { falhou(e); }
}

export async function marcarLidos(ids: string[] | null): Promise<void> {
  try { definir({ avisos: await api().marcarLidos(ids) }); } catch (e) { falhou(e); }
}
