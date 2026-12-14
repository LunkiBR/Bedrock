// Ingestão de PDFs e imagens: o arquivo bruto fica guardado comprimido e com hash; o texto vira contexto da entidade.
// PDF com camada de texto é lido aqui mesmo (instantâneo). Página escaneada e imagem vão ao leitor (Granite-Docling),
// no PC ou no VPS, uma página por vez para a interface mostrar o andamento.
import { createHash } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
import type { Fonte } from '@contrato/base';
import { f as fmt, tm } from './i18n';
import { tirarSegredos } from './segredos';

const comprimir = promisify(gzip);
const LIMITE_BYTES = 200 * 1024 * 1024;
// Abaixo disso a página não tem camada de texto que preste: foi escaneada ou é só imagem.
const MIN_LETRAS = 40;
const TEMPO_POR_PAGINA = 15 * 60 * 1000;

const MIMES: Record<string, string> = {
  '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.tif': 'image/tiff', '.tiff': 'image/tiff', '.bmp': 'image/bmp', '.txt': 'text/plain', '.md': 'text/markdown'
};
export const EXTENSOES = Object.keys(MIMES).map(e => e.slice(1));

export interface Andamento { (f: Fonte): Promise<void> }

export interface PaginaLida { numero: number; markdown: string }

// Lê as páginas de um PDF pela camada de texto. Devolve o texto de cada página (vazio quando não há).
export async function textoDoPdf(dados: Uint8Array): Promise<string[]> {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  // Cópia: o pdf.js toma posse do buffer (detach), e o original ainda vai ao leitor.
  const tarefa = getDocument({ data: dados.slice(), useSystemFonts: false });
  const doc = await tarefa.promise;
  try {
    const paginas: string[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const pagina = await doc.getPage(n);
      const conteudo = await pagina.getTextContent();
      let t = '';
      for (const item of conteudo.items) {
        if (!('str' in item)) continue;
        t += item.str + (item.hasEOL ? '\n' : item.str.endsWith(' ') ? '' : ' ');
      }
      paginas.push(t.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim());
      pagina.cleanup();
    }
    return paginas;
  } finally {
    await tarefa.destroy();
  }
}

export const letras = (t: string): number => t.replace(/\s/g, '').length;

// Uma página (ou a imagem inteira) pelo leitor. O leitor responde { paginas: [{ numero, markdown }] }.
export async function lerNoLeitor(url: string, dados: Uint8Array<ArrayBuffer>, nome: string, mime: string, pagina: number | null): Promise<PaginaLida[]> {
  const corpo = new FormData();
  corpo.append('arquivo', new Blob([dados], { type: mime }), nome);
  if (pagina !== null) corpo.append('paginas', String(pagina));
  const r = await fetch(new URL('ler', url.endsWith('/') ? url : url + '/'), { method: 'POST', body: corpo, signal: AbortSignal.timeout(TEMPO_POR_PAGINA) });
  if (!r.ok) throw new Error(fmt(tm().ingestao.leitorRespondeu, { status: r.status, corpo: (await r.text()).slice(0, 300) }));
  const json = (await r.json()) as { paginas?: unknown };
  if (!Array.isArray(json.paginas)) throw new Error(tm().ingestao.leitorSemPaginas);
  return json.paginas.map((p: { numero?: unknown; markdown?: unknown }) => ({ numero: Number(p.numero), markdown: String(p.markdown ?? '') }));
}

export async function testarLeitor(url: string): Promise<{ ok: boolean; mensagem: string }> {
  try {
    const r = await fetch(new URL('saude', url.endsWith('/') ? url : url + '/'), { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return { ok: false, mensagem: fmt(tm().ingestao.leitorHttp, { status: r.status }) };
    const s = (await r.json()) as { modelo?: string; dispositivo?: string; pronto?: boolean };
    return { ok: true, mensagem: fmt(tm().ingestao.leitorEm, { modelo: s.modelo ?? tm().ingestao.leitor, dispositivo: s.dispositivo ?? '?' }) + (s.pronto === false ? tm().ingestao.carregando : tm().ingestao.pronto) };
  } catch (e) {
    return { ok: false, mensagem: fmt(tm().ingestao.semLeitor, { erro: (e as Error).message }) };
  }
}

export function idDaFonte(hash: string): string { return 'fonte-' + hash.slice(0, 16); }

// Ingere um arquivo. Chama `andamento` a cada passo com a fonte atualizada; a última chamada traz o estado final.
export async function ingerir(caminho: string, entidade: string | null, pastaFontes: string, leitorUrl: string, andamento: Andamento, existentes: Record<string, Fonte>): Promise<Fonte> {
  const ext = extname(caminho).toLowerCase();
  const mime = MIMES[ext];
  const nome = basename(caminho);
  if (!mime) throw new Error(fmt(tm().ingestao.tipoNaoLido, { nome, ext: ext || tm().ingestao.semExtensao }));
  const { size } = await stat(caminho);
  if (size > LIMITE_BYTES) throw new Error(fmt(tm().ingestao.grande, { nome }));
  const dados = new Uint8Array(await readFile(caminho));
  const hash = createHash('sha256').update(dados).digest('hex');
  const id = idDaFonte(hash);
  const ja = existentes[id];
  // O mesmo arquivo de novo: não lê outra vez; só liga a fonte à entidade, se for outra.
  if (ja && ja.estado !== 'falhou') {
    const f = entidade && ja.entidade !== entidade ? { ...ja, entidade } : ja;
    await andamento(f);
    return f;
  }
  await mkdir(pastaFontes, { recursive: true });
  await writeFile(join(pastaFontes, hash + '.gz'), await comprimir(dados));

  let f: Fonte = {
    id, nome, mime, hash, bytes: size, criadaEm: new Date().toISOString(), estado: 'lendo',
    paginas: 0, metodo: [], texto: '', segredosRemovidos: 0, ...(entidade ? { entidade } : {})
  };
  await andamento(f);

  try {
    let paginas: PaginaLida[] = [];
    const metodo = new Set<Fonte['metodo'][number]>();
    let semTexto: number[] = [];
    if (mime === 'application/pdf') {
      const textos = await textoDoPdf(dados);
      paginas = textos.map((t, i) => ({ numero: i + 1, markdown: t }));
      semTexto = paginas.filter(p => letras(p.markdown) < MIN_LETRAS).map(p => p.numero);
      if (semTexto.length < paginas.length) metodo.add('camada-de-texto');
    } else if (mime.startsWith('text/')) {
      paginas = [{ numero: 1, markdown: new TextDecoder().decode(dados) }];
      metodo.add('texto');
    } else {
      paginas = [{ numero: 1, markdown: '' }];
      semTexto = [1];
    }

    let aviso: string | undefined;
    if (semTexto.length && !leitorUrl) {
      aviso = semTexto.length === paginas.length && mime !== 'application/pdf'
        ? tm().ingestao.imagemPrecisaLeitor
        : fmt(tm().ingestao.paginasSemTexto, { n: semTexto.length, total: paginas.length });
    } else if (semTexto.length) {
      f = { ...f, paginas: paginas.length, andamento: { feitas: 0, total: semTexto.length } };
      await andamento(f);
      for (const [i, n] of semTexto.entries()) {
        const lidas = await lerNoLeitor(leitorUrl, dados, nome, mime, mime === 'application/pdf' ? n : null);
        const md = lidas.map(p => p.markdown).join('\n\n').trim();
        paginas = paginas.map(p => (p.numero === n ? { numero: n, markdown: md } : p));
        metodo.add('docling');
        f = { ...f, andamento: { feitas: i + 1, total: semTexto.length } };
        await andamento(f);
      }
    }

    const bruto = paginas.length > 1
      ? paginas.map(p => '## Página ' + p.numero + '\n\n' + (p.markdown || '_(sem texto)_')).join('\n\n')
      : (paginas[0]?.markdown ?? '');
    const { texto, removidos } = tirarSegredos(bruto);
    const { andamento: _feito, ...semAndamento } = f;
    f = {
      ...semAndamento, paginas: paginas.length, metodo: [...metodo], texto, segredosRemovidos: removidos,
      estado: letras(texto) > 0 ? 'pronta' : 'falhou',
      ...(aviso ? { erro: aviso } : letras(texto) > 0 ? {} : { erro: tm().ingestao.semTexto })
    };
  } catch (e) {
    const { andamento: _feito, ...semAndamento } = f;
    f = { ...semAndamento, estado: 'falhou', erro: (e as Error).message.slice(0, 2000) };
  }
  await andamento(f);
  return f;
}
