// O mapeamento entre a base e a pasta do Bedrock, sem tocar no disco (design/armazenamento.md, "A pasta").
// Frentes e projetos são pastas, notas e pessoas são .md com id no frontmatter; a pasta segue a casa de cada entidade.
// Caminhos são relativos à pasta do Bedrock, separados por /.
import { createHash } from 'node:crypto';
import { HUE, type Base, type Cor, type Entidade } from '@contrato/base';

export type Caminhos = Record<string, string>;
export const ENTRADA = 'Entrada';
export const PROJETOS = 'Projetos';
// Lugares que não são entidade: a raiz da pasta e a pasta Projetos.
const RAIZ = '#raiz', RAIZ_PROJETOS = '#projetos';

const ID = /^[a-z0-9][a-z0-9/_.-]*$/;
export const ehArquivo = (e: Entidade): boolean => e.tipo === 'nota' || e.tipo === 'pessoa';
export const pai = (c: string): string => c.includes('/') ? c.slice(0, c.lastIndexOf('/')) : '';
export const nomeDe = (c: string): string => c.slice(c.lastIndexOf('/') + 1);
const profundidade = (c: string): number => c.split('/').length;
const juntar = (dir: string, nome: string): string => dir ? dir + '/' + nome : nome;
const chave = (c: string): string => c.toLowerCase();

export const slug = (t: string): string =>
  t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'sem-nome';

// Nome que o Windows aceita: sem os caracteres proibidos, sem ponto no começo (a varredura ignora) nem no fim.
export function nomeSeguro(t: string): string {
  const n = t.replace(/[<>:"/\\|?*\p{Cc}]/gu, '-').replace(/^[. ]+|[. ]+$/g, '').trim().slice(0, 120) || 'sem-nome';
  return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(n) ? n + '_' : n;
}

const semMd = (n: string): string => n.replace(/\.md$/i, '');
// "nome 2" e "nome" são o mesmo nome desejado.
const semSufixo = (n: string): string => n.replace(/ \d+$/, '');

export function comSufixo(nome: string, n: number, arquivo: boolean): string {
  return arquivo ? semMd(nome) + ' ' + n + '.md' : nome + ' ' + n;
}

// ---------- frontmatter ----------

// Tira a linha `id:` do frontmatter; se ela era a única, tira o bloco inteiro. O resto do arquivo fica como está.
export function separarId(texto: string): { id?: string; conteudo: string } {
  const linhas = texto.split('\n');
  if (linhas[0]?.replace(/\r$/, '') !== '---') return { conteudo: texto };
  const fim = linhas.findIndex((l, i) => i > 0 && l.replace(/\r$/, '').trimEnd() === '---');
  if (fim < 0) return { conteudo: texto };
  const j = linhas.findIndex((l, i) => i > 0 && i < fim && l.startsWith('id:'));
  if (j < 0) return { conteudo: texto };
  const id = (linhas[j] ?? '').replace(/\r$/, '').slice(3).trim().replace(/^(['"])(.*)\1$/, '$2');
  const resto = fim === 2 ? linhas.slice(fim + 1) : linhas.filter((_l, i) => i !== j);
  return { ...(ID.test(id) && id.length <= 200 ? { id } : {}), conteudo: resto.join('\n') };
}

// O texto do arquivo: o conteúdo com `id: <id>` no frontmatter (o que já existir lá é mantido).
export function comId(conteudo: string, id: string): string {
  const linhas = conteudo.split('\n');
  const fim = linhas[0]?.replace(/\r$/, '') === '---' ? linhas.findIndex((l, i) => i > 0 && l.replace(/\r$/, '').trimEnd() === '---') : -1;
  if (fim < 0) return '---\nid: ' + id + '\n---\n' + conteudo;
  const cr = linhas[0]?.endsWith('\r') ? '\r' : '';
  const sem = linhas.filter((l, i) => !(i > 0 && i < fim && l.startsWith('id:')));
  return [sem[0], 'id: ' + id + cr, ...sem.slice(1)].join('\n');
}

// ---------- onde cada entidade mora ----------

// A casa de cada entidade: o id da entidade em cuja pasta ela fica, ou a raiz, ou Projetos.
// Ordem: a casa explícita, as raízes, o primeiro pai que a lista (percorrendo das raízes). Sem pai, a nota vai para a Entrada.
export function casas(b: Base): Map<string, string> {
  const listadaPor = new Map<string, string>();
  const vistos = new Set<string>();
  const descer = (id: string): void => {
    if (vistos.has(id)) return;
    vistos.add(id);
    for (const f of b.entidades[id]?.filhos ?? []) { if (!listadaPor.has(f)) listadaPor.set(f, id); descer(f); }
  };
  for (const r of ['entrada', ...b.raizFrentes, ...b.raizProjetos]) descer(r);
  for (const e of Object.values(b.entidades)) for (const f of e.filhos) if (!listadaPor.has(f)) listadaPor.set(f, e.id);

  const casa = new Map<string, string>();
  for (const e of Object.values(b.entidades)) {
    let c: string;
    if (e.id === 'entrada') c = RAIZ;
    else if (e.casa === 'projetos') c = RAIZ_PROJETOS;
    else if (e.casa && e.casa !== e.id && b.entidades[e.casa]) c = e.casa;
    else if (b.raizProjetos.includes(e.id)) c = RAIZ_PROJETOS;
    else if (b.raizFrentes.includes(e.id)) c = RAIZ;
    else c = listadaPor.get(e.id) ?? (ehArquivo(e) ? 'entrada' : RAIZ);
    casa.set(e.id, c);
  }
  // Uma casa explícita pode apontar para um descendente: o ciclo vai para a raiz (ou a Entrada, se for nota).
  for (const id of casa.keys()) {
    const caminho = new Set<string>();
    let at: string | undefined = id;
    while (at && b.entidades[at] && !caminho.has(at)) { caminho.add(at); at = casa.get(at); }
    if (at && caminho.has(at)) {
      const e = b.entidades[at];
      casa.set(at, e && ehArquivo(e) ? 'entrada' : RAIZ);
    }
  }
  return casa;
}

// O caminho desejado de cada entidade. `antes` (os caminhos atuais) decide empates: quem já está num nome fica com ele,
// e uma pasta renomeada pelo Explorador (nome que ainda bate com o título) não volta para o nome gerado.
export function layout(b: Base, antes: Caminhos): Caminhos {
  const casa = casas(b);
  const saida: Caminhos = {};
  const usados = new Map<string, Set<string>>([['', new Set([chave(PROJETOS), '.bedrock'])]]);
  const dirDe = (c: string): string | undefined => {
    if (c === RAIZ) return '';
    if (c === RAIZ_PROJETOS) return PROJETOS;
    const cam = saida[c], e = b.entidades[c];
    if (cam === undefined || !e) return undefined;
    return ehArquivo(e) ? pai(cam) : cam;
  };
  const nomeDesejado = (e: Entidade): string => {
    if (e.id === 'entrada') return ENTRADA;
    if (ehArquivo(e)) return nomeSeguro(semMd(e.arquivo ?? slug(e.titulo))) + '.md';
    const velho = antes[e.id];
    if (velho && slug(semSufixo(nomeDe(velho))) === slug(e.titulo)) return nomeDe(velho);
    return nomeSeguro(slug(e.titulo));
  };

  let faltam = [...casa.keys()];
  while (faltam.length) {
    const prontas: [string, string][] = [];
    const resto: string[] = [];
    for (const id of faltam) {
      const d = dirDe(casa.get(id) ?? RAIZ);
      if (d === undefined) resto.push(id); else prontas.push([id, d]);
    }
    // Sem progresso só se a casa nunca resolve; casas() já quebrou os ciclos, mas por garantia vai para a raiz.
    if (!prontas.length) { for (const id of resto) casa.set(id, RAIZ); continue; }
    // Quem já mora no nome desejado escolhe primeiro; o resto em ordem de id, para o resultado não depender da ordem.
    const nomes = prontas.map(([id, d]) => {
      const e = b.entidades[id] as Entidade;
      const nome = nomeDesejado(e);
      return { id, d, nome, arquivo: ehArquivo(e), fica: antes[id] === juntar(d, nome) };
    }).sort((x, y) => Number(y.id === 'entrada') - Number(x.id === 'entrada') || Number(y.fica) - Number(x.fica) || (x.id < y.id ? -1 : 1));
    for (const x of nomes) {
      const u = usados.get(x.d) ?? new Set<string>();
      usados.set(x.d, u);
      let nome = x.nome;
      // O nome com sufixo que a entidade já tem vale também (não troca "x 2" por "x 3").
      const velho = antes[x.id];
      if (u.has(chave(nome)) && velho && pai(velho) === x.d && semSufixo(semMd(nomeDe(velho))) === semMd(nome) && !u.has(chave(nomeDe(velho)))) nome = nomeDe(velho);
      for (let n = 2; u.has(chave(nome)); n++) nome = comSufixo(x.nome, n, x.arquivo);
      u.add(chave(nome));
      saida[x.id] = juntar(x.d, nome);
    }
    faltam = resto;
  }
  return saida;
}

// ---------- o que mudou na pasta ----------

export interface ArquivoVisto { caminho: string; id?: string | undefined; conteudo?: string | undefined; mudouEm: string; criadoEm: string }
export interface Varredura { pastas: string[]; arquivos: ArquivoVisto[] }
export interface Reconciliacao {
  // A base com o texto das notas lido do disco, sem contar como mudança (só na abertura).
  hidratada: Base | null;
  entidades: Record<string, Entidade | null>;
  raizFrentes?: string[];
  raizProjetos?: string[];
  caminhos: Caminhos;
  // Arquivos que precisam ganhar (ou trocar) o id no frontmatter.
  ids: { caminho: string; id: string }[];
}

const CORES = Object.keys(HUE) as Cor[];

export function novoId(partes: string[], usados: Set<string>): string {
  let id = partes.map(slug).join('/');
  if (id.length > 180) id = id.slice(0, 160).replace(/[/-]+$/, '') + '-' + createHash('sha1').update(id).digest('hex').slice(0, 8);
  let final = id;
  for (let n = 2; usados.has(final); n++) final = id + '-' + n;
  usados.add(final);
  return final;
}

// Compara a base (e os caminhos que ela tinha) com o que está no disco e diz o que mudou fora do app.
// Notas são achadas pelo id do frontmatter; pastas, pelo caminho e, se sumiram, pelos ids das notas de dentro.
export function reconciliar(b0: Base, caminhos: Caminhos, v: Varredura, opcoes: { hidratar?: boolean } = {}): Reconciliacao {
  // A Entrada mora sempre em Entrada/, mesmo antes de ter caminho registrado.
  const antes: Caminhos = { entrada: ENTRADA, ...caminhos };
  const tipoDe = (id: string): Entidade | undefined => b0.entidades[id];
  // 1. Arquivos: cada id fica com um arquivo; quem está no caminho registrado tem preferência (uma cópia ganha id novo).
  const arquivos = [...v.arquivos].sort((x, y) => Number(!!y.id && antes[y.id] === y.caminho) - Number(!!x.id && antes[x.id] === x.caminho) || (x.caminho < y.caminho ? -1 : 1));
  const achado = new Map<string, ArquivoVisto>();
  const soltos: ArquivoVisto[] = [];
  for (const a of arquivos) {
    const e = a.id ? tipoDe(a.id) : undefined;
    if (a.id && e && ehArquivo(e) && !achado.has(a.id)) achado.set(a.id, a); else soltos.push(a);
  }

  let b = b0, hidratada: Base | null = null;
  if (opcoes.hidratar) {
    const ents = { ...b0.entidades };
    for (const [id, a] of achado) { const e = ents[id]; if (e && a.conteudo !== undefined) ents[id] = { ...e, conteudo: a.conteudo }; }
    b = hidratada = { ...b0, entidades: ents };
  }

  const mud: Record<string, Entidade | null> = {};
  const get = (id: string): Entidade | null | undefined => (id in mud ? mud[id] : b.entidades[id]);
  let raizFrentes = [...b.raizFrentes], raizProjetos = [...b.raizProjetos];
  const usados = new Set(Object.keys(b.entidades));
  const agora = new Date().toISOString();

  // 2. Pastas.
  const ehPasta = (e: Entidade): boolean => !ehArquivo(e);
  const livres = new Set(v.pastas.filter(p => p !== PROJETOS));
  const novo: Caminhos = {};
  const conhecidas = Object.values(b.entidades).filter(e => ehPasta(e) && antes[e.id] !== undefined);
  for (const e of conhecidas) { const c = antes[e.id] as string; if (livres.has(c)) { novo[e.id] = c; livres.delete(c); } }
  const perdidas = conhecidas.filter(e => novo[e.id] === undefined).sort((x, y) => profundidade(antes[x.id] as string) - profundidade(antes[y.id] as string));
  const renomeadas: [string, string][] = [];
  for (const e of perdidas) {
    const velho = antes[e.id] as string;
    let achou: string | undefined;
    // a) dentro de uma pasta que já foi reconhecida noutro lugar: o mesmo caminho relativo.
    for (const [de, para] of renomeadas) {
      if (velho.startsWith(de + '/')) { const c = para + velho.slice(de.length); if (livres.has(c)) { achou = c; break; } }
    }
    // b) pelos ids das notas que moravam dentro dela: cada nota achada vota na pasta que ocupa o mesmo lugar relativo.
    if (!achou) {
      const votos = new Map<string, number>();
      for (const [id, a] of achado) {
        const c = antes[id];
        if (!c?.startsWith(velho + '/')) continue;
        const subir = profundidade(c.slice(velho.length + 1));
        const partes = a.caminho.split('/');
        if (partes.length <= subir) continue;
        const cand = partes.slice(0, partes.length - subir).join('/');
        if (livres.has(cand)) votos.set(cand, (votos.get(cand) ?? 0) + 1);
      }
      let melhor = 0;
      for (const [c, n] of votos) if (n > melhor) { melhor = n; achou = c; }
    }
    if (achou) { novo[e.id] = achou; livres.delete(achou); renomeadas.push([velho, achou]); }
  }
  // A Entrada nunca sai: se a pasta sumiu, ela volta na próxima gravação.
  const sumiram = new Set(perdidas.filter(e => novo[e.id] === undefined && e.id !== 'entrada').map(e => e.id));
  for (const [id, a] of achado) novo[id] = a.caminho;

  // Quem é dono de cada pasta, antes e agora.
  const donoAntes = new Map<string, string>(), donoAgora = new Map<string, string>();
  for (const e of conhecidas) donoAntes.set(antes[e.id] as string, e.id);
  for (const [id, c] of Object.entries(novo)) { const e = b.entidades[id]; if (e && ehPasta(e)) donoAgora.set(c, id); }
  const dono = (dir: string, mapa: Map<string, string>): string => dir === '' ? RAIZ : dir === PROJETOS ? RAIZ_PROJETOS : mapa.get(dir) ?? RAIZ;

  // 3. Pastas novas, de cima para baixo (a de cima já tem dono quando a de baixo chega).
  for (const c of [...livres].sort((x, y) => profundidade(x) - profundidade(y) || (x < y ? -1 : 1))) {
    const lugar = dono(pai(c), donoAgora);
    const sobre = get(lugar);
    const titulo = nomeDe(c);
    const id = novoId([titulo], usados);
    const tipo: Entidade['tipo'] = lugar === RAIZ ? 'frente' : 'projeto';
    const cor = sobre?.cor ?? CORES[usados.size % CORES.length] as Cor;
    const e: Entidade = {
      id, tipo, titulo, cor, filhos: [], itens: [], criadaEm: agora, mudouEm: agora,
      ...(tipo === 'projeto' ? { icone: 'novo-projeto', atividade: 'hoje' as const } : {})
    };
    mud[id] = e;
    novo[id] = c;
    donoAgora.set(c, id);
    colocar(id, lugar);
  }

  // Põe a entidade no lugar novo (pai, raiz de frentes ou de projetos), tirando de onde ela morava.
  function colocar(id: string, lugar: string, de?: string): void {
    let e = get(id);
    if (!e) return;
    if (de && de !== RAIZ && de !== RAIZ_PROJETOS) {
      const p = get(de);
      if (p?.filhos.includes(id)) mud[de] = { ...p, filhos: p.filhos.filter(f => f !== id), mudouEm: agora };
    }
    if (de) { raizFrentes = raizFrentes.filter(r => r !== id); raizProjetos = raizProjetos.filter(r => r !== id); }
    // Nota solta na raiz ou em Projetos vai para a Entrada.
    if (ehArquivo(e) && (lugar === RAIZ || lugar === RAIZ_PROJETOS)) lugar = 'entrada';
    if (lugar === RAIZ) {
      const { casa: _c, ...sem } = e;
      e = { ...sem, tipo: 'frente' };
      if (!raizFrentes.includes(id)) raizFrentes.push(id);
    } else if (lugar === RAIZ_PROJETOS) {
      e = { ...e, tipo: 'projeto', casa: 'projetos' };
      if (!raizProjetos.includes(id)) raizProjetos.push(id);
    } else {
      const p = get(lugar);
      if (p && !p.filhos.includes(id)) mud[lugar] = { ...p, filhos: [...p.filhos, id], mudouEm: agora };
      if (e.casa !== undefined) e = { ...e, casa: lugar };
    }
    mud[id] = de ? { ...e, mudouEm: agora } : e;
  }

  // 4. Notas e pastas que mudaram de lugar, de nome ou de texto.
  const casaAntes = casas(b);
  for (const [id, c] of Object.entries(novo)) {
    const e0 = b.entidades[id];
    const velho = antes[id];
    if (!e0 || velho === undefined) continue;
    const de = dono(pai(velho), donoAntes), para = dono(pai(c), donoAgora);
    if (de !== para) colocar(id, para, casaAntes.get(id));
    const e = get(id);
    if (!e) continue;
    let novoE: Entidade = e;
    if (nomeDe(c) !== nomeDe(velho)) {
      const nome = nomeDe(c), titulo = ehArquivo(e) ? semMd(nome) : nome;
      if (ehArquivo(e)) novoE = { ...novoE, arquivo: nome };
      if (slug(semSufixo(titulo)) !== slug(e.titulo)) novoE = { ...novoE, titulo: titulo.slice(0, 200) };
    }
    const a = achado.get(id);
    if (a?.conteudo !== undefined && a.conteudo !== e.conteudo) novoE = { ...novoE, conteudo: a.conteudo, mudouEm: a.mudouEm };
    if (novoE !== e) mud[id] = novoE.mudouEm === e.mudouEm ? { ...novoE, mudouEm: agora } : novoE;
  }

  // 5. Arquivos sem dono: notas novas (ou cópias, que ganham id novo).
  const ids: Reconciliacao['ids'] = [];
  for (const a of soltos.sort((x, y) => (x.caminho < y.caminho ? -1 : 1))) {
    const lugar = dono(pai(a.caminho), donoAgora);
    const stem = semMd(nomeDe(a.caminho));
    let id: string;
    if (a.id && !usados.has(a.id)) { id = a.id; usados.add(id); } else id = novoId([...(lugar.startsWith('#') ? [] : [lugar]), stem], usados);
    if (id !== a.id) ids.push({ caminho: a.caminho, id });
    const tipo: Entidade['tipo'] = a.caminho.split('/')[0] === 'Pessoas' ? 'pessoa' : 'nota';
    mud[id] = { id, tipo, titulo: stem.slice(0, 200) || 'sem-nome', arquivo: nomeDe(a.caminho), conteudo: a.conteudo ?? '', filhos: [], itens: [], criadaEm: a.criadoEm, mudouEm: a.mudouEm };
    novo[id] = a.caminho;
    colocar(id, lugar);
  }

  // 6. O que sumiu do disco sai da base; quem apontava para ele deixa de apontar.
  const apagados = new Set<string>(sumiram);
  for (const e of Object.values(b.entidades)) if (ehArquivo(e) && antes[e.id] !== undefined && !achado.has(e.id)) apagados.add(e.id);
  if (apagados.size) {
    for (const id of apagados) { mud[id] = null; delete novo[id]; }
    for (const id of new Set([...Object.keys(b.entidades), ...Object.keys(mud)])) {
      const e = get(id);
      if (!e) continue;
      const filhos = e.filhos.filter(f => !apagados.has(f));
      const tiraChefe = e.chefe !== undefined && apagados.has(e.chefe);
      const tiraCasa = e.casa !== undefined && apagados.has(e.casa);
      if (filhos.length === e.filhos.length && !tiraChefe && !tiraCasa) continue;
      const { chefe, casa, ...resto } = e;
      mud[id] = { ...resto, filhos, ...(chefe && !tiraChefe ? { chefe } : {}), ...(casa && !tiraCasa ? { casa } : {}) };
    }
    raizFrentes = raizFrentes.filter(r => !apagados.has(r));
    raizProjetos = raizProjetos.filter(r => !apagados.has(r));
  }

  // Quem não está no disco nem sumiu (sem caminho registrado) guarda o caminho de antes, se tinha.
  for (const id of Object.keys(b.entidades)) if (novo[id] === undefined && !apagados.has(id) && antes[id] !== undefined) novo[id] = antes[id] as string;

  const mesmas = (x: string[], y: string[]): boolean => x.length === y.length && x.every((r, i) => r === y[i]);
  return {
    hidratada,
    entidades: mud,
    ...(mesmas(raizFrentes, b.raizFrentes) ? {} : { raizFrentes }),
    ...(mesmas(raizProjetos, b.raizProjetos) ? {} : { raizProjetos }),
    caminhos: novo,
    ids
  };
}
