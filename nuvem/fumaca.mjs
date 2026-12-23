// O contêiner de verdade, por fora, como o PC e o Claude o usam: node nuvem/fumaca.mjs http://127.0.0.1:8080 <arquivo com um token de dono>
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { montarBase } from '../site/base-ficticia.mjs';
import { sincronizar } from './cliente.mjs';

const [endereco, arquivo] = process.argv.slice(2), token = readFileSync(arquivo, 'utf8').trim(), raiz = mkdtempSync(join(tmpdir(), 'bedrock-fumaca-')), pasta = join(raiz, 'pc');
try {
  await montarBase(pasta);
  const opcoes = { pasta, endereco, token, dir: join(raiz, 'ligacao') };
  assert.ok((await sincronizar(opcoes)).subiu > 10);
  const usar = async (name, args) => {
    const r = await fetch(`${endereco}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
    const { result } = await r.json();
    assert.ok(result && !result.isError, JSON.stringify(result));
    return result.content[0].text;
  };
  // Palavras que a base não usa: só a busca por sentido acha. Depois da primeira subida os vetores ficam prontos em segundo plano.
  let achou = '';
  for (let i = 0; i < 30 && !/6\.800/.test(achou); i++) { if (i) await new Promise(ok => setTimeout(ok, 1000)); achou = await usar('buscar', { pergunta: 'quanto pago de locação do ponto comercial na Vila?' }); }
  assert.match(achou, /6\.800/);
  await usar('anotar', { entidade: 'Loja da Vila', tipo: 'fato', texto: 'O contêiner gravou esta linha.' });
  assert.equal((await sincronizar(opcoes)).conflitos.length, 0);
  assert.match(readFileSync(join(pasta, '.bedrock', 'estado', 'padaria-mare-loja-da-vila.json'), 'utf8'), /O contêiner gravou esta linha/);
  const pagina = await fetch(`${endereco}/entrar`), css = await fetch(`${endereco}/estilo.css`);
  assert.ok(pagina.ok && /Bedrock/.test(await pagina.text()) && css.ok);
  const letra = (await css.text()).match(/url\((\/fontes\/[^)]+)\)/)[1];
  assert.equal((await fetch(endereco + letra)).headers.get('content-type'), 'font/woff2');
  console.log('contêiner certo: sincroniza, busca por sentido, grava pelo MCP e abre o site');
} finally { rmSync(raiz, { recursive: true, force: true }); }
