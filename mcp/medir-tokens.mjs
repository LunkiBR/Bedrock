#!/usr/bin/env node
// Mede quanto cada resposta do MCP custa ao modelo: o texto (content) contra o JSON (structuredContent).
// As leituras agora entregam só o texto ao modelo, então a coluna do texto é o que ele lê; o JSON (pela ferramenta `ver`, dos painéis)
// é o que ele lia antes e fica de referência. As ferramentas que ainda têm structuredContent seguem sendo medidas por ele.
// Roda sobre uma CÓPIA da base numa pasta temporária, nunca na original.
//   node medir-tokens.mjs [--pasta ~/Bedrock] [--modo fts|hibrido] [--perguntas arquivo.json] [--cpt 2.2] [--json saida.json]
// perguntas: [{ "pergunta": "...", "escopo": "Farol" }]; sem arquivo, gera perguntas a partir do mapa da base.
// cpt = caracteres por token. 2.2 é o medido em transcritos reais (português, Haiku e Sonnet); o motor estima com 4.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const arg = (nome, padrao) => { const i = process.argv.indexOf(`--${nome}`); return i > 0 ? process.argv[i + 1] : padrao; };
const origem = resolve(arg('pasta', process.env.BEDROCK_PASTA || join(homedir(), 'Bedrock')));
const modo = arg('modo', 'fts');
const cpt = Number(arg('cpt', '2.2'));
const tok = s => Math.round(String(s).length / cpt);

const tmp = mkdtempSync(join(tmpdir(), 'bedrock-medir-'));
const pasta = join(tmp, 'Bedrock');
cpSync(origem, pasta, { recursive: true, filter: p => !/[\\/]\.bedrock[\\/]lixeira([\\/]|$)/.test(p) && !/[\\/]\.git([\\/]|$)/.test(p) });

const client = new Client({ name: 'medir-tokens', version: '0' });
const linhas = [];
try {
  await client.connect(new StdioClientTransport({
    command: process.execPath,
    args: [join(import.meta.dirname, 'servidor.mjs')],
    env: { ...process.env, BEDROCK_PASTA: pasta, BEDROCK_MODO: modo, BEDROCK_SEM_DAEMON: '1'},
  }));

  // Custo fixo: entra no contexto de toda sessão (as ferramentas, quando o cliente não as adia).
  const { tools } = await client.listTools();
  const fixo = {
    instrucoes: tok(client.getInstructions() || ''),
    ferramentas: tok(JSON.stringify(tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })))),
    porFerramenta: Object.fromEntries(tools.map(t => [t.name, tok(JSON.stringify({ name: t.name, description: t.description, inputSchema: t.inputSchema }))])),
  };

  const LEITURAS = ['buscar', 'escopo', 'ler', 'pendencias'];
  const chamar = async (ferramenta, argumentos, grupo) => {
    const r = await client.callTool({ name: ferramenta, arguments: argumentos }, undefined, { timeout: 300_000 }); // a primeira busca híbrida carrega o modelo de embeddings
    const texto = (r.content || []).map(c => c.text || '').join('\n');
    const dados = LEITURAS.includes(ferramenta)
      ? (await client.callTool({ name: 'ver', arguments: { vista: ferramenta, args: argumentos } }, undefined, { timeout: 300_000 })).structuredContent ?? null
      : r.structuredContent ?? null;
    const json = dados ? JSON.stringify(dados) : '';
    linhas.push({ grupo, ferramenta, argumentos, texto: tok(texto), json: json ? tok(json) : null, partes: dados ? partes(dados) : null });
    return dados;
  };
  // Quanto de cada campo de primeiro nível pesa no JSON (para saber o que cortar).
  const partes = dados => {
    const alvo = dados.nota && typeof dados.nota === 'object' ? { ...dados, ...Object.fromEntries(Object.entries(dados.nota).map(([k, v]) => [`nota.${k}`, v])), nota: undefined } : dados;
    return Object.fromEntries(Object.entries(alvo).filter(([, v]) => v !== undefined).map(([k, v]) => [k, tok(JSON.stringify(v) ?? '')]));
  };

  const mapa = await chamar('orientar', {}, 'orientar');
  const arqPerguntas = arg('perguntas', '');
  let perguntas = arqPerguntas ? JSON.parse(readFileSync(arqPerguntas, 'utf8')) : null;
  if (!perguntas) {
    const projetos = (mapa?.frentes || []).flatMap(f => (f.projetos || f.filhos || f.subs || []).map(p => p.titulo || p.nome)).filter(Boolean).slice(0, 8);
    perguntas = projetos.flatMap(p => [{ pergunta: `qual o estado atual de ${p}`, escopo: p }, { pergunta: `o que foi decidido sobre ${p}` }]);
  }
  const escopos = new Set();
  for (const p of perguntas) {
    const d = await chamar('buscar', p.escopo ? { pergunta: p.pergunta, escopo: p.escopo } : { pergunta: p.pergunta }, 'buscar');
    const topo = d?.resultados?.[0];
    if (d?.domProvavel?.key) escopos.add(d.domProvavel.key);
    if (!topo) continue;
    // Os dois passos seguintes mais comuns de um agente: a seção apontada e a nota inteira.
    if (topo.secao) await chamar('ler', { nota: topo.caminho, secao: topo.secao }, 'ler seção');
    await chamar('ler', { nota: topo.caminho }, 'ler nota');
  }
  for (const nome of escopos) await chamar('escopo', { nome }, 'escopo');
  await chamar('pendencias', {}, 'pendencias');

  const grupos = {};
  for (const l of linhas) (grupos[l.grupo] ??= []).push(l);
  const med = v => { const o = [...v].sort((a, b) => a - b); return o[Math.floor(o.length / 2)]; };
  const resumo = Object.entries(grupos).map(([grupo, ls]) => {
    const t = ls.map(l => l.texto), j = ls.map(l => l.json ?? l.texto);
    const soma = v => v.reduce((a, b) => a + b, 0);
    const campos = {};
    for (const l of ls) for (const [k, v] of Object.entries(l.partes || {})) campos[k] = (campos[k] || 0) + v;
    const pesados = Object.entries(campos).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k} ${Math.round(100 * v / soma(j))}%`).join(', ');
    return { grupo, chamadas: ls.length, 'texto (mediana)': med(t), 'json (mediana)': med(j), 'json (máx)': Math.max(...j), 'json/texto': (soma(j) / soma(t)).toFixed(2), 'onde está o json': pesados };
  });

  console.log(`base: ${origem} (cópia em ${tmp}) | modo ${modo} | ${perguntas.length} perguntas | tokens = caracteres / ${cpt}`);
  console.log(`fixo por sessão: instruções ${fixo.instrucoes} t, ${tools.length} ferramentas ${fixo.ferramentas} t`);
  console.table(fixo.porFerramenta);
  console.table(resumo);
  const saida = arg('json', '');
  if (saida) writeFileSync(saida, JSON.stringify({ origem, modo, cpt, fixo, resumo, linhas }, null, 2));
} finally {
  await client.close().catch(() => {});
  await new Promise(r => setTimeout(r, 300));
  rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
