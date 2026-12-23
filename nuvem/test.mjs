// A nuvem inteira sobre a base fictícia, com um "PC" em outra pasta: node nuvem/test.mjs (uns 10 s, sem rede e sem gastar nada).
import assert from 'node:assert/strict';
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { execFile, spawnSync } from 'node:child_process';
import { createServer, request } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const raiz = mkdtempSync(join(tmpdir(), 'bedrock-nuvem-teste-'));
process.env.BEDROCK_CONFIG = join(raiz, 'config');
mkdirSync(process.env.BEDROCK_CONFIG);
writeFileSync(join(process.env.BEDROCK_CONFIG, 'dono.json'), JSON.stringify({ nome: 'Rita', nomes: ['Rita Prado'] }));
const { montarBase } = await import('../site/base-ficticia.mjs');
const { criarMotor } = await import('../mcp/motor.mjs');
const { arquivoDoConflito, juntar, juntarLinhas, juntarTexto, juntarValor } = await import('./juntar.mjs');
const { caminhoValido, criarLeitor, gravarLote, sha } = await import('./arquivos.mjs');
const { dirDaNuvem, guardarToken, lerToken, sincronizar } = await import('./cliente.mjs');
const { criarNuvem } = await import('./servidor.mjs');
const { custoDe, iaApi } = await import('./ia-api.mjs');
const { lerChave } = await import('../mcp/porteiro.mjs');
const exigir = createRequire(new URL('../mcp/x.js', import.meta.url)), importar = m => import(pathToFileURL(exigir.resolve(m)));
const [{ Client }, { StreamableHTTPClientTransport }] = await Promise.all(['@modelcontextprotocol/sdk/client/index.js', '@modelcontextprotocol/sdk/client/streamableHttp.js'].map(importar));

const passo = async (nome, f) => { const t = performance.now(); try { await f(); console.log(`ok  ${nome} (${Math.round(performance.now() - t)} ms)`); } catch (e) { console.error(`ERRO ${nome}`); throw e; } };
const semChoque = () => { throw new Error('não era para chocar'); };
const J = JSON.stringify;

// ---------- A junção, sem disco ----------

await passo('registro: os dois lados acrescentam, um tira e a ordem fica', () => {
  const b = [{ id: 'a', t: 1 }, { id: 'b', t: 1 }], aqui = [{ id: 'n1', t: 1 }, ...b], la = [{ id: 'n2', t: 1 }, { id: 'a', t: 2 }];
  assert.deepEqual(juntarValor(b, aqui, la, semChoque), [{ id: 'n2', t: 1 }, { id: 'n1', t: 1 }, { id: 'a', t: 2 }]);
  assert.deepEqual(juntarValor(['x', 'y'], ['x', 'y', 'z'], ['w', 'x', 'y'], semChoque), ['w', 'x', 'y', 'z']);
  // Campos diferentes do mesmo registro se somam; a data é a maior.
  assert.deepEqual(juntarValor({ a: 1, b: 1, mudouEm: '1' }, { a: 2, b: 1, mudouEm: '3' }, { a: 1, b: 2, mudouEm: '2' }, semChoque), { a: 2, b: 2, mudouEm: '3' });
});

await passo('registro: no mesmo campo fica o do PC, e o outro volta inteiro', () => {
  const choques = [];
  const r = juntarValor({ e: { x: { frase: 'a' } } }, { e: { x: { frase: 'b' } } }, { e: { x: { frase: 'c' } } }, (...c) => choques.push(c));
  assert.equal(r.e.x.frase, 'b');
  assert.deepEqual(choques, [['e/x/frase', 'b', 'c']]);
  // Apagado aqui e mudado lá fica; apagado aqui e só carimbado lá sai.
  const outros = [];
  assert.deepEqual(juntarValor({ x: { t: 1 } }, {}, { x: { t: 2 } }, (...c) => outros.push(c)), { x: { t: 2 } });
  assert.equal(outros.length, 1);
  assert.deepEqual(juntarValor({ x: { t: 1, mudouEm: '1' } }, {}, { x: { t: 1, mudouEm: '2' } }, semChoque), {});
});

await passo('texto: linhas diferentes se somam, a mesma linha choca, e a quebra do Windows fica', () => {
  const b = '---\nid: n\natualizado: 2026-01-01\n---\n# N\n\num\ndois\ntrês\nquatro\n';
  assert.deepEqual(juntarTexto(b, b.replace('um', 'UM').replace('01-01', '01-05'), b.replace('quatro', 'QUATRO').replace('01-01', '01-09')), { texto: b.replace('um', 'UM').replace('quatro', 'QUATRO').replace('01-01', '01-09'), choque: false });
  assert.deepEqual(juntarTexto(b, `${b}do PC\n`, `${b}da nuvem\n`), { texto: `${b}do PC\nda nuvem\n`, choque: false });
  assert.deepEqual(juntarTexto(b, b.replace('dois', 'A'), b.replace('dois', 'B')), { texto: b.replace('dois', 'A'), choque: true });
  assert.equal(juntarTexto('a\nb\nc', 'a\r\nb\r\nc\r\nd', 'z\nb\nc').texto, 'z\r\nb\r\nc\r\nd');
  assert.equal(juntarLinhas('1\n2\n', '1\n2\n3\n', '2\n4\n'), '2\n3\n4\n');
});

await passo('texto: o que a nuvem já tinha recebido do PC não entra de novo', () => {
  const b = '# N\n\num\n';
  assert.equal(juntarTexto(b, `${b}do PC\nmais do PC\n`, `${b}do PC\nda nuvem\n`).texto, `${b}do PC\nmais do PC\nda nuvem\n`);
  assert.equal(juntarTexto(b, `${b}\nA\n\nB\n`, `${b}\nA\n\nC\n`).texto, `${b}\nA\n\nB\n\nC\n`);
  assert.equal(juntarTexto(b, `${b}\nA\n`, `${b}\nB\n`).texto, `${b}\nA\n\nB\n`);
});

await passo('nomes: a nota de lá não cai em cima de outra, nem por só mudar a caixa', () => {
  const m = o => new Map(Object.entries(o).map(([c, t]) => [c, Buffer.from(t)])), nota = (id, t) => `---\nid: ${id}\n---\n${t}\n`;
  const r = juntar({ base: m({}), aqui: m({ 'E/Ata.md': nota('a', 'PC') }), la: m({ 'E/Ata.md': nota('b', 'nuvem') }), ocupados: ['E/Ata (nuvem).md'] });
  assert.deepEqual([...r.final.keys()], ['E/Ata.md', 'E/Ata (nuvem 2).md']);
  const c = juntar({ base: m({}), aqui: m({}), la: m({ 'E/Ata.md': nota('a', '1'), 'E/ata.md': nota('b', '2') }) });
  assert.deepEqual([...c.final.keys()], ['E/Ata.md', 'E/ata (nuvem).md']);
});

// Edições ao acaso dos dois lados: nenhum acréscimo se perde, e juntar de novo dá o mesmo.
await passo('ao acaso: 3000 junções sem perder acréscimo, e repetir não muda nada', () => {
  let s = 7;
  const n = k => (s = (s * 1103515245 + 12345) % 2147483648) % k;
  for (let v = 0; v < 1500; v++) {
    const base = Array.from({ length: n(9) }, (_, i) => `linha ${i} ${n(3)}`);
    const mexer = lado => { const l = [...base], novas = []; for (let i = n(4); i--;) { const t = `${lado}${v}.${i}`; const onde = n(l.length + 1); if (n(3)) { l.splice(onde, 0, t); novas.push(t); } else l.splice(onde, 1); } return [l, novas.filter(x => l.includes(x))]; };
    const [a, na] = mexer('A'), [l, nl] = mexer('L'), r = juntarTexto(base.join('\n'), a.join('\n'), l.join('\n')), linhas = r.texto.split('\n');
    assert.ok(na.every(x => linhas.includes(x)), J({ base, a, l, r }));
    assert.ok(r.choque || nl.every(x => linhas.includes(x)), J({ base, a, l, r }));
    assert.equal(juntarTexto(base.join('\n'), a.join('\n'), r.texto).texto, r.texto);
    const [jb, ja, jl] = [base, a, l].map(x => [...new Set(x)].map(id => ({ id, t: 1 }))), jr = juntarValor(jb, ja, jl, semChoque), ids = jr.map(x => x.id);
    assert.ok([...na, ...nl].every(x => ids.includes(x)) && new Set(ids).size === ids.length, J({ jb, ja, jl, jr }));
    assert.equal(J(juntarValor(jb, ja, jr, semChoque)), J(jr));
  }
});

await passo('caminhos que a sincronia não aceita', () => {
  for (const c of ['../x.md', '/x.md', 'C:/x.md', 'a\\b.md', 'a/../b.md', '.git/config', 'a/.env', '.bedrock/indice/v.bin', '.bedrock/avisos.json', 'a/x.md.tmp-1-2', '', 'a//b.md', 'a/', 'a/b.', null]) assert.ok(!caminhoValido(c), String(c));
  for (const c of ['Projetos/Atlas/Nota (nova) é.md', '.bedrock/estado/a.json', '.bedrock/entidades.json', '.bedrock/lixeira/2026-01-01/x.md']) assert.ok(caminhoValido(c), c);
});

// O PC que só sincroniza não tem os pacotes do MCP, e o app importa o cliente: nada fora do Node pode entrar nele.
await passo('o cliente do PC só depende do Node', () => {
  const vistos = new Set();
  (function andar(url) {
    if (vistos.has(url.href)) return;
    vistos.add(url.href);
    for (const [, de] of readFileSync(url, 'utf8').matchAll(/^(?:import|export)\b[^'\n]*from '([^']+)'/gm)) if (de.startsWith('.')) andar(new URL(de, url)); else assert.ok(de.startsWith('node:'), `${de} em ${url.pathname}`);
  })(new URL('cliente.mjs', import.meta.url));
  assert.ok(vistos.size >= 6);
});

// ---------- O PC e a nuvem ----------

const pc = join(raiz, 'pc'), pasta = join(raiz, 'nuvem'), dados = join(raiz, 'dados'), dir = join(raiz, 'ligacao');
await montarBase(pc);
let nuvem = await criarNuvem({ pasta, dados, endereco: 'bedrock.teste', seguro: false });
let endereco = await nuvem.abrir();
const tk = { dono: nuvem.tokens.criar('PC de teste', 'dono'), escreve: nuvem.tokens.criar('Claude do celular', 'escrita'), le: nuvem.tokens.criar('Leitor', 'leitura') };
const rodar = (mais = {}) => sincronizar({ pasta: pc, endereco, token: tk.dono, dir, ...mais });
const fotos = () => [pc, pasta].map(p => Object.fromEntries([...criarLeitor(p)()].sort()));
const iguais = () => { const [a, b] = fotos(); assert.deepEqual(a, b); };
const pedir = (caminho, corpo, token, cab = {}) => fetch(endereco + caminho, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(token && { authorization: `Bearer ${token}` }), ...cab }, body: J(corpo ?? {}) });
const cliente = async token => { const c = new Client({ name: 'teste', version: '1' }); await c.connect(new StreamableHTTPClientTransport(new URL(`${endereco}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${token}` } } })); return c; };
const usar = async (c, name, args) => { const r = await c.callTool({ name, arguments: args }); return { erro: r.isError, texto: r.content[0].text }; };
const estado = (p, slug) => JSON.parse(readFileSync(join(p, '.bedrock', 'estado', `${slug}.json`), 'utf8'));
const entidades = p => JSON.parse(readFileSync(join(p, '.bedrock', 'entidades.json'), 'utf8')).entidades;
const comMotor = async f => { const m = await criarMotor(pc, { usarVetores: false, vigiar: false }); try { return await f(m); } finally { m.fechar(); } };
const conflitos = p => { const d = join(p, '.bedrock', 'conflitos'); return existsSync(d) ? readdirSync(d).map(f => JSON.parse(readFileSync(join(d, f), 'utf8'))) : []; };

try {
  await passo('o ensaio conta e não grava; a primeira rodada sobe tudo; a segunda não faz nada', async () => {
    const e = await rodar({ ensaio: true });
    assert.ok(e.subiu > 10 && !e.desceu);
    assert.equal(nuvem.site.motor().info().notas, 0);
    assert.equal((await rodar()).subiu, e.subiu);
    iguais();
    assert.ok(nuvem.site.motor().info().notas > 5);
    assert.equal((await rodar()).igual, true);
  });

  const nota = Object.values(entidades(pc)).find(e => e.tipo === 'nota' && !/Registro-Decisoes/.test(e.caminho)), projeto = Object.values(entidades(pc)).find(e => e.tipo === 'projeto' && existsSync(join(pc, '.bedrock', 'estado', `${e.id.replaceAll('/', '-')}.json`))), slug = projeto.id.replaceAll('/', '-');

  await passo('MCP pela internet: cada token vê o que pode, e o leitor não grava', async () => {
    const [e, l] = [await cliente(tk.escreve), await cliente(tk.le)], nomes = async c => (await c.listTools()).tools.map(t => t.name);
    const [de, dl] = [await nomes(e), await nomes(l)];
    for (const n of ['buscar', 'escopo', 'ler', 'pendencias']) assert.ok(de.includes(n) && dl.includes(n), n);
    for (const n of ['anotar', 'escrever', 'editar', 'organizar', 'aplicar_revisao']) assert.ok(de.includes(n) && !dl.includes(n), n);
    assert.ok(!de.includes('migrar_obsidian'));
    assert.match((await usar(l, 'ler', { nota: nota.id })).texto, new RegExp(nota.titulo.slice(0, 10)));
    assert.ok((await usar(l, 'anotar', { entidade: projeto.id, texto: 'x' })).erro);
    await e.close(); await l.close();
  });

  await passo('os dois lados anotam no mesmo projeto: tudo fica nos dois, assinado por quem gravou', async () => {
    const e = await cliente(tk.escreve);
    const r = await usar(e, 'anotar', { entidade: projeto.id, tipo: 'fato', texto: 'O contador veio da nuvem na terça.', quem: 'dono' });
    assert.ok(!r.erro, r.texto);
    await e.close();
    await comMotor(m => m.anotar({ entidade: projeto.id, tipo: 'decisao', texto: 'A vitrine muda de lugar, dito no PC.', quem: 'dono' }));
    const s = await rodar();
    assert.deepEqual(s.conflitos, []);
    iguais();
    const est = estado(pc, slug), textos = [...est.agora, ...est.decisoes].map(x => x.texto).join('\n');
    assert.match(textos, /contador veio da nuvem/); assert.match(textos, /vitrine muda de lugar/);
    const registro = readFileSync(join(pc, Object.values(entidades(pc)).find(x => x.casa === projeto.id && /Registro-Decisoes/.test(x.caminho)).caminho), 'utf8');
    assert.match(registro, /contador veio da nuvem/); assert.match(registro, /vitrine muda de lugar/);
    assert.match(readFileSync(join(pc, '.bedrock', 'atividade.jsonl'), 'utf8').trim().split('\n').at(-1), /Claude do celular/);
    // O motor da nuvem já responde com o que veio do PC.
    const l = await cliente(tk.le);
    assert.match((await usar(l, 'escopo', { nome: projeto.id })).texto, /vitrine muda de lugar/);
    await l.close();
  });

  await passo('o que o MCP gravou volta pelo painel, e a volta chega ao PC', async () => {
    const p = await (await pedir('/painel/ver', {}, tk.dono)).json(), g = p.gravacoes.find(x => /contador/.test(x.depois));
    assert.equal(g.nome, 'Claude do celular');
    assert.ok(!J(p).includes('hash') && !J(p).includes('scrypt') && !J(p).includes('bdk_'));
    assert.equal((await pedir('/painel/desfazer', { gravacao: g.n }, tk.dono)).status, 200);
    await rodar();
    iguais();
    const est = estado(pc, slug), textos = [...est.agora, ...est.decisoes].map(x => x.texto).join('\n');
    assert.ok(!/contador veio da nuvem/.test(textos)); assert.match(textos, /vitrine muda de lugar/);
    assert.equal((await pedir('/painel/desfazer', { gravacao: g.n }, tk.dono)).status, 409);
  });

  await passo('a nota muda de nome no PC e de texto na nuvem: uma nota só, com os dois', async () => {
    await comMotor(m => m.organizar({ acao: 'renomear', alvo: nota.id, novoTitulo: 'Nome novo dado no PC' }));
    const e = await cliente(tk.escreve), r = await usar(e, 'editar', { nota: nota.id, modo: 'anexar_fim', conteudo: 'Linha escrita na nuvem.' });
    assert.ok(!r.erro, r.texto);
    await e.close();
    await rodar();
    iguais();
    const agora = entidades(pc)[nota.id], corpo = readFileSync(join(pc, agora.caminho), 'utf8');
    assert.equal(agora.titulo, 'Nome novo dado no PC');
    assert.match(corpo, /Linha escrita na nuvem/);
    assert.ok(!existsSync(join(pc, nota.caminho)));
  });

  const caminhoAgora = () => entidades(pc)[nota.id].caminho;

  await passo('a mesma linha nos dois lados: fica a do PC, e a da nuvem está guardada inteira', async () => {
    const arq = p => join(p, caminhoAgora()), troca = (p, t) => writeFileSync(arq(p), readFileSync(arq(p), 'utf8').replace('Linha escrita na nuvem.', t));
    troca(pc, 'Versão do PC.'); troca(pasta, 'Versão da nuvem.');
    const s = await rodar();
    assert.equal(s.conflitos.length, 1);
    iguais();
    assert.match(readFileSync(arq(pc), 'utf8'), /Versão do PC/);
    const [c] = conflitos(pc);
    assert.match(c.outro, /Versão da nuvem/); assert.equal(c.caminho, caminhoAgora()); assert.equal(c.situacao, 'aberto');
    assert.equal((await rodar()).igual, true);
  });

  await passo('apagada na nuvem e mudada no PC: a nota e a entidade ficam', async () => {
    const e = await cliente(tk.escreve), r = await usar(e, 'organizar', { acao: 'lixeira', alvo: nota.id, motivo: 'teste' });
    assert.ok(!r.erro, r.texto);
    await e.close();
    writeFileSync(join(pc, caminhoAgora()), readFileSync(join(pc, caminhoAgora()), 'utf8') + '\nMexida depois.\n');
    const caminho = caminhoAgora(), s = await rodar();
    assert.ok(s.conflitos.length >= 1);
    iguais();
    assert.match(readFileSync(join(pc, caminho), 'utf8'), /Mexida depois/);
    const ents = entidades(pc), e2 = ents[nota.id];
    assert.ok(e2 && ents[e2.casa].filhos.includes(nota.id));
  });

  await passo('a base fica inteira: ninguém aponta para o que não existe', () => {
    const doc = JSON.parse(readFileSync(join(pc, '.bedrock', 'entidades.json'), 'utf8')), ents = doc.entidades;
    for (const e of Object.values(ents)) {
      assert.ok(existsSync(join(pc, e.caminho)), e.caminho);
      if (e.casa) assert.ok(ents[e.casa], `${e.id} mora em ${e.casa}`);
      for (const f of e.filhos ?? []) assert.ok(ents[f], `${e.id} tem ${f}`);
    }
    for (const id of [...doc.raizFrentes, ...doc.raizProjetos]) assert.ok(ents[id]);
  });

  await passo('uma pasta que sumiu do PC não leva a nuvem junto', async () => {
    const guardada = join(raiz, 'guardada'), extra = join(pc, 'Muitas');
    mkdirSync(extra);
    for (let i = 0; i < 30; i++) writeFileSync(join(extra, `n${i}.txt`), `${i}`);
    await rodar();
    renameSync(extra, guardada);
    await assert.rejects(rodar(), e => e.codigo === 'apagar_muito');
    assert.ok(existsSync(join(pasta, 'Muitas', 'n1.txt')));
    // Mudar de lugar passa sem confirmar.
    renameSync(guardada, join(pc, 'Outro lugar'));
    await rodar();
    iguais();
    rmSync(join(pc, 'Outro lugar'), { recursive: true });
    assert.equal((await rodar({ confirmarApagar: true })).apagou.la, 30);
    assert.ok(!existsSync(join(pasta, 'Outro lugar')));
  });

  await passo('a rodada que caiu no meio, ou perdeu a base, termina igual', async () => {
    await comMotor(m => m.anotar({ entidade: projeto.id, tipo: 'fato', texto: 'Escrito antes da queda.' }));
    let n = 0;
    // A nuvem grava, e a resposta nunca chega.
    await assert.rejects(rodar({ buscar: async (...a) => { const r = await fetch(...a); if (/gravar$/.test(a[0]) && !n++) throw new Error('queda'); return r; } }), e => e.codigo === 'sem_rede');
    await rodar();
    iguais();
    rmSync(dir, { recursive: true });
    const antes = conflitos(pc).length;
    assert.deepEqual((await rodar()).conflitos, []);
    iguais();
    assert.equal(conflitos(pc).length, antes);
  });

  await passo('um segundo computador, vazio, recebe tudo', async () => {
    const pc2 = join(raiz, 'pc2');
    mkdirSync(join(pc2, '.bedrock'), { recursive: true });
    writeFileSync(join(pc2, '.bedrock', 'entidades.json'), J({ versao: 1, raizFrentes: [], raizProjetos: [], entidades: {} }, null, 1));
    const r = await sincronizar({ pasta: pc2, endereco, token: tk.dono, dir: join(raiz, 'ligacao2') });
    assert.ok(r.desceu > 10 && !r.conflitos.length);
    assert.deepEqual(Object.fromEntries([...criarLeitor(pc2)()].sort()), fotos()[1]);
  });

  await passo('gravações dos dois lados ao mesmo tempo que a sincronia: nada some', async () => {
    const e = await cliente(tk.escreve), m = await criarMotor(pc, { usarVetores: false, vigiar: false }), erros = [];
    const la = (async () => { for (let i = 0; i < 8; i++) { const r = await usar(e, 'anotar', { entidade: projeto.id, tipo: 'fato', texto: `Marca ${i} da nuvem, número ${i * 7919}.` }); if (r.erro) erros.push(r.texto); } })();
    const aqui = (async () => { for (let i = 0; i < 8; i++) { await m.anotar({ entidade: projeto.id, tipo: 'fato', texto: `Traço ${i} do computador, código ${i * 6007}.` }); await new Promise(ok => setTimeout(ok, 15)); } })();
    const roda = (async () => { for (let i = 0; i < 6; i++) { try { await rodar(); } catch (x) { if (!/mudou enquanto/.test(x.message)) throw x; } } })();
    await Promise.all([la, aqui, roda]);
    m.fechar(); await e.close();
    await rodar();
    iguais();
    assert.deepEqual(erros, []);
    const t = estado(pasta, slug).agora.map(x => x.texto).join('\n');
    for (let i = 0; i < 8; i++) { assert.match(t, new RegExp(`Marca ${i} da nuvem`)); assert.match(t, new RegExp(`Traço ${i} do computador`)); }
  });

  await passo('o site atende no mesmo endereço, e cada porta recusa quem não é dela', async () => {
    const { senha } = await (await pedir('/painel/conta-criar', { nome: 'Instinct' }, tk.dono)).json();
    const r = await fetch(`${endereco}/entrar`, { method: 'POST', redirect: 'manual', headers: { origin: endereco }, body: new URLSearchParams({ nome: 'Instinct', senha }) });
    assert.equal(r.status, 303);
    const inicio = await (await fetch(`${endereco}/`, { headers: { cookie: r.headers.get('set-cookie').split(';')[0] } })).text();
    assert.match(inicio, /Instinct/);
    assert.equal((await pedir('/sincronia/lista', {}, tk.escreve)).status, 403);
    assert.equal((await pedir('/painel/ver', {}, tk.le)).status, 403);
    assert.equal((await pedir('/sincronia/ler', { caminhos: ['../../dados/tokens.json'] }, tk.dono)).status, 400);
    assert.equal((await pedir('/sincronia/gravar', { mudancas: [{ caminho: 'a/../../fora.md', conteudo: '', era: null }] }, tk.dono)).status, 400);
    assert.equal((await pedir('/painel/token-criar', { nome: 'Rita', escopo: 'escrita' }, tk.dono)).status, 422);
    // Outro Host não entra em nada além da saúde.
    const comHost = (caminho, host) => new Promise((ok, falha) => request(endereco + caminho, { headers: { host } }, x => { x.resume(); ok(x.statusCode); }).on('error', falha).end());
    assert.equal(await comHost('/mcp', 'outro.exemplo'), 403);
    assert.equal(await comHost('/saude', 'outro.exemplo'), 200);
  });

  await passo('a nuvem não escolhe onde gravar: caminho para fora da pasta para tudo', async () => {
    const mandar = c => async (...a) => { const r = await fetch(...a); if (!/lista$/.test(a[0])) return r; const d = await r.json(), arquivos = { ...Object.fromEntries(criarLeitor(pasta)()), [c]: sha('x') }; return Response.json({ ...d, igual: false, arquivos }); };
    for (const c of ['../fora.md', 'C:/fora.md', '.git/hooks/x']) await assert.rejects(rodar({ buscar: mandar(c) }), e => e.codigo === 'nuvem');
    assert.throws(() => gravarLote(pc, [{ caminho: '../fora.md', conteudo: Buffer.from('x'), era: null }]), /não aceita/);
    assert.ok(!existsSync(join(raiz, 'fora.md')));
  });

  await passo('mudar só a caixa do nome passa, e a rodada seguinte fica quieta', async () => {
    writeFileSync(join(pc, 'Entrada', 'caixa.txt'), 'um'); await rodar();
    renameSync(join(pc, 'Entrada', 'caixa.txt'), join(pc, 'Entrada', 'Caixa.txt'));
    await rodar();
    iguais();
    assert.deepEqual([pc, pasta].map(p => readdirSync(join(p, 'Entrada')).filter(f => /caixa/i.test(f))), [['Caixa.txt'], ['Caixa.txt']]);
    // E no sentido contrário, da nuvem para o PC.
    renameSync(join(pasta, 'Entrada', 'Caixa.txt'), join(pasta, 'Entrada', 'CAIXA.txt'));
    await rodar();
    iguais();
    assert.equal(readFileSync(join(pc, 'Entrada', 'CAIXA.txt'), 'utf8'), 'um');
    assert.equal((await rodar()).igual, true);
  });

  await passo('arquivo grande ou JSON quebrado fica de fora, com aviso, e o resto passa', async () => {
    const grande = join(pc, 'Entrada', 'grande.pdf'), json = join(pc, '.bedrock', 'solto.json');
    writeFileSync(json, '{"a":1}'); await rodar();
    writeFileSync(grande, Buffer.alloc(41e6)); writeFileSync(json, '{"a":'); writeFileSync(join(pc, 'Entrada', 'pequena.txt'), 'vai');
    const r = await rodar();
    assert.deepEqual(r.fora.sort(), ['.bedrock/solto.json', 'Entrada/grande.pdf']);
    assert.equal(readFileSync(join(pasta, 'Entrada', 'pequena.txt'), 'utf8'), 'vai');
    assert.equal(readFileSync(join(pasta, '.bedrock', 'solto.json'), 'utf8'), '{"a":1}');
    assert.deepEqual((await rodar()).apagou, { aqui: 0, la: 0 });
    // Quebrado na nuvem: o do PC fica como está.
    rmSync(grande); writeFileSync(json, '{"a":1}'); writeFileSync(join(pasta, '.bedrock', 'solto.json'), '{');
    assert.deepEqual((await rodar()).fora, ['.bedrock/solto.json']);
    assert.equal(readFileSync(json, 'utf8'), '{"a":1}');
    rmSync(json); rmSync(join(pasta, '.bedrock', 'solto.json'));
    await rodar();
    iguais();
  });

  await passo('muitos arquivos novos não escondem uma pasta que sumiu', async () => {
    const [velhos, novos] = ['Velhos', 'Novos'].map(d => join(pc, d));
    const encher = (d, t) => { mkdirSync(d); for (let i = 0; i < 40; i++) writeFileSync(join(d, `${i}.txt`), `${t} ${i}`); };
    encher(velhos, 'velho'); await rodar();
    rmSync(velhos, { recursive: true }); encher(novos, 'novo');
    await assert.rejects(rodar(), e => e.codigo === 'apagar_muito' && /40 arquivos/.test(e.message));
    assert.equal(readdirSync(join(pasta, 'Velhos')).length, 40);
    rmSync(novos, { recursive: true });
    assert.equal((await rodar({ confirmarApagar: true })).apagou.la, 40);
    iguais();
  });

  await passo('uma pasta que virou atalho não conta como apagada', async () => {
    const d = join(pc, 'Ligada'), alvo = join(raiz, 'alvo-do-atalho');
    mkdirSync(d); writeFileSync(join(d, 'x.txt'), 'x'); await rodar();
    renameSync(d, alvo); symlinkSync(alvo, d, 'junction');
    await assert.rejects(rodar(), e => e.codigo === 'pasta' && /Ligada/.test(e.message));
    assert.ok(existsSync(join(pasta, 'Ligada', 'x.txt')));
    unlinkSync(d); renameSync(alvo, d);
    assert.equal((await rodar()).igual, true);
  });

  await passo('duas rodadas da mesma pasta não correm juntas; a trava de quem morreu não vale', async () => {
    const [a, b] = await Promise.allSettled([rodar(), rodar()]);
    assert.deepEqual([a.status, b.status, b.reason?.codigo], ['fulfilled', 'rejected', 'ocupado']);
    writeFileSync(join(dir, 'rodando'), '99999999');
    assert.equal((await rodar()).igual, true);
    assert.ok(!existsSync(join(dir, 'rodando')));
  });

  await passo('o servidor voltou de um backup: o PC repõe o que falta e nada volta no tempo', async () => {
    const arq = p => join(p, 'Entrada', 'volta.md'), velho = '---\nid: entrada/volta\n---\n# Volta\n\nprimeira\n', copia = join(raiz, 'backup');
    writeFileSync(arq(pc), velho); await rodar();
    await nuvem.fechar();
    cpSync(pasta, join(copia, 'pasta'), { recursive: true }); cpSync(dados, join(copia, 'dados'), { recursive: true });
    nuvem = await criarNuvem({ pasta, dados, endereco: 'bedrock.teste', seguro: false }); endereco = await nuvem.abrir();
    appendFileSync(arq(pc), 'segunda\n'); writeFileSync(join(pc, 'Entrada', 'nova.txt'), 'depois do backup'); await rodar();
    await nuvem.fechar();
    for (const [de, para] of [['pasta', pasta], ['dados', dados]]) { rmSync(para, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); cpSync(join(copia, de), para, { recursive: true }); }
    nuvem = await criarNuvem({ pasta, dados, endereco: 'bedrock.teste', seguro: false }); endereco = await nuvem.abrir();
    const r = await rodar();
    assert.deepEqual(r.apagou, { aqui: 0, la: 0 });
    iguais();
    assert.match(readFileSync(arq(pc), 'utf8'), /primeira\nsegunda\n$/);
    assert.equal(readFileSync(join(pasta, 'Entrada', 'nova.txt'), 'utf8'), 'depois do backup');
    assert.equal((await rodar()).igual, true);
  });

  await passo('senhas em paralelo contam ao chegar, e desistir no meio também conta', async () => {
    const entrar = (i, sinal) => fetch(`${endereco}/entrar`, { method: 'POST', redirect: 'manual', signal: sinal, headers: { origin: endereco, 'cf-connecting-ip': '8.8.8.8' }, body: new URLSearchParams({ nome: `n${i}`, senha: 'errada-errada' }) });
    const st = (await Promise.all(Array.from({ length: 60 }, (_, i) => entrar(i).then(r => r.status)))).filter(x => x === 401).length;
    assert.ok(st <= 20, `${st} passaram`);
    const enorme = await fetch(`${endereco}/entrar`, { method: 'POST', headers: { origin: endereco, 'cf-connecting-ip': '8.8.4.4' }, body: new URLSearchParams({ nome: 'a'.repeat(200_000), senha: 'x' }) });
    assert.equal(enorme.status, 401);
  });

  await passo('token revogado cai no pedido seguinte; errar demais fecha a porta só para aquele endereço', async () => {
    await pedir('/painel/token-revogar', { nome: 'Leitor' }, tk.dono);
    const deOnde = ip => ({ 'cf-connecting-ip': ip });
    assert.equal((await pedir('/mcp', {}, tk.le, deOnde('9.9.9.1'))).status, 401);
    for (let i = 0; i < 20; i++) await pedir('/mcp', {}, `bdk_${'x'.repeat(43)}`, deOnde('9.9.9.9'));
    assert.equal((await pedir('/painel/ver', {}, tk.dono, deOnde('9.9.9.9'))).status, 429);
    assert.equal((await pedir('/painel/ver', {}, tk.dono, deOnde('9.9.9.1'))).status, 200);
    assert.ok(!readFileSync(join(dados, 'tokens.json'), 'utf8').includes(tk.dono));
  });

  await passo('a IA de dentro pela API (de mentira): usa as ferramentas, conta o gasto e para no teto', async () => {
    const pedidos = [], uso = { input_tokens: 1000, output_tokens: 1000, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
    // O modelo falso anota um fato, erra um trecho de propósito, termina e encerra.
    const passos = [['anotar', { projeto: projeto.id, tipo: 'fato', texto: 'O freezer novo chega em março.', trecho: 'isso não está lá' }], ['anotar', { projeto: projeto.id, tipo: 'fato', texto: 'O freezer novo chega em março.', trecho: 'o freezer novo chega em março' }], ['terminar', {}]];
    const api = createServer(async (req, res) => {
      let c = ''; for await (const p of req) c += p;
      const v = JSON.parse(c), feito = passos[v.messages.filter(m => m.role === 'assistant').length];
      pedidos.push({ v, chave: req.headers.authorization });
      res.writeHead(200, { 'content-type': 'application/json' }).end(J({ id: `msg_${pedidos.length}`, type: 'message', role: 'assistant', model: v.model, usage: uso, stop_sequence: null, ...(feito ? { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: `toolu_${pedidos.length}`, name: feito[0], input: feito[1] }] } : { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Pronto.' }] }) }));
    });
    await new Promise(ok => api.listen(0, '127.0.0.1', ok));
    const pasta3 = join(raiz, 'comia'), dados3 = join(raiz, 'comia-dados');
    cpSync(pc, pasta3, { recursive: true }); mkdirSync(dados3);
    const opcoes = { dia: () => '2026-01-01', chave: 'chave-de-teste', dados: dados3, baseURL: `http://127.0.0.1:${api.address().port}` };
    const n3 = await criarNuvem({ pasta: pasta3, dados: dados3, endereco: 'ia.teste', seguro: false, ia: iaApi(opcoes) });
    try {
      n3.site.contas.criar({ nome: 'Muse', senha: 'senha-de-teste-1' });
      n3.site.entregar('Muse', { texto: 'O freezer novo chega em março.' });
      await n3.site.esperar();
      const [e] = n3.site.entregas.lista();
      assert.equal(e.situacao, 'pronta', J(e.rodadas));
      assert.match(estado(pasta3, slug).agora.map(x => x.texto).join('\n'), /freezer novo/);
      assert.match(J(pedidos[1].v.messages.at(-1)), /trecho não está na entrega.*"is_error":true|"is_error":true.*trecho não está na entrega/);
      assert.ok(pedidos.every(p => p.chave === 'Bearer chave-de-teste' && p.v.model === 'claude-haiku-5-5' && !('thread' in p.v) && p.v.cache_control && p.v.output_config.effort === 'high'));
      assert.equal(e.rodadas[0].turnos, 4);
      assert.ok(Math.abs(e.rodadas[0].custo - 4 * 0.0006) < 1e-9, String(e.rodadas[0].custo));
      await assert.rejects(iaApi({ ...opcoes, limiteDia: 0.002 })({ sistema: 's', pedido: 'p', ferramentas: [] }), /teto/);
      assert.equal(pedidos.length, 4);
      assert.equal(custoDe('claude-haiku-5-5', { ...uso, cache_read_input_tokens: 200_000 }), (1000 * 0.5 + 200_000 * 0.05 + 1000 * 2.5) / 1e6);
    } finally { await n3.fechar(); api.close(); }
  });

  await passo('o token fica cifrado no computador e volta igual', () => {
    guardarToken(dir, tk.dono);
    if (process.platform === 'win32') assert.ok(!readFileSync(join(dir, 'token'), 'utf8').includes(tk.dono));
    assert.equal(lerToken(dir), tk.dono);
  });

  // De dentro do PowerShell 7, o powershell.exe herda os módulos do 7, que ele não carrega. O módulo daqui imita isso.
  if (process.platform === 'win32') await passo('o token e a chave do Porteiro abrem mesmo de dentro do PowerShell 7', () => {
    const modulos = join(raiz, 'modulos'), mod = join(modulos, 'Microsoft.PowerShell.Security'), antes = process.env.PSModulePath, config = process.env.BEDROCK_CONFIG, chave = `sk-ant-${'x'.repeat(40)}`;
    mkdirSync(mod, { recursive: true });
    writeFileSync(join(mod, 'Microsoft.PowerShell.Security.psd1'), "@{ ModuleVersion='7.0.0.0'; CmdletsToExport=@('ConvertFrom-SecureString','ConvertTo-SecureString'); NestedModules='nao-existe.dll' }");
    process.env.PSModulePath = modulos;
    try {
      assert.notEqual(spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "ConvertTo-SecureString 'x' -AsPlainText -Force"], { windowsHide: true }).status, 0, 'a imitação precisa falhar para o teste valer');
      guardarToken(join(raiz, 'chave'), chave);
      renameSync(join(raiz, 'chave', 'token'), join(config, 'porteiro-chave.dpapi'));
      assert.equal(lerChave('anthropic'), chave);
      assert.equal(lerToken(dir), tk.dono);
    } finally { rmSync(join(config, 'porteiro-chave.dpapi'), { force: true }); if (antes === undefined) delete process.env.PSModulePath; else process.env.PSModulePath = antes; }
  });

  await passo('ligar, rodar e desligar pela linha de comando, sem apagar nada', async () => {
    const arq = join(raiz, 'token-do-pc'), antes = fotos(), cli = (...a) => new Promise(ok => execFile(process.execPath, [fileURLToPath(new URL('cliente.mjs', import.meta.url)), ...a, '--pasta', pc], { env: process.env }, (e, saida, erro) => ok({ codigo: e?.code ?? 0, texto: saida + erro })));
    writeFileSync(arq, tk.dono);
    assert.match((await cli()).texto, /ainda não está ligada/);
    assert.equal((await cli('ligar', '--endereco', endereco, '--token-arquivo', arq)).codigo, 0);
    const r = await cli();
    assert.ok(r.codigo === 0 && JSON.parse(r.texto).conflitos.length === 0, r.texto);
    assert.equal(JSON.parse(readFileSync(join(dirDaNuvem(pc), 'situacao.json'), 'utf8')).ok, true);
    assert.equal((await cli('desligar')).codigo, 0);
    assert.ok(!existsSync(dirDaNuvem(pc)));
    assert.deepEqual(fotos(), antes);
  });
  console.log('tudo certo');
} finally { await nuvem.fechar(); rmSync(raiz, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
