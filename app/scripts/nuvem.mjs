// Passos do ver.mjs que provam a nuvem de ponta a ponta: um servidor de verdade (nuvem/servidor.mjs) neste computador, com a base inventada da
// Padaria Maré, e o app ligando, sincronizando, dando e cortando acessos, desfazendo e escolhendo entre as duas versões de um lugar.
// Uso: TEMA=rasa node scripts/ver.mjs <pasta> scripts/nuvem.mjs   (TEMA=abissal, IDIOMA=en; precisa de `npm ci` em mcp/)
// Nada sai do computador e a base da pessoa não é tocada: a pasta e a ligação ficam no perfil descartável.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { medir } from './medir.mjs';

const TEMA = process.env.TEMA ?? 'rasa', IDIOMA = process.env.IDIOMA ?? 'pt', en = IDIOMA === 'en';
const T = en
  ? { usar: 'Use Bedrock in the cloud', ligar: 'Connect', juntar: 'Join them', dar: 'Give access', criar: 'Create', copiar: 'Copy', pronto: 'Done', revogar: 'Revoke', agora: 'Sync now', chegou: 'What arrived', desfazer: 'Undo', refazer: 'Redo', guardar: 'Save the choice', desligar: 'Turn off', confirmar: 'Confirm', apagar: 'Delete', trocar: 'Change the key', agente: 'Agent through the site', computador: 'Another computer', nuvem: 'Cloud', emDia: 'up to date', semResposta: 'no answer' }
  : { usar: 'Usar o Bedrock na nuvem', ligar: 'Ligar', juntar: 'Juntar as duas', dar: 'Dar acesso', criar: 'Criar', copiar: 'Copiar', pronto: 'Pronto', revogar: 'Revogar', agora: 'Sincronizar agora', chegou: 'O que chegou', desfazer: 'Desfazer', refazer: 'Refazer', guardar: 'Guardar a escolha', desligar: 'Desligar', confirmar: 'Confirmar', apagar: 'Apagar', trocar: 'Trocar a chave', agente: 'Agente pelo site', computador: 'Outro computador', nuvem: 'Nuvem', emDia: 'em dia', semResposta: 'sem resposta' };

export default async ({ pagina, app, perfil }) => {
  pagina.setDefaultTimeout(10_000);
  // A área de transferência é do computador inteiro: a prova não mexe na da pessoa nem disputa com outra prova ao lado.
  await app.evaluate(({ clipboard }) => { clipboard.writeText = t => { globalThis.copiado = t; }; });
  const saida = resolve(process.argv[2] ?? 'capturas'), relatorio = [];
  mkdirSync(saida, { recursive: true });
  const foto = async (nome, [width, height] = [1440, 900]) => {
    await pagina.setViewportSize({ width, height });
    await pagina.waitForTimeout(450);
    await pagina.screenshot({ path: join(saida, `${TEMA}${en ? '-en' : ''}-${nome}.png`) });
    relatorio.push({ tela: nome, ...(await medir(pagina)) });
    if (width !== 1440) { await pagina.setViewportSize({ width: 1440, height: 900 }); await pagina.waitForTimeout(150); }
  };
  const passo = async (nome, f) => { const t = performance.now(); try { await f(); console.log(`ok  ${nome} (${Math.round(performance.now() - t)} ms)`); } catch (e) { await pagina.screenshot({ path: join(saida, `${TEMA}-ERRO.png`) }).catch(() => {}); console.error(`ERRO ${nome}`); throw e; } };
  const ate = async (f, oque, ms = 20_000) => { const fim = Date.now() + ms; for (;;) { try { const r = await f(); if (r) return r; } catch { /* ainda não */ } if (Date.now() > fim) throw new Error('não aconteceu: ' + oque); await pagina.waitForTimeout(120); } };

  // ---------- O servidor ----------
  const raiz = join(perfil, 'servidor'), pc = join(perfil, 'Bedrock'), la = join(raiz, 'base'), dados = join(raiz, 'dados');
  process.env.BEDROCK_CONFIG = join(raiz, 'config');
  mkdirSync(process.env.BEDROCK_CONFIG, { recursive: true });
  writeFileSync(join(process.env.BEDROCK_CONFIG, 'dono.json'), JSON.stringify({ nome: 'Rita', nomes: ['Rita Prado'] }));
  const { montarBase } = await import('../../site/base-ficticia.mjs');
  const { criarNuvem } = await import('../../nuvem/servidor.mjs');
  const exigir = createRequire(new URL('../../mcp/x.js', import.meta.url)), importar = m => import(pathToFileURL(exigir.resolve('@modelcontextprotocol/sdk/client/' + m)));
  const [{ Client }, { StreamableHTTPClientTransport }] = await Promise.all([importar('index.js'), importar('streamableHttp.js')]);
  await montarBase(pc);
  // A IA de dentro, de mentira: grava o que o roteiro manda, com as ferramentas de verdade.
  let roteiro = async () => {};
  const ia = async ({ ferramentas }) => { await roteiro((nome, v = {}) => ferramentas.find(f => f.nome === nome).fazer(v)); return { modelo: 'roteiro', esforco: '-', custo: 0, turnos: 1 }; };
  const opcoes = { pasta: la, dados, endereco: 'bedrock.teste', seguro: false, ia };
  let nuvem = await criarNuvem(opcoes);
  const endereco = await nuvem.abrir(), chave = nuvem.tokens.criar('Computador da Rita', 'dono');
  const usar = async (token, nome, args) => {
    const c = new Client({ name: 'teste', version: '1' });
    await c.connect(new StreamableHTTPClientTransport(new URL(endereco + '/mcp'), { requestInit: { headers: { Authorization: 'Bearer ' + token } } }));
    try { const r = await c.callTool({ name: nome, arguments: args }); assert.ok(!r.isError, r.content[0].text); return r.content[0].text; } finally { await c.close(); }
  };
  const arquivos = (dir, rel = '') => readdirSync(join(dir, rel), { withFileTypes: true }).flatMap(d => { const r = rel ? rel + '/' + d.name : d.name; return d.isDirectory() ? arquivos(dir, r) : r.endsWith('.md') || /^\.bedrock\/(entidades\.json|estado\/)/.test(r) ? [r] : []; }).sort();
  const iguais = () => { const a = arquivos(pc), b = arquivos(la); return a.join() === b.join() && a.every(r => readFileSync(join(pc, r)).equals(readFileSync(join(la, r)))); };
  const estado = (dir, slug) => readFileSync(join(dir, '.bedrock', 'estado', slug + '.json'), 'utf8');
  const abertos = () => { const d = join(pc, '.bedrock', 'conflitos'); return existsSync(d) ? readdirSync(d).filter(f => JSON.parse(readFileSync(join(d, f), 'utf8')).situacao === 'aberto').length : 0; };

  // ---------- O app ----------
  const nv = pagina.locator('.aj-corpo'), botao = (nome, onde = nv) => onde.getByRole('button', { name: nome, exact: true });
  const chaveLiga = pagina.getByRole('switch', { name: T.usar });
  const ajustes = async () => { await pagina.keyboard.press('Control+,'); await pagina.locator('.aj-lateral .aj-item', { hasText: new RegExp('^' + T.nuvem + '$') }).click(); await chaveLiga.waitFor(); };
  const fecharAjustes = async () => { await pagina.keyboard.press('Escape'); await pagina.locator('.aj-janela').waitFor({ state: 'detached' }); };
  const chegou = async () => { await pagina.locator('.lado-cheio .ent', { hasText: T.chegou }).click(); await pagina.locator('.pend').waitFor(); };
  const linha = texto => pagina.locator('.pend-linha', { hasText: texto }).first();
  const painel = pagina.locator('.pend-grade.com-painel .pend-painel');
  const agora = () => pagina.evaluate(() => window.bedrock.nuvemAgora(false));
  const menuSim = async nome => { await pagina.locator('.menu.aberto:visible .perigo-menu', { hasText: nome }).click(); };
  const semAviso = async () => { await pagina.locator('.aviso-criado .btn').first().click({ timeout: 400 }).catch(() => {}); };

  await pagina.setViewportSize({ width: 1440, height: 900 });
  await pagina.fill('input[name=nome]', 'Rita Prado');
  await pagina.locator('button[type=submit]').click();
  await pagina.waitForSelector('.lado');
  await pagina.evaluate(x => window.bedrock.salvarAjustes(x), { tema: TEMA, idioma: IDIOMA });
  await pagina.reload();
  await pagina.waitForSelector('.lado');
  await pagina.waitForTimeout(500);

  await passo('desligada: nada na lateral, e as Configurações explicam', async () => {
    assert.equal(await pagina.locator('.lado-cheio .ent', { hasText: T.chegou }).count(), 0);
    await ajustes();
    assert.equal(await chaveLiga.getAttribute('aria-checked'), 'false');
    await foto('01-desligada');
    assert.ok(!existsSync(join(perfil, 'config', 'nuvem')), 'desligada não cria nada');
  });

  await passo('o que não serve não liga: chave curta, endereço sem https, chave errada, endereço que não é uma nuvem', async () => {
    await chaveLiga.click();
    const tentar = async (e, c) => { await pagina.fill('#nv-end', e); await pagina.fill('#nv-chave', c); await botao(T.ligar).click(); return (await pagina.locator('.nv-erro').innerText()).trim(); };
    const erros = [await tentar(endereco, 'bdk_curta'), await tentar('http://exemplo.com', chave), await tentar(endereco, 'bdk_' + 'x'.repeat(43))];
    assert.equal(new Set(erros).size, 3, erros.join(' | '));
    assert.ok(erros.every(x => !/Error|remote method|zod|\{/.test(x)), erros.join(' | '));
    await foto('02-ligar');
    await foto('02-ligar-estreita', [760, 720]);
    assert.equal((await pagina.evaluate(() => window.bedrock.nuvemEstado())).ligada, false);
  });

  await passo('ligar sobe a base inteira, e a chave não fica à vista', async () => {
    await pagina.fill('#nv-end', endereco); await pagina.fill('#nv-chave', chave); await botao(T.ligar).click();
    await pagina.locator('.aj-estado.ok').first().waitFor();
    await ate(iguais, 'as duas pastas iguais');
    const lig = join(perfil, 'config', 'nuvem'), guardado = readFileSync(join(lig, readdirSync(lig)[0], 'token'), 'utf8');
    if (process.platform === 'win32') assert.ok(!guardado.includes(chave));
    assert.ok(!(await pagina.content()).includes(chave));
    await semAviso();
    await foto('03-ligada');
    await foto('03-ligada-estreita', [760, 720]);
  });

  let tk, senha;
  await passo('dar acesso: a chave aparece uma vez, copia, e o Claude grava com ela', async () => {
    await botao(T.dar).click();
    await foto('04-dar'); await foto('04-dar-minima', [480, 640]);
    await pagina.fill('#nv-nome', 'Claude do trabalho'); await botao(T.criar).click();
    tk = (await pagina.locator('.nv-segredo code').innerText()).trim();
    assert.match(tk, /^bdk_[\w-]{43}$/);
    await botao(T.copiar).click();
    assert.equal(await app.evaluate(() => globalThis.copiado), tk);
    await foto('05-chave');
    await botao(T.pronto).click();
    assert.ok(!(await pagina.content()).includes(tk));
    // Nome repetido é recusado com uma frase, e o agente do site recebe uma senha.
    await botao(T.dar).click(); await pagina.fill('#nv-nome', 'Claude do trabalho'); await botao(T.criar).click();
    await pagina.locator('.nv-erro').waitFor();
    await botao(T.computador).click(); await foto('04b-computador');
    await botao(T.agente).click(); await pagina.fill('#nv-nome', 'Duet'); await botao(T.criar).click();
    senha = (await pagina.locator('.nv-segredo code').innerText()).trim();
    assert.ok(senha.length > 15 && !senha.startsWith('bdk_'));
    await foto('05b-senha');
    await botao(T.pronto).click();
    await fecharAjustes();
    await usar(tk, 'anotar', { entidade: 'padaria-mare/entregas', tipo: 'decisao', texto: 'O pedido mínimo para entrega passa a ser de R$ 180 a partir de janeiro.', quem: 'Dora' });
    await usar(tk, 'escrever', { titulo: 'Lista da reforma', entidade: 'casa/reforma-da-cozinha', conteudo: '# Lista da reforma\n\n- Azulejo verde claro, 12 m²\n- Torneira alta\n' });
  });

  await passo('a entrega do agente do site vira gravação, e a pergunta aparece', async () => {
    roteiro = async u => { await u('anotar', { projeto: 'padaria-mare/loja-do-centro', tipo: 'fato', texto: 'A Loja do Centro vendeu 260 pães no sábado.', trecho: 'vendeu 260 pães no sábado' }); await u('terminar'); };
    nuvem.site.entregar('Duet', { texto: 'A Loja do Centro vendeu 260 pães no sábado.' });
    await nuvem.site.esperar();
    roteiro = async u => { await u('perguntar', { pergunta: 'De qual das duas lojas é o toldo?', opcoes: ['Loja da Vila', 'Loja do Centro'], trecho: 'o toldo chega na terça' }); await u('terminar'); };
    nuvem.site.entregar('Duet', { texto: 'O toldo chega na terça.' });
    await nuvem.site.esperar();
    assert.deepEqual(nuvem.site.entregas.lista().map(e => e.situacao), ['pronta', 'pergunta'], JSON.stringify(nuvem.site.entregas.lista().map(e => e.rodadas)));
    await agora();
    await chegou();
    await linha('R$ 180').waitFor();
    assert.equal(await pagina.locator('.pend-linha').count(), 4);
    await foto('06-chegou');
    await linha('toldo').click(); await painel.waitFor(); await foto('07-pergunta');
    await linha('260 pães').click(); await painel.locator('summary').click(); await foto('08-entrega');
  });

  await passo('desfazer e refazer valem nos dois lados', async () => {
    await linha('R$ 180').click();
    await foto('09-gravacao');
    // Teclado: Esc fecha e devolve o foco à linha; Enter abre; a seta troca o painel; o anel do foco aparece.
    const chaveFocada = () => pagina.evaluate(() => document.activeElement?.dataset.chave ?? null);
    await painel.getByRole('button').first().focus(); await pagina.keyboard.press('Escape'); await painel.waitFor({ state: 'detached' });
    const daqui = await chaveFocada(); assert.ok(daqui, 'o foco voltou à linha');
    await pagina.keyboard.press('Enter'); await painel.waitFor();
    await pagina.keyboard.press('ArrowUp'); assert.notEqual(await chaveFocada(), daqui, 'a seta andou');
    assert.ok(await pagina.evaluate(() => { const s = getComputedStyle(document.activeElement); return s.outlineStyle !== 'none' || s.boxShadow !== 'none'; }), 'o foco aparece');
    await pagina.keyboard.press('ArrowDown'); assert.equal(await chaveFocada(), daqui);
    await foto('09-gravacao-estreita', [760, 720]);
    await painel.getByRole('button', { name: T.desfazer, exact: true }).click();
    await painel.getByRole('button', { name: T.refazer, exact: true }).waitFor();
    assert.ok(!estado(la, 'padaria-mare-entregas').includes('R$ 180'));
    await ate(() => !estado(pc, 'padaria-mare-entregas').includes('R$ 180'), 'o PC sem a decisão');
    await semAviso(); await foto('10-desfeita');
    await painel.getByRole('button', { name: T.refazer, exact: true }).click();
    await painel.getByRole('button', { name: T.desfazer, exact: true }).waitFor();
    await ate(() => estado(pc, 'padaria-mare-entregas').includes('R$ 180'), 'o PC com a decisão de volta');
    // Esc fecha o painel e devolve o foco à linha; o segundo sobe para a Início.
    await pagina.keyboard.press('Escape'); await painel.waitFor({ state: 'detached' });
  });

  await passo('quem disse aparece no projeto e na busca', async () => {
    await pagina.keyboard.press('Control+k'); await pagina.waitForSelector('.busca-caixa input'); await pagina.keyboard.type('pedido mínimo');
    await pagina.locator('.busca-item', { hasText: 'R$ 180' }).first().waitFor();
    assert.match(await pagina.locator('.busca-item', { hasText: 'R$ 180' }).first().innerText(), /Dora/);
    await foto('11-busca');
    await pagina.locator('.busca-item', { hasText: 'R$ 180' }).first().click();
    await pagina.locator('.afirma li').first().waitFor();
    assert.match(await pagina.locator('.afirma li', { hasText: 'R$ 180' }).innerText(), /Dora/);
    await pagina.locator('.afirma').scrollIntoViewIfNeeded();
    await foto('12-quem-disse');
  });

  const nota = r => arquivos(r).find(x => x.endsWith('Lista da reforma.md'));
  const trocar = (dir, rel, a, b) => { const f = join(dir, rel), t = readFileSync(f, 'utf8'); assert.ok(t.includes(a), `${rel} sem "${a}"`); writeFileSync(f, t.replace(a, b)); };
  await passo('o mesmo lugar mudado nos dois lados: a pessoa escolhe por trecho, desfaz, e a nuvem recebe', async () => {
    // Do outro lado muda pelo motor do servidor; aqui, na pasta, como faria um editor.
    await usar(tk, 'editar', { nota: 'Lista da reforma', modo: 'substituir_trecho', de: '- Azulejo verde claro, 12 m²', para: '- Azulejo branco, 15 m²' });
    trocar(pc, nota(pc), '- Azulejo verde claro, 12 m²', '- Azulejo azul, 12 m²');
    await agora();
    await ate(() => abertos() === 1, 'um conflito aberto');
    assert.match(readFileSync(join(pc, nota(pc)), 'utf8'), /Azulejo azul/);
    await ajustes(); await foto('13-ajustes-conflito'); await fecharAjustes();
    await chegou();
    assert.equal(await pagina.locator('.lado-cheio .ent', { hasText: T.chegou }).locator('.qtd').innerText(), '1');
    await linha('Lista da reforma').click(); await painel.locator('.chg-lado').first().waitFor();
    await foto('14-duas-versoes');
    await foto('14-duas-versoes-estreita', [760, 720]);
    await painel.locator('.chg-lado', { hasText: 'Azulejo branco' }).click();
    await painel.getByRole('button', { name: T.guardar }).click();
    await ate(() => /Azulejo branco/.test(readFileSync(join(pc, nota(pc)), 'utf8')) && abertos() === 0, 'a versão da nuvem na nota');
    await pagina.locator('.aviso-criado').getByRole('button', { name: T.desfazer }).click();
    await ate(() => /Azulejo azul/.test(readFileSync(join(pc, nota(pc)), 'utf8')) && abertos() === 1, 'a escolha desfeita');
    await linha('Lista da reforma').waitFor();
    await linha('Lista da reforma').click();
    await painel.locator('.chg-lado', { hasText: 'Azulejo branco' }).click();
    await painel.getByRole('button', { name: T.guardar }).click();
    await ate(() => abertos() === 0, 'a escolha guardada');
    await agora(); await ate(iguais, 'os dois lados iguais de novo');
  });

  await passo('revogar corta na hora', async () => {
    await ajustes();
    const li = pagina.locator('.nv-lista li', { hasText: 'Claude do trabalho' });
    await li.getByRole('button').click(); await foto('15-revogar'); await menuSim(T.revogar);
    await li.waitFor({ state: 'detached' });
    await assert.rejects(usar(tk, 'escopo', {}));
  });

  await passo('sem o servidor ele espera; com o servidor de volta, segue sozinho', async () => {
    const porta = Number(new URL(endereco).port);
    await nuvem.fechar();
    await botao(T.agora).click();
    await pagina.locator('.aj-estado', { hasText: T.semResposta }).waitFor({ timeout: 30_000 });
    await foto('16-sem-resposta');
    nuvem = await criarNuvem(opcoes);
    await nuvem.abrir(porta);
    await botao(T.agora).click();
    await pagina.locator('.aj-estado.ok', { hasText: T.emDia }).first().waitFor({ timeout: 30_000 });
  });

  await passo('a chave deste computador revogada: para, avisa, e uma nova retoma', async () => {
    nuvem.tokens.revogar('Computador da Rita');
    await botao(T.agora).click();
    await botao(T.trocar).waitFor(); await semAviso(); await foto('17-chave-recusada');
    await botao(T.trocar).click();
    assert.equal(await pagina.inputValue('#nv-end'), endereco);
    await pagina.fill('#nv-chave', nuvem.tokens.criar('Computador novo', 'dono'));
    await pagina.locator('#nv-ligar button[type=submit]').click();
    await pagina.locator('.aj-estado.ok', { hasText: T.emDia }).first().waitFor();
  });

  await passo('uma pasta que some para a sincronia antes de apagar; desligar e ligar traz de volta', async () => {
    const extra = join(pc, 'Entrada'), n = 60;
    mkdirSync(extra, { recursive: true });
    for (let i = 0; i < n; i++) writeFileSync(join(extra, `Recibo ${i}.md`), `---\nid: entrada/recibo-${i}\n---\n# Recibo ${i}\n\nPago em dinheiro, número ${i * 7919}.\n`);
    await pagina.waitForTimeout(600);
    await agora(); await ate(iguais, 'os recibos dos dois lados');
    for (const f of readdirSync(extra)) if (f.startsWith('Recibo')) rmSync(join(extra, f));
    await botao(T.agora).click();
    await botao(T.confirmar).waitFor({ timeout: 30_000 }); await semAviso(); await foto('18-apagaria');
    assert.ok(arquivos(la).filter(x => /Recibo/.test(x)).length === n, 'nada saiu da nuvem');
    await chaveLiga.click(); await foto('19-desligar'); await menuSim(T.desligar);
    await ate(async () => (await chaveLiga.getAttribute('aria-checked')) === 'false', 'desligada');
    assert.ok(!existsSync(join(perfil, 'config', 'nuvem')) || !readdirSync(join(perfil, 'config', 'nuvem')).length, 'a ligação saiu');
    await chaveLiga.click();
    await pagina.fill('#nv-end', endereco); await pagina.fill('#nv-chave', nuvem.tokens.criar('Computador de novo', 'dono')); await botao(T.ligar).click();
    await Promise.race([pagina.locator('.aj-estado.ok').first().waitFor(), botao(T.juntar).waitFor()]);
    if (await botao(T.juntar).count()) { await foto('20-juntar'); await botao(T.juntar).click(); }
    await pagina.locator('.aj-estado.ok').first().waitFor();
    await ate(() => arquivos(pc).filter(x => /Recibo/.test(x)).length === n, 'os recibos de volta');
    await ate(iguais, 'os dois lados iguais');
  });

  await passo('desligar não apaga nada, e a lateral volta ao que era', async () => {
    const antes = arquivos(pc).length;
    await chaveLiga.click(); await menuSim(T.desligar);
    await ate(async () => (await chaveLiga.getAttribute('aria-checked')) === 'false', 'desligada');
    assert.equal(arquivos(pc).length, antes); assert.ok(arquivos(la).length >= antes);
    await fecharAjustes();
    assert.equal(await pagina.locator('.lado-cheio .ent', { hasText: T.chegou }).count(), 0);
  });
  await nuvem.fechar();
  writeFileSync(join(saida, `relatorio-${TEMA}${en ? '-en' : ''}.json`), JSON.stringify(relatorio, null, 1));
  const ruins = relatorio.flatMap(r => (r.contraste ?? []).map(c => ({ tela: r.tela, ...c }))), sobras = relatorio.filter(r => r.sobra.length).map(r => ({ tela: r.tela, sobra: r.sobra }));
  console.log('contraste baixo:', ruins.length, JSON.stringify(ruins.slice(0, 12)), '\nsobras:', JSON.stringify(sobras).slice(0, 600));
};
