// Ingestão de ponta a ponta: PDF real (uma página com texto, uma sem), imagem, leitor falso por HTTP e o filtro de segredos.
import { createServer, type Server } from 'node:http';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { Fonte } from '@contrato/base';
import { ingerir, textoDoPdf } from './ingestao';

// Um PDF mínimo e válido; cada página recebe um texto (ou nada, como uma página escaneada).
export function pdf(paginas: string[]): Buffer {
  const objs: string[] = [];
  const n = paginas.length;
  objs.push('<< /Type /Catalog /Pages 2 0 R >>');
  objs.push('<< /Type /Pages /Kids [' + paginas.map((_, i) => 4 + i * 2 + ' 0 R').join(' ') + '] /Count ' + n + ' >>');
  objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  paginas.forEach((t, i) => {
    const linhas = t.split('\n').map((l, k) => 'BT /F1 12 Tf 72 ' + (720 - k * 18) + ' Td (' + l.replace(/[()\\]/g, m => '\\' + m) + ') Tj ET').join('\n');
    objs.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ' + (5 + i * 2) + ' 0 R >>');
    objs.push('<< /Length ' + Buffer.byteLength(linhas, 'latin1') + ' >>\nstream\n' + linhas + '\nendstream');
  });
  let out = '%PDF-1.4\n';
  const offs: number[] = [];
  objs.forEach((o, i) => { offs.push(Buffer.byteLength(out, 'latin1')); out += i + 1 + ' 0 obj\n' + o + '\nendobj\n'; });
  const xref = Buffer.byteLength(out, 'latin1');
  out += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  out += 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
  return Buffer.from(out, 'latin1');
}

const TEXTO = 'Contrato de prestacao de servicos entre as partes abaixo assinadas.\nO prazo de entrega e de trinta dias corridos a partir da assinatura.\nAPI_KEY=abc123segredoMuitoLongo';
let pasta = '';
let leitor: Server;
let url = '';
const pedidos: { paginas: string | null; tamanho: number }[] = [];

beforeAll(async () => {
  pasta = mkdtempSync(join(tmpdir(), 'bedrock-teste-'));
  // Leitor falso: o mesmo contrato do leitor/ (POST /ler multipart, resposta { paginas: [{ numero, markdown }] }).
  leitor = createServer((req, res) => {
    const partes: Buffer[] = [];
    req.on('data', (c: Buffer) => partes.push(c));
    req.on('end', () => {
      const corpo = Buffer.concat(partes).toString('latin1');
      const pag = /name="paginas"\r\n\r\n([^\r]*)/.exec(corpo)?.[1] ?? null;
      pedidos.push({ paginas: pag, tamanho: corpo.length });
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ paginas: [{ numero: Number(pag ?? 1), markdown: '# Página escaneada\n\nTexto lido pelo Granite-Docling.' }] }));
    });
  });
  await new Promise<void>(r => leitor.listen(0, '127.0.0.1', r));
  const a = leitor.address();
  url = 'http://127.0.0.1:' + (typeof a === 'object' && a ? a.port : 0);
});
afterAll(() => { leitor.close(); });

// O primeiro PDF carrega o pdf.js a frio: no runner do GitHub isso já levou 13 s, e num dia lento do Windows passou de 30 s (tag v0.2.0).
test('lê a camada de texto de um PDF, página por página', async () => {
  const paginas = await textoDoPdf(new Uint8Array(pdf([TEXTO, ''])));
  expect(paginas).toHaveLength(2);
  expect(paginas[0]).toContain('prazo de entrega e de trinta dias');
  expect(paginas[1]).toBe('');
}, 120_000);

test('sem leitor: guarda o bruto, lê o que tem texto e avisa da página escaneada', async () => {
  const arq = join(pasta, 'contrato.pdf');
  writeFileSync(arq, pdf([TEXTO, '']));
  const passos: Fonte[] = [];
  const f = await ingerir(arq, 'pessoal', join(pasta, 'fontes'), '', async x => { passos.push(x); }, {});
  expect(passos[0]?.estado).toBe('lendo');
  expect(f.estado).toBe('pronta');
  expect(f.paginas).toBe(2);
  expect(f.metodo).toEqual(['camada-de-texto']);
  expect(f.texto).toContain('## Página 1');
  expect(f.texto).toContain('API_KEY=[segredo removido]');
  expect(f.texto).not.toContain('abc123segredo');
  expect(f.segredosRemovidos).toBe(1);
  expect(f.erro).toMatch(/1 de 2 páginas sem texto/);
  // O bruto fica comprimido e com o hash no nome.
  expect(gunzipSync(readFileSync(join(pasta, 'fontes', f.hash + '.gz'))).equals(readFileSync(arq))).toBe(true);
});

test('com leitor: só a página sem texto vai ao leitor, uma por vez, com andamento', async () => {
  pedidos.length = 0;
  const arq = join(pasta, 'contrato2.pdf');
  writeFileSync(arq, pdf([TEXTO, '', 'Uma terceira pagina com texto suficiente para nao ir ao leitor.']));
  const passos: Fonte[] = [];
  const f = await ingerir(arq, 'pessoal', join(pasta, 'fontes'), url, async x => { passos.push(x); }, {});
  expect(f.erro).toBeUndefined();
  expect(pedidos.map(p => p.paginas)).toEqual(['2']);
  expect(passos.some(p => p.andamento?.total === 1 && p.andamento.feitas === 1)).toBe(true);
  expect(f.estado).toBe('pronta');
  expect(f.metodo.sort()).toEqual(['camada-de-texto', 'docling']);
  expect(f.texto).toContain('## Página 2\n\n# Página escaneada');
  expect(f.erro).toBeUndefined();
  expect(f.andamento).toBeUndefined();
});

test('imagem vai inteira ao leitor; o mesmo arquivo de novo não é lido outra vez', async () => {
  pedidos.length = 0;
  const arq = join(pasta, 'quadro.png');
  writeFileSync(arq, Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201a5b9a1f60000000049454e44ae426082', 'hex'));
  const f = await ingerir(arq, null, join(pasta, 'fontes'), url, async () => undefined, {});
  expect(pedidos).toHaveLength(1);
  expect(pedidos[0]?.paginas).toBeNull();
  expect(f.metodo).toEqual(['docling']);
  expect(f.texto).toContain('Texto lido pelo Granite-Docling');
  const de_novo = await ingerir(arq, 'coletivo', join(pasta, 'fontes'), url, async () => undefined, { [f.id]: f });
  expect(pedidos).toHaveLength(1);
  expect(de_novo.entidade).toBe('coletivo');
});

test('imagem sem leitor falha com o caminho para configurar', async () => {
  const arq = join(pasta, 'foto.jpg');
  writeFileSync(arq, Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
  const f = await ingerir(arq, null, join(pasta, 'fontes'), '', async () => undefined, {});
  expect(f.estado).toBe('falhou');
  expect(f.erro).toMatch(/Configure em Ajustes/);
});

test('recusa tipo que não sabe ler', async () => {
  const arq = join(pasta, 'planilha.xlsx');
  writeFileSync(arq, 'x');
  await expect(ingerir(arq, null, join(pasta, 'fontes'), '', async () => undefined, {})).rejects.toThrow(/ainda não leio/);
});
