// Estado de projeto em JSON: resolver o nome, ler, montar a resposta num orçamento, gravar, e a linha do tempo.
// Sem Electron: roda no app, no script de linha de comando e, depois, no servidor MCP (ferramenta estado(projeto, orcamento)).
// Os imports levam .ts para o Node rodar este arquivo direto, sem build.
import { appendFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import { EstadoProjeto, PassoLinha, RegistroEntidades, type Afirmacao, type EntidadeRegistrada } from '../contrato/estado.ts';

export class ErroEstado extends Error {}
// O arquivo não existe: listar pula o projeto em vez de mostrar erro.
export class ErroAusente extends ErroEstado {}

export const pastaPadrao = (): string => join(homedir(), 'Bedrock');
export const ORCAMENTO_PADRAO = 2000;

// shortcut: estimativa de 3,5 caracteres por token, sem tokenizador; trocar se o orçamento passar a ser cobrado ao token.
export const tokens = (texto: string): number => Math.ceil(texto.length / 3.5);

const hojeISO = (): string => new Date().toISOString().slice(0, 10);

// "Colétivo de IA" e "coletivo-de-ia" viram "coletivo de ia".
export const normalizar = (s: string): string =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Um arquivo por entidade, sem subpastas: "coletivo-de-ia/growth" vira coletivo-de-ia-growth, o mesmo nome que o MCP e o Porteiro gravam.
export const nomeArquivo = (id: string): string =>
  id.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-|-$/g, '');

const arquivo = (pasta: string, parte: 'estado' | 'linha', id: string, ext: string): string => {
  if (id.split('/').some(s => s === '..' || s === '.' || s === '') || !nomeArquivo(id)) throw new ErroEstado(`id inválido: ${id}`);
  return join(pasta, '.bedrock', parte, nomeArquivo(id) + ext);
};

async function lerJson<T extends z.ZodType>(caminho: string, esquema: T): Promise<z.infer<T>> {
  let texto: string;
  try {
    texto = await readFile(caminho, 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') throw new ErroAusente(`não existe: ${caminho}`);
    throw e;
  }
  let bruto: unknown;
  try {
    bruto = JSON.parse(texto);
  } catch (e) {
    throw new ErroEstado(`JSON ilegível em ${caminho}: ${(e as Error).message}`);
  }
  const r = esquema.safeParse(bruto);
  if (!r.success) throw new ErroEstado(`formato inválido em ${caminho}:\n${z.prettifyError(r.error)}`);
  return r.data;
}

export const lerRegistro = (pasta: string): Promise<RegistroEntidades> =>
  lerJson(join(pasta, '.bedrock', 'entidades.json'), RegistroEntidades);

// Estado é de projeto (e de frente); nota e pessoa não entram, para "Nia" não colidir com uma pessoa chamada Nia.
const temEstado = (e: EntidadeRegistrada): boolean => e.tipo !== 'nota' && e.tipo !== 'pessoa';

export function resolver(registro: RegistroEntidades, nome: string): EntidadeRegistrada {
  const candidatas = Object.values(registro.entidades).filter(temEstado);
  const exata = candidatas.find(e => e.id === nome);
  if (exata) return exata;
  const alvo = normalizar(nome);
  const achadas = candidatas.filter(e =>
    [e.id, e.id.split('/').at(-1) ?? '', e.titulo, ...e.apelidos].some(n => normalizar(n) === alvo)
  );
  if (achadas.length === 1) return achadas[0]!;
  if (achadas.length > 1) throw new ErroEstado(`"${nome}" é ambíguo: ${achadas.map(e => e.id).join(', ')}`);
  throw new ErroEstado(`nenhum projeto se chama "${nome}"; veja os nomes com "listar"`);
}

export const lerEstado = async (pasta: string, id: string): Promise<EstadoProjeto> =>
  lerJson(arquivo(pasta, 'estado', id, '.json'), EstadoProjeto);

// O título curto de uma afirmação: o texto inteiro custa orçamento, e o modelo abre o resto com ler(id).
// Tira a data do começo ("2026-12-09: ", "Correção em 2026-12-09: "), fica com a primeira frase se ela tiver
// tamanho de título, senão corta em palavra inteira.
export function tituloCurto(texto: string, max = 110): string {
  const t = texto.replace(/\s+/g, ' ').trim().replace(/^(?:[\p{L} ]{0,20}em )?\d{4}-\d{2}-\d{2}[,:]?\s+/u, '');
  const frase = t.match(/^(.+?[.!?])(?:\s|$)/u)?.[1];
  if (frase && frase.length >= 30 && frase.length <= max) return frase;
  if (t.length <= max) return t;
  const corte = t.slice(0, max);
  return `${corte.slice(0, Math.max(corte.lastIndexOf(' '), 40)).replace(/[\s,;:.]+$/, '')}...`;
}

// Uma afirmação numa linha: o título, o id para abrir com ler() e a data; inferida sem confiança alta é marcada.
const linhaAfirmacao = (a: Afirmacao): string => {
  const marca = a.origem === 'inferido' && a.confianca !== 'alta' ? ', inferida' : '';
  return `- ${tituloCurto(a.texto)} [${a.id}, ${a.data}${marca}]`;
};

type Indice = { notas: { id: string; titulo: string }[]; fontes: { id: string; titulo: string }[]; prs: { id: string; titulo: string }[] };
// O que a resposta entregou, na forma do estado: listas cortadas (afirmações do mais novo para o mais velho), índice só com id e título, livre vazio se não coube.
export type EstadoEntregue = Omit<EstadoProjeto, 'resumo' | 'indice'> & { resumo: string; indice: Indice };

export interface RespostaEstado {
  texto: string;
  tokens: number;
  orcamento: number;
  // Partes com itens de fora, na ordem do container; vazio quando coube tudo.
  deFora: { parte: string; fora: number; total: number }[];
  estado: EstadoEntregue;
}

// Onde o resto do projeto está e desde quando contar o que mudou; o estado sozinho não sabe.
export interface Contexto {
  // Pasta das notas, relativa à pasta do Bedrock.
  caminho?: string;
  // Repositório de código (dono/nome).
  repo?: string;
  // AAAA-MM-DD: o que entrou ou deixou de valer a partir daí vai para "Mudou desde".
  desde?: string;
}

// O corpo da ferramenta estado(projeto, orcamento) do MCP: duas leituras de arquivo, nenhuma varredura.
export async function estado(
  projeto: string,
  opcoes: { orcamento?: number; pasta?: string; hoje?: string; desde?: string | undefined } = {}
): Promise<RespostaEstado> {
  const pasta = opcoes.pasta ?? pastaPadrao();
  const entidade = resolver(await lerRegistro(pasta), projeto);
  const lido = await lerEstado(pasta, entidade.id).catch((e: unknown) => {
    throw e instanceof ErroAusente ? new ErroEstado(`"${entidade.titulo}" (${entidade.id}) não tem estado gravado`) : e;
  });
  const repo = typeof entidade['repo'] === 'string' ? entidade['repo'] : undefined;
  const contexto: Contexto = {};
  if (opcoes.desde) contexto.desde = opcoes.desde;
  if (entidade.caminho) contexto.caminho = entidade.caminho.replace(/\\/g, '/').replace(/\/[^/]+\.md$/i, '');
  if (repo) contexto.repo = repo;
  return montar(lido, opcoes.orcamento ?? ORCAMENTO_PADRAO, opcoes.hoje ?? hojeISO(), contexto);
}

// O resumo vira a linha de "o que é": as primeiras frases até uns 400 caracteres.
const resumoCurto = (s: string, max = 400): string => {
  const t = s.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const frases = t.match(/[^.!?]+[.!?]+(?:\s|$)/gu) ?? [];
  let r = '';
  for (const f of frases) { if ((r + f).length > max) break; r += f; }
  return r.trim() || `${t.slice(0, max).replace(/\s+\S*$/, '')}...`;
};

const MUDOU_PRIMEIRO = 10;

export function montar(e: EstadoProjeto, orcamento: number, hoje: string = hojeISO(), contexto: Contexto = {}): RespostaEstado {
  // validaAte é o dia em que deixou de valer (o anotar e o Porteiro gravam o dia da troca): nesse dia já não vale.
  const vigente = (a: Afirmacao): boolean => a.validaAte === null || a.validaAte > hoje;
  const desde = contexto.desde;
  const recente = (a: Afirmacao): boolean => !!desde && a.data >= desde;
  // Do mais novo para o mais velho, estável entre afirmações do mesmo dia.
  const porData = (as: Afirmacao[]): Afirmacao[] => [...as].sort((a, b) => b.data.localeCompare(a.data));
  const recentes = (as: Afirmacao[]): Afirmacao[] => porData(as.filter(a => vigente(a) && !recente(a)));

  type Parte = { nome: string; rotulo: string; itens: { texto: string; aplicar: (s: EstadoEntregue) => void }[] };
  const parte = <T>(nome: string, titulo: string, itens: T[], texto: (i: T) => string, aplicar: (s: EstadoEntregue, i: T) => void, rotulo = nome): Parte => ({
    nome,
    rotulo,
    itens: itens.map((item, n) => ({ texto: (n === 0 ? `\n## ${titulo}\n` : '') + texto(item), aplicar: s => aplicar(s, item) }))
  });

  const cabeca = `# ${e.titulo}\n> ${resumoCurto(e.resumo)}\n${[e.etapa, `estado de ${e.atualizado}`].filter(Boolean).join(' · ')}`;
  const onde = [
    contexto.caminho && `- Notas: ${contexto.caminho}/`,
    contexto.repo && `- Código: ${contexto.repo} (o AGENTS.md do repositório diz como trabalhar nele)`,
    `- Texto inteiro de um item: ler("<id>"). O resto do projeto: escopo("${e.titulo}"); uma pergunta: buscar().`
  ].filter(Boolean).join('\n');
  const resumo = `\n## Onde está\n${onde}`;

  // O que mudou desde a última sessão: entrou, ou deixou de valer, a partir de "desde". Some das outras partes.
  type Mudanca = { a: Afirmacao; campo: 'agora' | 'decisoes' | 'emAberto'; saiu: boolean };
  const rotuloTipo = { agora: 'fato', decisoes: 'decisão', emAberto: 'em aberto' } as const;
  const mudancas: Mudanca[] = !desde ? [] : (['decisoes', 'emAberto', 'agora'] as const).flatMap(campo => e[campo].flatMap((a): Mudanca[] => {
    if (vigente(a) && recente(a)) return [{ a, campo, saiu: false }];
    // A anotação desmembrada pelo Porteiro não deixou de valer: virou as partes, que entram como novas.
    if (a.validaAte !== null && !a.desmembradaEm?.length && a.validaAte >= desde && a.validaAte <= hoje) return [{ a, campo, saiu: true }];
    return [];
  })).sort((x, y) => (y.saiu ? y.a.validaAte! : y.a.data).localeCompare(x.saiu ? x.a.validaAte! : x.a.data));
  const linhaMudanca = ({ a, campo, saiu }: Mudanca): string =>
    saiu ? `- Deixou de valer (${rotuloTipo[campo]}): ${tituloCurto(a.texto, 90)} [${a.id}, ${a.validaAte}]` : `- Novo (${rotuloTipo[campo]}): ${linhaAfirmacao(a).slice(2)}`;

  // Partes 1 a 5 do container: entregues sempre, ao menos o item mais recente de cada uma.
  const fixas = [
    parte('mudou', `Mudou desde ${desde}`, mudancas, linhaMudanca, (s, m) => { if (!m.saiu) s[m.campo].push(m.a); }, 'mudanças'),
    parte('decisões', 'Decidido', recentes(e.decisoes), linhaAfirmacao, (s, a) => s.decisoes.push(a)),
    parte('em aberto', 'Em aberto', recentes(e.emAberto), linhaAfirmacao, (s, a) => s.emAberto.push(a)),
    parte('agora', 'Fatos', recentes(e.agora), linhaAfirmacao, (s, a) => s.agora.push(a), 'fatos'),
    parte('ligado a', 'Ligado a', e.ligadoA, l => `- ${l.tipo} ${l.rotulo} (${l.para})${l.nuance ? ': ' + l.nuance : ''}`, (s, l) => s.ligadoA.push(l))
  ];
  // 6 e 7: o índice só como títulos, depois o livre, só no que sobrar.
  const extras = [
    ...(['notas', 'fontes', 'prs'] as const).map(chave =>
      parte(`índice: ${chave}`, chave === 'prs' ? 'PRs' : chave === 'notas' ? 'Notas' : 'Fontes', e.indice[chave], i => `- ${i.titulo}`, (s, i) =>
        s.indice[chave].push({ id: i.id, titulo: i.titulo }), chave
      )
    ),
    parte('livre', 'Livre', e.livre.trim() ? [e.livre.trim()] : [], t => t, s => { s.livre = e.livre; })
  ];
  const partes = [...fixas, ...extras];

  // Quantos itens de cada parte entram (sempre um prefixo dela) e o tamanho do texto em caracteres, contando as quebras.
  const conta = partes.map(() => 0);
  let chars = cabeca.length + 1 + resumo.length;
  const custo = (p: number): number => partes[p]!.itens[conta[p]!]!.texto.length + 1;
  const tomar = (p: number): void => { chars += custo(p); conta[p]!++; };
  const cabe = (p: number): boolean => Math.ceil((chars + custo(p)) / 3.5) <= orcamento;
  const restam = (p: number): boolean => conta[p]! < partes[p]!.itens.length;

  // O cabeçalho, o "onde está" e o item mais recente de cada parte 1 a 5 entram mesmo que estourem o orçamento.
  fixas.forEach((_, p) => { if (restam(p)) tomar(p); });
  const tomados: number[] = [];
  // O que mudou vem primeiro, até MUDOU_PRIMEIRO itens, para um dia de muita mudança não tomar o lugar do resto; depois entra no rodízio.
  while (restam(0) && cabe(0) && conta[0]! < MUDOU_PRIMEIRO) { tomar(0); tomados.push(0); }
  let ativas = fixas.map((_, p) => p).filter(restam);
  while (ativas.length) {
    ativas = ativas.filter(p => {
      if (!restam(p) || !cabe(p)) return false;
      tomar(p);
      tomados.push(p);
      return restam(p);
    });
  }
  // Índice e livre em ordem estrita: o primeiro que não cabe fecha o resto.
  for (let p = fixas.length; p < partes.length; p++) {
    while (restam(p) && cabe(p)) { tomar(p); tomados.push(p); }
    if (restam(p)) break;
  }

  const aviso = (piso = false): { texto: string; deFora: RespostaEstado['deFora'] } | null => {
    const fora = partes.map((pt, p) => ({ parte: pt.nome, rotulo: pt.rotulo, fora: pt.itens.length - conta[p]!, total: pt.itens.length })).filter(d => d.fora > 0);
    if (!fora.length) return null;
    const lista = fora.map(d => (d.total === 1 ? d.rotulo : `${d.rotulo} ${d.fora} de ${d.total}`)).join('; ');
    const motivo = piso ? `Orçamento de ${orcamento} tokens pequeno demais, veio só o mais recente de cada parte. Ficaram de fora` : 'Ficaram de fora';
    const deFora = fora.map(({ parte: nome, fora: f, total }) => ({ parte: nome, fora: f, total }));
    return { texto: `\n## Fora daqui\n${motivo}: ${lista}. Veja com escopo("${e.titulo}") ou peça o estado com orçamento maior.`, deFora };
  };

  // O aviso também conta: devolve os últimos itens tomados até ele caber.
  let fim = aviso();
  while (fim && tomados.length && Math.ceil((chars + 1 + fim.texto.length) / 3.5) > orcamento) {
    const p = tomados.pop()!;
    conta[p]!--;
    chars -= custo(p);
    fim = aviso();
  }
  if (fim && Math.ceil((chars + 1 + fim.texto.length) / 3.5) > orcamento) fim = aviso(true);

  const entregue: EstadoEntregue = {
    ...e, resumo: e.resumo, agora: [], decisoes: [], emAberto: [], ligadoA: [], indice: { notas: [], fontes: [], prs: [] }, livre: ''
  };
  const linhas = [cabeca, resumo];
  partes.forEach((pt, p) => pt.itens.slice(0, conta[p]).forEach(i => { i.aplicar(entregue); linhas.push(i.texto); }));
  if (fim) linhas.push(fim.texto);
  const texto = linhas.join('\n');
  return { texto, tokens: tokens(texto), orcamento, deFora: fim?.deFora ?? [], estado: entregue };
}

// Grava inteiro num temporário e troca pelo nome final: quem lê vê o arquivo velho ou o novo, nunca metade.
export async function gravarEstado(pasta: string, novo: z.input<typeof EstadoProjeto>): Promise<EstadoProjeto> {
  const r = EstadoProjeto.safeParse(novo);
  if (!r.success) throw new ErroEstado(`estado inválido:\n${z.prettifyError(r.error)}`);
  const destino = arquivo(pasta, 'estado', r.data.projeto, '.json');
  await mkdir(dirname(destino), { recursive: true });
  const tmp = `${destino}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, JSON.stringify(r.data, null, 2) + '\n', 'utf8');
  await rename(tmp, destino);
  return r.data;
}

export async function acrescentarPasso(pasta: string, id: string, passo: z.input<typeof PassoLinha>): Promise<PassoLinha> {
  const r = PassoLinha.safeParse(passo);
  if (!r.success) throw new ErroEstado(`passo inválido:\n${z.prettifyError(r.error)}`);
  const destino = arquivo(pasta, 'linha', id, '.jsonl');
  await mkdir(dirname(destino), { recursive: true });
  await appendFile(destino, JSON.stringify(r.data) + '\n', 'utf8');
  return r.data;
}

// Linhas que não se leem (gravação cortada, edição à mão) não derrubam a leitura: voltam numeradas em ilegiveis.
export async function lerLinha(pasta: string, id: string): Promise<{ passos: PassoLinha[]; ilegiveis: number[] }> {
  let texto: string;
  try {
    texto = await readFile(arquivo(pasta, 'linha', id, '.jsonl'), 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return { passos: [], ilegiveis: [] };
    throw e;
  }
  const passos: PassoLinha[] = [];
  const ilegiveis: number[] = [];
  texto.split('\n').forEach((l, i) => {
    if (!l.trim()) return;
    try {
      const r = PassoLinha.safeParse(JSON.parse(l));
      if (r.success) passos.push(r.data);
      else ilegiveis.push(i + 1);
    } catch {
      ilegiveis.push(i + 1);
    }
  });
  return { passos, ilegiveis };
}

export interface ItemLista { id: string; titulo: string; etapa?: string; atualizado?: string; erro?: string }

// listar só precisa da cabeça; validar o resto de 30 estados dobraria o tempo, e estado() valida tudo ao ler.
const Cabeca = EstadoProjeto.pick({ versao: true, projeto: true, titulo: true, etapa: true, atualizado: true });

// Os projetos do registro que têm estado gravado, com etapa e data; um estado ilegível vem com o erro, sem derrubar a lista.
export async function listar(pasta: string = pastaPadrao()): Promise<ItemLista[]> {
  const registro = await lerRegistro(pasta);
  const itens = await Promise.all(
    Object.values(registro.entidades).filter(temEstado).map(async (ent): Promise<ItemLista | null> => {
      try {
        const e = await lerJson(arquivo(pasta, 'estado', ent.id, '.json'), Cabeca);
        return { id: ent.id, titulo: e.titulo, ...(e.etapa ? { etapa: e.etapa } : {}), atualizado: e.atualizado };
      } catch (err) {
        if (err instanceof ErroAusente) return null;
        return { id: ent.id, titulo: ent.titulo, erro: (err as Error).message };
      }
    })
  );
  return itens.filter((i): i is ItemLista => i !== null).sort((a, b) => a.id.localeCompare(b.id));
}
