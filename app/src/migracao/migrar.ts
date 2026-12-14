// Migração do Obsidian para a pasta do Bedrock (design/armazenamento.md, "Migração do Obsidian").
// Lê a origem e nunca escreve nela. planejar() é o caminho único: o script e a importação do app partem dele.
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { EstadoProjeto, PassoLinha } from '../contrato/estado';
import { nomeArquivo } from '../estado/index';
import { tirarSegredos } from '../main/segredos';
import { extrairLacunas, type Lacuna } from './lacunas';
import { lerDono, type Dono } from './dono';
import { campo, comId, definirNomesDono, extrairEstado, extrairLinha, hash, idValido, lerRegistro, linksDoIndice, separar, slug, tituloH1, type LinhaRegistro } from './obsidian';

const MAX_ARQUIVOS = 20_000;
const MAX_BYTES = 2_000_000;
const ENTRADA = new Set(['+inbox', 'inbox', 'entrada']);
const QUEM_ESTADO = 'Obsidian';
export const MANIFESTO = '.bedrock/migracao.json';

type Convertida = 'estado' | 'linha' | 'indice' | 'registro';
export interface NotaPlano {
  id: string; origem: string; caminho: string; titulo: string; conteudo: string;
  arquivado: boolean; pai: string; criada: Date; mudou: Date; convertida?: Convertida;
}
export interface PastaPlano {
  id: string; origem: string; caminho: string; titulo: string; tipo: 'frente' | 'projeto'; filhos: string[];
  arquivado: boolean; apelidos?: string[]; escopo?: string; repo?: string;
}
export interface ItemRelatorio { caminho: string; motivo: string }
export interface Relatorio {
  origem: string; destino: string | null; ensaio: boolean; quando: string;
  notas: number; arquivadas: number; pastas: number; projetos: number;
  estados: number;
  afirmacoes: { agora: number; decisoes: number; emAberto: number; lidas: number; inferidas: number };
  indice: { doIndex: number; foraDoIndex: number; linksSemNota: number };
  // Datas, horários, condições e pendências da fonte que o estado gerado não traz (candidatos para o deck de revisão).
  lacunas: number;
  linha: { entidades: number; passos: number; semData: number };
  segredos: { arquivos: number; removidos: number };
  escrita: { novos: number; atualizados: number; iguais: number; conflitos: number };
  fora: ItemRelatorio[];
  avisos: ItemRelatorio[];
  conflitos: string[];
}
export interface Plano {
  notas: NotaPlano[]; convertidas: NotaPlano[]; pastas: PastaPlano[];
  raizFrentes: string[]; raizProjetos: string[]; entrada: string[];
  arquivos: Map<string, string>; lacunas: Lacuna[]; relatorio: Relatorio;
}

const ordem = (a: string, b: string): number => a.localeCompare(b, 'pt-BR', { numeric: true });
const sha = (t: string): string => createHash('sha256').update(t).digest('hex');
const base = (rel: string): string => rel.split('/').at(-1) ?? rel;
const pai = (rel: string): string => rel.split('/').slice(0, -1).join('/');

// Id derivado do caminho no destino: estável enquanto o arquivo não muda de lugar no Obsidian.
function idDoCaminho(rel: string, usados: Set<string>): string {
  let id = rel.replace(/\.md$/i, '').split('/').map(slug).join('/');
  if (id.length > 180) id = id.slice(0, 160).replace(/[/-]+$/, '') + '-' + hash(id, 8);
  let final = id, n = 2;
  while (usados.has(final)) final = id + '-' + n++;
  usados.add(final);
  return final;
}

// Onde cada coisa mora na pasta do Bedrock: o +Inbox e as notas soltas na raiz (ou em Projetos/) vão para a Entrada.
function destinoDe(rel: string, pasta = false): string {
  const partes = rel.split('/');
  if (partes.length === 1 && !pasta) return 'Entrada/' + rel;
  if (ENTRADA.has((partes[0] ?? '').toLowerCase())) return ['Entrada', ...partes.slice(1)].join('/');
  if (partes.length === 2 && /^projetos?$/i.test(partes[0] ?? '') && /\.md$/i.test(rel)) return 'Entrada/' + partes[0] + ' - ' + partes[1];
  return rel;
}

interface Arquivo { rel: string; bytes: number; criada: Date; mudou: Date; real?: string }

async function andar(raiz: string, fora: ItemRelatorio[]): Promise<{ arquivos: Arquivo[]; pastas: string[] }> {
  const arquivos: Arquivo[] = [], pastas: string[] = [];
  async function dir(abs: string, rel: string): Promise<boolean> {
    const itens = (await readdir(abs, { withFileTypes: true })).sort((a, b) => ordem(a.name, b.name));
    let tem = false;
    for (const it of itens) {
      const r = rel ? rel + '/' + it.name : it.name;
      if (it.name.startsWith('.')) { fora.push({ caminho: r, motivo: 'oculto (configuração do Obsidian, lixeira, git ou ferramenta)' }); continue; }
      if (it.name === 'node_modules') { fora.push({ caminho: r, motivo: 'dependências' }); continue; }
      if (it.isDirectory()) { if (await dir(join(abs, it.name), r)) tem = true; continue; }
      if (!it.isFile()) { fora.push({ caminho: r, motivo: 'nem arquivo nem pasta (atalho)' }); continue; }
      if (!/\.md$/i.test(it.name)) {
        const ext = /\.([^.]+)$/.exec(it.name)?.[1]?.toLowerCase() ?? 'sem extensão';
        fora.push({ caminho: r, motivo: 'não é nota (.' + ext + '): entra depois como fonte, se for o caso' });
        continue;
      }
      const info = await stat(join(abs, it.name));
      if (info.size > MAX_BYTES) { fora.push({ caminho: r, motivo: 'nota com mais de 2 MB' }); continue; }
      if (arquivos.length >= MAX_ARQUIVOS) { fora.push({ caminho: r, motivo: 'passou do limite de ' + MAX_ARQUIVOS + ' notas' }); continue; }
      arquivos.push({ rel: r, bytes: info.size, criada: info.birthtime, mudou: info.mtime });
      tem = true;
    }
    if (rel && tem) pastas.push(rel);
    else if (rel) fora.push({ caminho: rel + '/', motivo: 'pasta sem notas' });
    return tem;
  }
  await dir(raiz, '');
  return { arquivos, pastas };
}

function relatorioVazio(origem: string): Relatorio {
  return {
    origem, destino: null, ensaio: true, quando: new Date().toISOString(),
    notas: 0, arquivadas: 0, pastas: 0, projetos: 0, estados: 0,
    afirmacoes: { agora: 0, decisoes: 0, emAberto: 0, lidas: 0, inferidas: 0 },
    indice: { doIndex: 0, foraDoIndex: 0, linksSemNota: 0 }, lacunas: 0,
    linha: { entidades: 0, passos: 0, semData: 0 },
    segredos: { arquivos: 0, removidos: 0 },
    escrita: { novos: 0, atualizados: 0, iguais: 0, conflitos: 0 },
    fora: [], avisos: [], conflitos: []
  };
}

// Com prefixo, o vault inteiro entra numa pasta própria (vários vaults na mesma base sem colidir): os caminhos e os ids
// ganham o prefixo na frente, e a leitura usa o caminho real (`real`).
export async function planejar(origem: string, prefixo?: string, dono = lerDono()): Promise<Plano> {
  definirNomesDono([dono.nome, ...dono.nomes]);
  const raiz = resolve(origem);
  const rel = relatorioVazio(raiz);
  const lido = await andar(raiz, rel.fora);
  const arquivos = prefixo ? lido.arquivos.map(a => ({ ...a, real: a.rel, rel: prefixo + '/' + a.rel })) : lido.arquivos;
  const dirs = prefixo ? (arquivos.length ? [prefixo] : []).concat(lido.pastas.map(d => prefixo + '/' + d)) : lido.pastas;
  const semPrefixo = (r: string): string => (prefixo && r.startsWith(prefixo + '/') ? r.slice(prefixo.length + 1) : r);
  const hoje = new Date().toISOString().slice(0, 10);

  // 1. Ler as notas, já sem segredos.
  const lidas = new Map<string, { texto: string; arq: Arquivo }>();
  for (const arq of arquivos) {
    const { texto, removidos } = tirarSegredos(await readFile(join(raiz, arq.real ?? arq.rel), 'utf8'));
    if (removidos) { rel.segredos.arquivos++; rel.segredos.removidos += removidos; rel.avisos.push({ caminho: arq.rel, motivo: removidos + ' segredo(s) removido(s)' }); }
    lidas.set(arq.rel, { texto, arq });
  }
  const temEstado = new Set(arquivos.filter(a => base(a.rel) === 'ESTADO-ATUAL.md').map(a => pai(a.rel)));
  const registroRel = arquivos.find(a => /^sistema\/projetos\.md$/i.test(a.rel))?.rel;
  const registro = new Map<string, LinhaRegistro>();
  for (const r of registroRel ? lerRegistro(lidas.get(registroRel)?.texto ?? '') : []) registro.set(r.pasta.toLowerCase(), r);
  const arquivado = (r: string): boolean => /^arquivo(\/|$)/i.test(semPrefixo(r));

  const convertidaDe = (r: string): Convertida | undefined => {
    const b = base(r);
    if (r === registroRel) return 'registro';
    if (b === 'ESTADO-ATUAL.md') return 'estado';
    if (b === 'capturas.md') return 'linha';
    if (b === 'INDEX.md' && temEstado.has(pai(r))) return 'indice';
    return undefined;
  };

  // 2. Pastas: projeto pelo registro, pelo ESTADO-ATUAL ou por estar em Projetos/; o resto é frente.
  // Os slugs do registro são reservados antes: uma pasta qualquer com o mesmo nome não toma o id do projeto.
  const dirsMin = new Set(dirs.map(d => d.toLowerCase()));
  const usados = new Set<string>(['entrada', ...[...registro.values()].filter(r => dirsMin.has(r.pasta.toLowerCase())).map(r => r.slug)]);
  const pastaPorRel = new Map<string, PastaPlano>();
  const ehContainer = (d: string): boolean => /^projetos?$/i.test(d) || ENTRADA.has(d.toLowerCase());
  // O armazém renomeia a pasta cujo nome não bate (em slug) com o título: vale o apelido ou o título que bate, senão o nome da pasta.
  const tituloDaPasta = (d: string, nomes: (string | undefined)[]): string => nomes.find(t => t && slug(t) === slug(base(d))) ?? base(d);
  for (const d of [...dirs].sort(ordem)) {
    if (ehContainer(d) || ENTRADA.has((d.split('/')[0] ?? '').toLowerCase())) continue;
    const reg = registro.get(d.toLowerCase());
    const projeto = !!reg || temEstado.has(d) || /^projetos?\/[^/]+$/i.test(d);
    const id = reg ? reg.slug : idDoCaminho(d, usados);
    const estadoMd = lidas.get(d + '/ESTADO-ATUAL.md')?.texto;
    const h1 = estadoMd ? tituloH1(separar(estadoMd).corpo)?.replace(/estado[\s-]*atual/i, '').replace(/^[\s:\u2013\u2014-]+|[\s:\u2013\u2014-]+$/g, '') : undefined;
    pastaPorRel.set(d, {
      id, origem: d, caminho: destinoDe(d, true), titulo: tituloDaPasta(d, [...(reg?.apelidos ?? []), h1]), tipo: projeto ? 'projeto' : 'frente', filhos: [], arquivado: arquivado(d),
      ...(reg ? { apelidos: reg.apelidos, ...(reg.escopo ? { escopo: reg.escopo } : {}), ...(reg.repo ? { repo: reg.repo } : {}) } : {})
    });
  }
  for (const r of registro.values()) if (!pastaPorRel.has(r.pasta) && ![...pastaPorRel.keys()].some(k => k.toLowerCase() === r.pasta.toLowerCase()))
    rel.avisos.push({ caminho: registroRel ?? '', motivo: 'projeto ' + r.slug + ' aponta para ' + r.pasta + ', que não existe ou está vazia' });
  const idDaPasta = (d: string): string => (d === '' || ehContainer(d) || ENTRADA.has((d.split('/')[0] ?? '').toLowerCase()) ? 'entrada' : pastaPorRel.get(d)?.id ?? 'entrada');

  // 3. Notas, com o id estável no frontmatter.
  const notas: NotaPlano[] = [], convertidas: NotaPlano[] = [];
  const caminhosUsados = new Set<string>();
  for (const arq of arquivos) {
    const { texto } = lidas.get(arq.rel) ?? { texto: '' };
    const conv = convertidaDe(arq.rel);
    let caminho = destinoDe(arq.rel), n = 2;
    while (caminhosUsados.has(caminho.toLowerCase())) caminho = destinoDe(arq.rel).replace(/\.md$/i, '') + ' ' + n++ + '.md';
    caminhosUsados.add(caminho.toLowerCase());
    const doFm = campo(separar(texto).fm, 'id');
    const id = !prefixo && doFm && idValido(doFm) && !usados.has(doFm) ? (usados.add(doFm), doFm) : idDoCaminho(caminho, usados);
    const arq2 = arquivado(arq.rel);
    const nota: NotaPlano = {
      id, origem: arq.rel, caminho, titulo: base(arq.rel).replace(/\.md$/i, ''), conteudo: comId(texto, id, arq2),
      arquivado: arq2, pai: idDaPasta(pai(arq.rel)), criada: arq.criada, mudou: arq.mudou, ...(conv ? { convertida: conv } : {})
    };
    (conv ? convertidas : notas).push(nota);
    if (!conv) { rel.notas++; if (arq2) rel.arquivadas++; }
  }

  // 4. Árvore: filhos na ordem do disco, pastas antes das notas como no Explorador.
  const entrada: string[] = [];
  const filhoDe = (d: string, id: string): void => {
    const p = idDaPasta(d);
    if (p === 'entrada') entrada.push(id); else pastaPorRel.get(d)?.filhos.push(id);
  };
  const raizFrentes: string[] = [], raizProjetos: string[] = [];
  for (const p of [...pastaPorRel.values()].sort((a, b) => ordem(a.origem, b.origem))) {
    const d = pai(p.origem);
    if (d === '') raizFrentes.push(p.id);
    else if (ehContainer(d)) (/^projetos?$/i.test(d) ? raizProjetos : entrada).push(p.id);
    else filhoDe(d, p.id);
  }
  for (const n of notas) filhoDe(pai(n.origem), n.id);
  rel.pastas = pastaPorRel.size;
  rel.projetos = [...pastaPorRel.values()].filter(p => p.tipo === 'projeto').length;

  const arquivosSaida = new Map<string, string>();
  for (const n of notas) arquivosSaida.set(n.caminho, n.conteudo);

  // 5. ESTADO-ATUAL vira estado/<id>.json, com o INDEX da mesma pasta como índice.
  const lacunas: Lacuna[] = [];
  const notaPorAlvo = new Map<string, NotaPlano>();
  for (const n of notas) {
    notaPorAlvo.set(n.origem.replace(/\.md$/i, '').toLowerCase(), n);
    const b = n.titulo.toLowerCase();
    if (!notaPorAlvo.has('#' + b)) notaPorAlvo.set('#' + b, n);
  }
  const resolver = (alvo: string, dir: string): NotaPlano | undefined => {
    const a = alvo.replace(/\.md$/i, '').toLowerCase();
    return notaPorAlvo.get(a) ?? notaPorAlvo.get((dir + '/' + a).toLowerCase()) ?? notaPorAlvo.get('#' + (a.split('/').at(-1) ?? a));
  };
  for (const c of convertidas.filter(c => c.convertida === 'estado')) {
    const dir = pai(c.origem);
    const p = pastaPorRel.get(dir);
    if (!p) continue;
    const fm = separar(c.conteudo).fm;
    const { estado, avisos } = extrairEstado(lidas.get(c.origem)?.texto ?? '', {
      projeto: p.id, titulo: p.titulo, apelidos: p.apelidos ?? [], escopo: p.escopo, caminho: c.origem,
      atualizadoPadrao: [c.mudou.toISOString().slice(0, 10), hoje].sort()[0] ?? hoje, quemDisse: QUEM_ESTADO
    });
    for (const a of avisos) rel.avisos.push({ caminho: c.origem, motivo: a });
    if (!campo(fm, 'atualizado')) rel.avisos.push({ caminho: c.origem, motivo: 'sem "atualizado" no frontmatter: usei a data do arquivo' });

    // Índice: os links do INDEX.md, com a descrição, e depois as notas da pasta que o INDEX não cita.
    const notasIndice: { id: string; titulo: string; caminho: string; facetas: Record<string, string[]>; atualizado?: string }[] = [];
    const ja = new Set<string>();
    const item = (n: NotaPlano, titulo: string): void => {
      if (ja.has(n.id)) return;
      ja.add(n.id);
      const at = campo(separar(n.conteudo).fm, 'atualizado');
      notasIndice.push({ id: n.id, titulo: titulo.slice(0, 300), caminho: n.caminho, facetas: {}, ...(at && /^\d{4}-\d{2}-\d{2}$/.test(at) ? { atualizado: at } : {}) });
    };
    const index = convertidas.find(x => x.convertida === 'indice' && pai(x.origem) === dir);
    for (const l of index ? linksDoIndice(index.conteudo) : []) {
      if (/(^|\/)(ESTADO-ATUAL|capturas|INDEX)$/i.test(l.alvo) && !resolver(l.alvo, dir)) continue;
      const n = resolver(l.alvo, dir);
      if (!n) { rel.indice.linksSemNota++; rel.avisos.push({ caminho: index?.origem ?? dir, motivo: 'link do índice sem nota: [[' + l.alvo + ']]' }); continue; }
      if (!ja.has(n.id)) rel.indice.doIndex++;
      item(n, l.descricao ? n.titulo + ': ' + l.descricao : n.titulo);
    }
    // Da pasta e das subpastas, menos as que são projeto à parte (têm ESTADO-ATUAL próprio).
    const dentro = (r: string): boolean => {
      for (let d = pai(r); d.length > dir.length; d = pai(d)) if (temEstado.has(d)) return false;
      return pai(r) === dir || r.startsWith(dir + '/');
    };
    for (const n of notas) if (dentro(n.origem) && !ja.has(n.id)) { rel.indice.foraDoIndex++; item(n, n.titulo); }
    estado.indice = { notas: notasIndice, fontes: [], prs: [] };

    const ok = EstadoProjeto.safeParse(estado);
    if (!ok.success) { rel.avisos.push({ caminho: c.origem, motivo: 'estado inválido, ficou de fora: ' + ok.error.issues.map(i => i.path.join('.') + ' ' + i.message).join('; ') }); continue; }
    const e = ok.data;
    // O que as notas da pasta (e o próprio ESTADO-ATUAL) dizem em data, horário, condição ou pendência e as afirmações não têm.
    const fontes = [{ caminho: c.origem, md: lidas.get(c.origem)?.texto ?? '' }, ...notas.filter(n => dentro(n.origem)).map(n => ({ caminho: n.caminho, md: lidas.get(n.origem)?.texto ?? '' }))];
    const achadas = extrairLacunas(e.projeto, fontes, { claims: [...e.agora, ...e.decisoes, ...e.emAberto], resumo: e.resumo });
    lacunas.push(...achadas.lacunas);
    if (achadas.cortado) rel.avisos.push({ caminho: c.origem, motivo: 'muitos candidatos a revisar neste projeto: ficaram os primeiros ' + achadas.lacunas.length });
    rel.estados++;
    rel.afirmacoes.agora += e.agora.length; rel.afirmacoes.decisoes += e.decisoes.length; rel.afirmacoes.emAberto += e.emAberto.length;
    for (const a of [...e.agora, ...e.decisoes, ...e.emAberto]) if (a.origem === 'lido') rel.afirmacoes.lidas++; else rel.afirmacoes.inferidas++;
    arquivosSaida.set('.bedrock/estado/' + nomeArquivo(e.projeto) + '.json', JSON.stringify(e, null, 2) + '\n');
  }

  // 6. capturas.md vira linha/<id>.jsonl, um passo por item datado.
  for (const c of convertidas.filter(c => c.convertida === 'linha')) {
    const id = idDaPasta(pai(c.origem));
    const { passos, semData } = extrairLinha(lidas.get(c.origem)?.texto ?? '', c.origem, dono.nome);
    const validos = passos.filter(p => PassoLinha.safeParse(p).success);
    rel.linha.semData += semData;
    if (semData) rel.avisos.push({ caminho: c.origem, motivo: semData + ' linha(s) sem data ficaram fora da linha do tempo' });
    if (!validos.length) continue;
    const chave = '.bedrock/linha/' + nomeArquivo(id) + '.jsonl';
    arquivosSaida.set(chave, (arquivosSaida.get(chave) ?? '') + validos.map(p => JSON.stringify(p)).join('\n') + '\n');
    rel.linha.entidades++;
    rel.linha.passos += validos.length;
  }
  for (const c of convertidas.filter(c => c.convertida === 'indice' && !temEstado.has(pai(c.origem))))
    rel.fora.push({ caminho: c.origem, motivo: 'INDEX sem ESTADO-ATUAL na pasta' });

  // 7. O registro de entidades.
  // Segue o Registro do armazém (contrato/base.ts): datas obrigatórias; pasta vai da nota mais antiga à mais nova de dentro.
  const datas = (lista: Arquivo[]): { criadaEm: string; mudouEm: string } => {
    const c = lista.map(a => a.criada.getTime()), m = lista.map(a => a.mudou.getTime());
    return { criadaEm: new Date(c.length ? Math.min(...c) : 0).toISOString(), mudouEm: new Date(m.length ? Math.max(...m) : 0).toISOString() };
  };
  const vigencia = (x: boolean): object => (x ? { facetas: { vigencia: ['arquivado'] } } : {});
  const entidades: Record<string, Record<string, unknown>> = {};
  for (const p of pastaPorRel.values()) entidades[p.id] = {
    id: p.id, tipo: p.tipo, titulo: p.titulo, caminho: p.caminho, filhos: p.filhos, itens: [],
    ...(p.apelidos?.length ? { apelidos: p.apelidos } : {}), ...(p.escopo ? { escopo: p.escopo.slice(0, 4000) } : {}), ...(p.repo ? { repo: p.repo.slice(0, 200) } : {}),
    ...vigencia(p.arquivado), ...datas(arquivos.filter(a => a.rel.startsWith(p.origem + '/')))
  };
  // O nome do arquivo vai em `arquivo`: sem ele o armazém renomearia a nota para o slug do título.
  for (const n of notas) entidades[n.id] = {
    id: n.id, tipo: 'nota', titulo: n.titulo.slice(0, 200) || 'sem nome', arquivo: (n.caminho.split('/').at(-1) ?? n.caminho).slice(0, 200),
    caminho: n.caminho, filhos: [], itens: [], ...vigencia(n.arquivado), criadaEm: n.criada.toISOString(), mudouEm: n.mudou.toISOString()
  };
  const naEntrada = new Set(entrada);
  const doVault = arquivos.filter(a => naEntrada.has(notas.find(n => n.origem === a.rel)?.id ?? ''));
  // A Entrada como o armazém a cria (comEntrada), com as datas das notas que caem nela.
  entidades.entrada = {
    id: 'entrada', tipo: 'frente', icone: 'entrada', cor: 'azul', titulo: 'Entrada',
    frase: 'O que chegou sem lugar. O agente propõe onde cada coisa mora, e você confirma.',
    caminho: 'Entrada', filhos: entrada, itens: [], ...datas(doVault.length ? doVault : arquivos)
  };
  arquivosSaida.set('.bedrock/entidades.json', JSON.stringify({ versao: 1, raizFrentes, raizProjetos, entidades }, null, 2) + '\n');

  for (const c of convertidas) rel.avisos.push({ caminho: c.origem, motivo: 'convertido (' + c.convertida + '), não copiado como nota' });
  rel.lacunas = lacunas.length;
  return { notas, convertidas, pastas: [...pastaPorRel.values()], raizFrentes, raizProjetos, entrada, arquivos: arquivosSaida, lacunas, relatorio: rel };
}

// ---------- escrita idempotente ----------

const uniao = (a: unknown, b: string[]): string[] => [...new Set([...(Array.isArray(a) ? (a as string[]) : []), ...b])];

// O que já está no destino ganha do que chega, exceto os campos que a migração é dona; filhos e raízes se somam.
function juntarEntidades(existente: string, novo: string): string {
  const e = JSON.parse(existente) as { raizFrentes?: unknown; raizProjetos?: unknown; entidades?: Record<string, Record<string, unknown>> };
  const n = JSON.parse(novo) as { versao: 1; raizFrentes: string[]; raizProjetos: string[]; entidades: Record<string, Record<string, unknown>> };
  const ent = { ...e.entidades };
  for (const [id, x] of Object.entries(n.entidades)) {
    const antes = ent[id];
    // Cor, ícone e frase que o app já tem ficam; criadaEm é a mais antiga, mudouEm a mais nova.
    ent[id] = {
      ...x, ...antes, ...Object.fromEntries(['tipo', 'titulo', 'caminho', 'apelidos', 'escopo', 'repo', 'arquivo'].filter(k => k in x).map(k => [k, x[k]])),
      filhos: uniao(antes?.filhos, x.filhos as string[]),
      ...(x.facetas || antes?.facetas ? { facetas: { ...(x.facetas as object), ...(antes?.facetas as object) } } : {}),
      ...(antes ? { criadaEm: [String(antes.criadaEm ?? x.criadaEm), String(x.criadaEm)].sort()[0], mudouEm: [String(antes.mudouEm ?? x.mudouEm), String(x.mudouEm)].sort()[1] } : {})
    };
  }
  return JSON.stringify({ ...e, versao: 1, raizFrentes: uniao(e.raizFrentes, n.raizFrentes), raizProjetos: uniao(e.raizProjetos, n.raizProjetos), entidades: ent }, null, 2) + '\n';
}

// Linha do tempo só cresce: entra o passo que ainda não está lá (mesma data e texto).
function juntarLinha(existente: string, novo: string): string {
  const chave = (l: string): string => { try { const p = JSON.parse(l) as { data?: string; texto?: string }; return p.data + '\n' + p.texto; } catch { return l; } };
  const tem = new Set(existente.split('\n').filter(Boolean).map(chave));
  const faltam = novo.split('\n').filter(l => l && !tem.has(chave(l)));
  return faltam.length ? existente.replace(/\n?$/, '\n') + faltam.join('\n') + '\n' : existente;
}

async function lerOuNada(f: string): Promise<string | null> {
  try { return await readFile(f, 'utf8'); } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null; throw e; }
}

async function gravar(f: string, conteudo: string): Promise<void> {
  await mkdir(dirname(f), { recursive: true });
  const tmp = f + '.migrando';
  await writeFile(tmp, conteudo, 'utf8');
  await rename(tmp, f);
}

export function dentroDe(filho: string, pai: string): boolean {
  const norm = (p: string): string => (process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p));
  const f = norm(filho), p = norm(pai);
  return f === p || f.startsWith(p.endsWith(sep) ? p : p + sep);
}

export interface Opcoes { origem: string; destino?: string | undefined; ensaio?: boolean | undefined; prefixo?: string | undefined; dono?: Dono | undefined }

// Cada vault importado com prefixo tem o seu manifesto: a idempotência e a trava de reimportar valem por vault.
export const manifestoDe = (prefixo?: string): string => (prefixo ? '.bedrock/migracao/' + slug(prefixo) + '.json' : MANIFESTO);

// Onde ficam os candidatos de revisão deste vault (lidos por mcp/motor.mjs, revisar).
export const lacunasDe = (prefixo?: string): string => '.bedrock/lacunas/' + (prefixo ? slug(prefixo) : 'raiz') + '.json';

// Planeja e, fora do ensaio, grava. Arquivo que mudou no destino desde a última migração não é sobrescrito: vira conflito.
export async function migrar(op: Opcoes): Promise<Relatorio> {
  if (!op.destino && !op.ensaio) throw new Error('sem destino: diga a pasta do Bedrock ou rode em ensaio');
  if (op.destino && dentroDe(op.destino, op.origem)) throw new Error('o destino fica dentro da origem: a origem é só leitura');
  const plano = await planejar(op.origem, op.prefixo, op.dono);
  const rel = plano.relatorio;
  rel.ensaio = !!op.ensaio;
  rel.destino = op.destino ? resolve(op.destino) : null;
  if (!op.destino) { rel.escrita.novos = plano.arquivos.size; return rel; }

  const manPath = join(op.destino, manifestoDe(op.prefixo));
  const manTexto = await lerOuNada(manPath);
  const manifesto: Record<string, string> = manTexto ? ((JSON.parse(manTexto) as { arquivos?: Record<string, string> }).arquivos ?? {}) : {};
  for (const [cam, novo] of plano.arquivos) {
    const f = join(op.destino, ...cam.split('/'));
    const antes = await lerOuNada(f);
    let final = novo;
    if (antes !== null && cam.endsWith('.jsonl')) final = juntarLinha(antes, novo);
    else if (antes !== null && cam === '.bedrock/entidades.json') final = juntarEntidades(antes, novo);
    else if (antes !== null && antes !== novo && manifesto[cam] !== sha(antes)) {
      rel.escrita.conflitos++;
      rel.conflitos.push(cam);
      continue;
    }
    if (antes === final) { rel.escrita.iguais++; manifesto[cam] = sha(final); continue; }
    if (antes === null) rel.escrita.novos++; else rel.escrita.atualizados++;
    if (!op.ensaio) await gravar(f, final);
    manifesto[cam] = sha(final);
  }
  // Os candidatos ficam à parte do manifesto (a base não os trata como nota): o deck de revisão do MCP os lê e guarda as respostas noutro arquivo.
  if (!op.ensaio && (plano.lacunas.length || await lerOuNada(join(op.destino, lacunasDe(op.prefixo))) !== null))
    await gravar(join(op.destino, lacunasDe(op.prefixo)), JSON.stringify({ versao: 1, origem: rel.origem, ...(op.prefixo ? { prefixo: op.prefixo } : {}), candidatos: plano.lacunas }, null, 2) + '\n');
  // O prefixo fica no manifesto: a migração guiada (mcp/migracao.mjs) acha o mesmo vault pela origem e volta à mesma frente
  // em vez de abrir "<nome> (Obsidian)" ao lado, venha a importação anterior do script, do app ou do agente.
  if (!op.ensaio) await gravar(manPath, JSON.stringify({ versao: 1, origem: rel.origem, ...(op.prefixo ? { prefixo: op.prefixo } : {}), quando: rel.quando, arquivos: manifesto, relatorio: { ...rel, fora: rel.fora.length, avisos: rel.avisos.length } }, null, 2) + '\n');
  return rel;
}

export function resumir(r: Relatorio): string {
  const porMotivo = new Map<string, number>();
  for (const f of r.fora) { const m = f.motivo.replace(/\(\.[^)]+\)/, '(anexo)'); porMotivo.set(m, (porMotivo.get(m) ?? 0) + 1); }
  const a = r.afirmacoes;
  return [
    (r.ensaio ? 'Ensaio (nada gravado)' : 'Migração') + ' de ' + r.origem + (r.destino ? ' para ' + r.destino : ''),
    `Notas: ${r.notas} (${r.arquivadas} arquivadas) em ${r.pastas} pastas, ${r.projetos} projetos.`,
    `Estados: ${r.estados}, com ${a.agora} em agora, ${a.decisoes} decisões e ${a.emAberto} em aberto (${a.lidas} lidas, ${a.inferidas} inferidas).`,
    `A revisar: ${r.lacunas} datas, horários, condições ou pendências da fonte que o estado não traz${r.lacunas ? ' (o deck de revisão os mostra depois de importar)' : ''}.`,
    `Índice: ${r.indice.doIndex} notas do INDEX, ${r.indice.foraDoIndex} da pasta fora do INDEX, ${r.indice.linksSemNota} links sem nota.`,
    `Linha do tempo: ${r.linha.passos} passos em ${r.linha.entidades} entidades; ${r.linha.semData} linhas sem data ficaram de fora.`,
    `Segredos: ${r.segredos.removidos} removidos em ${r.segredos.arquivos} notas.`,
    `Escrita: ${r.escrita.novos} novos, ${r.escrita.atualizados} atualizados, ${r.escrita.iguais} iguais, ${r.escrita.conflitos} conflitos (mudaram no destino e ficaram como estavam).`,
    ...r.conflitos.map(c => '  conflito: ' + c),
    `Fora (${r.fora.length}):`,
    ...[...porMotivo].sort((x, y) => y[1] - x[1]).map(([m, n]) => `  ${n} x ${m}`)
  ].join('\n');
}
