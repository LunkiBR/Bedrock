// Passos do ver.mjs que fotografam todas as telas do app, em claro e escuro e em três larguras de janela, com a base vazia, a de exemplo e uma cheia.
// Uso: node scripts/ver.mjs <pasta> scripts/telas.mjs   (TEMAS=rasa,abissal  JANELAS=grande,media,estreita  TELAS=inicio,grafo  PULAR_CHEIA=1)
// Cada foto sai com o nome <tema>-<janela>-<tela>.png. No fim, imprime o contraste medido e as sobras laterais (medir.mjs).
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { medir } from './medir.mjs';

const lista = (nome, padrao) => (process.env[nome] ? process.env[nome].split(',') : padrao);
const TEMAS = lista('TEMAS', ['rasa', 'abissal']);
const JANELAS = { grande: [1440, 900], media: [1080, 680], estreita: [760, 720] };
const nomesJanelas = lista('JANELAS', Object.keys(JANELAS));
const soTelas = lista('TELAS', null);

const dia = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const aberto = (id, texto, data = dia(-3)) => ({ id, tipo: 'intencao', texto, quemDisse: 'Marina', firmeza: 'dito', origem: 'lido', data, validaAte: null });
const br = iso => iso.split('-').reverse().slice(0, 2).join('/');
const ESTADOS = {
  forno: ['Forno Bom Pizzaria', [aberto('forno-a-1', `Enviar a proposta revisada até ${br(dia(2))}. O dono pediu o valor separado por loja.`), aberto('forno-a-2', 'Aguardando Júlia mandar as fotos do cardápio.'), aberto('forno-a-3', 'Decidir se o pedido por mensagem entra na primeira versão.')]],
  bedrock: ['Bedrock', [aberto('bedrock-a-1', `Escolher o nome da próxima versão até ${br(dia(5))}.`), aberto('bedrock-a-2', 'Testar o leitor de PDF com um contrato escaneado.'), aberto('bedrock-a-3', 'Aguardando Caio revisar o texto da página inicial.')]],
  dissertacao: ['Dissertação', [aberto('dissertacao-a-1', `Entregar o capítulo 2 até ${br(dia(-1))}. A orientadora quer ver o método antes das entrevistas.`), aberto('dissertacao-a-2', 'Escolher entre entrevista gravada e diário de uso.')]]
};

// Uma base cheia, toda inventada: para ver a lateral comprida, listas longas e o grafo com muitas ligações.
function baseCheia() {
  const agora = new Date().toISOString(), antigo = new Date(Date.now() - 12 * 864e5).toISOString();
  const cores = ['azul', 'anil', 'roxo', 'ameixa', 'vinho', 'ferrugem', 'ocre', 'musgo', 'pinho', 'agua'];
  const icones = ['clientes', 'pessoal', 'coletivo', 'leituras', 'empresa', 'reunioes', 'saude', 'estagio'];
  const nomes = ['Casa e reforma', 'Consultoria', 'Pós em dados', 'Voluntariado', 'Escritório', 'Leituras', 'Saúde', 'Viagens'];
  const obras = ['Cozinha nova', 'Horta do quintal', 'Site da padaria', 'Painel de vendas', 'Curso de estatística', 'Mapa de bairros', 'Oficina de escrita', 'Orçamento anual', 'Arquivo de fotos', 'Rotina de treino', 'Trilha do litoral', 'Clube de leitura'];
  const ents = [], raizes = [];
  let k = 0;
  nomes.forEach((nome, i) => {
    const fid = 'cheia-' + i, filhos = [];
    for (let p = 0; p < 3 + (i * 5) % 6; p++) {
      const pid = fid + '-p' + p, notas = [], titulo = obras[k++ % obras.length] + (k > obras.length ? ' ' + Math.ceil(k / obras.length) : '');
      for (let n = 0; n < 2 + (p * 3 + i) % 7; n++) {
        const nid = pid + '/n' + n;
        notas.push(nid);
        ents.push({ id: nid, tipo: 'nota', titulo: ['Visão geral', 'Decisões', 'Próximos passos', 'Contatos', 'Orçamento', 'Referências', 'Diário', 'Ideias soltas'][n], frase: 'Resumo curto do que esta nota guarda.', filhos: [], casa: pid, itens: [], criadaEm: antigo, mudouEm: n === 0 ? agora : antigo, facetas: { tecnica: [['Entrevista', 'Planilha', 'Protótipo'][(i + n) % 3]] }, conteudo: '## Contexto\n\nTexto de exemplo que cita [[' + obras[(k + n) % obras.length] + ']] e deixa **claro** o que foi combinado.\n\n- Primeiro ponto\n- Segundo ponto\n' });
      }
      filhos.push(pid);
      ents.push({ id: pid, tipo: 'projeto', titulo, frase: 'O que este projeto entrega, em uma frase.', icone: ['novo-projeto', 'financas', 'estudio', 'bedrock'][p % 4], cor: cores[(i + p) % 10], filhos: notas, casa: fid, itens: p === 0 ? [['firme', 'Orçamento aprovado'], ['conflito', 'Duas datas para a entrega']] : [], atividade: p % 3 ? 'parado' : 'hoje', criadaEm: antigo, mudouEm: p % 3 ? antigo : agora });
    }
    raizes.push(fid);
    ents.push({ id: fid, tipo: 'frente', titulo: nome, frase: 'Uma frente de exemplo, com projetos e notas inventados.', icone: icones[i], cor: cores[i], filhos, casa: 'frentes', itens: [], criadaEm: antigo, mudouEm: agora });
  });
  return { ents, raizes };
}

export default async ({ pagina, foto: _f, perfil }) => {
  const pasta = resolve(process.argv[2] ?? 'capturas');
  await mkdir(pasta, { recursive: true });
  const relatorio = [];
  const querem = tela => !soTelas || soTelas.includes(tela);
  let tema = 'abissal';
  const tirar = async (tela, { medirTela = true, espera = 350, janelas = nomesJanelas, antes } = {}) => {
    if (soTelas && !soTelas.includes(tela)) return;
    for (const j of janelas) {
      if (!JANELAS[j]) continue;
      const [width, height] = JANELAS[j];
      await pagina.setViewportSize({ width, height });
      await pagina.mouse.move(width - 3, height - 3);
      await antes?.();
      await pagina.waitForTimeout(espera);
      await pagina.screenshot({ path: join(pasta, `${tema}-${j}-${tela}.png`) });
      if (medirTela) relatorio.push({ tela, tema, janela: j, ...(await medir(pagina)) });
    }
    await pagina.setViewportSize({ width: 1440, height: 900 });
  };
  const ajustarTema = async t => {
    tema = t;
    await pagina.evaluate(async x => { await window.bedrock.salvarAjustes({ tema: x }); }, t);
    await pagina.reload();
    await pagina.waitForSelector('.app');
    await pagina.waitForTimeout(400);
  };
  const ir = async rotulo => { await pagina.locator('.lado-cheio .ent', { hasText: rotulo }).first().click(); await pagina.waitForTimeout(600); };
  const abrirPorBusca = async nome => {
    await pagina.keyboard.press('Control+k');
    await pagina.waitForSelector('.busca-caixa input');
    await pagina.keyboard.type(nome);
    await pagina.waitForTimeout(350);
    // O resultado com esse nome exato; sem ele, o primeiro da lista.
    const exato = pagina.locator('.busca-item .bt > span:first-child', { hasText: new RegExp('^' + nome + '$') }).first();
    if (await exato.count()) await exato.click(); else await pagina.keyboard.press('Enter');
    await pagina.waitForTimeout(650);
  };

  await pagina.setViewportSize({ width: 1440, height: 900 });
  for (const t of TEMAS) { await ajustarTema(t); await tirar('00-entrar'); }
  await pagina.fill('input[name=nome]', 'Marina Duarte');
  await pagina.fill('input[name=email]', 'marina@exemplo.com');
  await pagina.locator('button[type=submit]').click();
  await pagina.waitForSelector('.lado');
  for (const t of TEMAS) {
    await ajustarTema(t);
    await tirar('01-inicio-vazio');
    if (!soTelas || soTelas.some(x => /vazi/.test(x))) {
      await ir('Grafo'); await tirar('02-grafo-vazio', { janelas: ['grande'] });
      await ir('Pendências'); await tirar('03-pendencias-vazia', { janelas: ['grande'] });
    }
  }

  await pagina.evaluate(async () => { await window.bedrock.exemplo(); });
  const interna = join(perfil, 'Bedrock', '.bedrock', 'estado');
  await mkdir(interna, { recursive: true });
  for (const [id, [titulo, emAberto]] of Object.entries(ESTADOS)) await writeFile(join(interna, id + '.json'), JSON.stringify({ versao: 1, projeto: id, titulo, atualizado: dia(0), resumo: '', emAberto }, null, 2));

  for (const t of TEMAS) {
    await ajustarTema(t);
    await tirar('10-inicio');
    if (!soTelas || soTelas.includes('10b-inicio-rolado')) { await pagina.evaluate(() => document.querySelector('main.tela').scrollTo(0, 620)); await tirar('10b-inicio-rolado', { janelas: ['grande'] }); }
    await abrirPorBusca('Coletivo de IA'); await tirar('11-frente');
    if (querem('11b-propriedades')) { await pagina.locator('.config-btn').click(); await tirar('11b-propriedades', { janelas: ['grande'] }); await pagina.keyboard.press('Escape'); }
    await abrirPorBusca('Forno Bom'); await tirar('12-projeto');
    await abrirPorBusca('Decisões técnicas'); await tirar('13-nota');
    await abrirPorBusca('Júlia'); await tirar('14-pessoa', { janelas: ['grande'] });
    await ir('Pendências'); await tirar('15-pendencias');
    await pagina.locator('.pend-linha').first().click(); await tirar('16-pendencia-aberta');
    await ir('Grafo'); await tirar('17-grafo-faixas');
    if (querem('17b-grafo-ligacoes')) { await tirar('17b-grafo-ligacoes', { janelas: ['grande'], espera: 700, antes: async () => { await pagina.locator('.gr-proj', { hasText: 'Forno Bom' }).first().hover(); } }); }
    await pagina.locator('.gr-cab-btn').first().click().catch(() => {}); await tirar('18-grafo-frente-aberta', { janelas: ['grande'] });
    await pagina.locator('.or-modo button', { hasText: 'Oráculo' }).click(); await tirar('19-grafo-oraculo', { espera: 1400 });
    if (querem('19b-oraculo-arvore')) { await pagina.locator('.or-modo button', { hasText: 'Árvore' }).click(); await tirar('19b-oraculo-arvore', { janelas: ['grande'], espera: 3600 }); }
    await ir('Início');
    await pagina.keyboard.press('Control+k'); await pagina.waitForTimeout(300); await tirar('20-busca');
    await pagina.keyboard.type('pesquisa'); await pagina.waitForTimeout(400); await tirar('21-busca-resultados', { janelas: ['grande'] });
    await pagina.keyboard.press('Control+a'); await pagina.keyboard.type('zzxq'); await pagina.waitForTimeout(400); await tirar('22-busca-nada', { janelas: ['grande'] });
    await pagina.keyboard.press('Escape');
    await pagina.keyboard.press('Control+,'); await pagina.waitForSelector('.aj-janela');
    const secoes = await pagina.locator('.aj-item').allTextContents();
    for (const [i, s] of secoes.entries()) { await pagina.locator('.aj-item').nth(i).click(); await tirar('30-ajustes-' + s.toLowerCase().normalize('NFD').replace(/[^a-z]+/g, ''), { janelas: i === 0 ? nomesJanelas : ['grande'], espera: 450 }); }
    await pagina.keyboard.press('Escape');
    await pagina.locator('.lado-cheio [data-novo]').click(); await tirar('40-menu-novo', { janelas: ['grande'] }); await pagina.keyboard.press('Escape');
    await pagina.locator('.lado-cheio .conta').click(); await tirar('41-menu-conta', { janelas: ['grande'] }); await pagina.keyboard.press('Escape');
    await pagina.keyboard.press('Control+b'); await tirar('42-lateral-recolhida', { janelas: ['grande'] }); await pagina.keyboard.press('Control+b');
    if (nomesJanelas.includes('estreita')) {
      await pagina.setViewportSize({ width: 760, height: 720 }); await pagina.waitForTimeout(400);
      await pagina.keyboard.press('Control+b'); await tirar('43-gaveta', { janelas: ['estreita'] });
      await pagina.setViewportSize({ width: 760, height: 720 }); await pagina.keyboard.press('Escape');
      await pagina.setViewportSize({ width: 1440, height: 900 });
    }
  }

  if (!process.env.PULAR_CHEIA) {
    const { ents, raizes } = baseCheia();
    await pagina.evaluate(async ({ ents, raizes }) => {
      const b = await window.bedrock.ler();
      await window.bedrock.mudar({ rotulo: 'Base cheia', entidades: Object.fromEntries(ents.map(e => [e.id, e])), raizFrentes: [...b.raizFrentes, ...raizes] });
    }, { ents, raizes });
    for (const t of TEMAS) {
      await ajustarTema(t);
      await tirar('50-cheia-inicio');
      await abrirPorBusca('Consultoria'); await tirar('51-cheia-frente', { janelas: ['grande'] });
      await ir('Grafo'); await tirar('52-cheia-grafo');
      if (querem('52b-cheia-ligacoes')) await tirar('52b-cheia-ligacoes', { janelas: ['grande'], espera: 700, antes: async () => { await pagina.locator('.gr-proj', { hasText: 'Site da padaria' }).first().hover(); } });
      await pagina.locator('.or-modo button', { hasText: 'Oráculo' }).click(); await tirar('53-cheia-oraculo', { janelas: ['grande'], espera: 2400 });
      const rotulo = nome => pagina.locator('.or-rotulos button', { hasText: nome }).first();
      if (querem('53b-cheia-oraculo-foco')) { await tirar('53b-cheia-oraculo-foco', { janelas: ['grande'], espera: 700, antes: () => rotulo('Consultoria').hover() }); await pagina.mouse.move(700, 880); }
      if (querem('53c-cheia-oraculo-frente')) { await rotulo('Consultoria').click(); await tirar('53c-cheia-oraculo-frente', { janelas: ['grande'], espera: 1600 }); await pagina.keyboard.press('Escape'); await pagina.waitForTimeout(1200); }
      if (querem('53d-cheia-arvore')) { await pagina.locator('.or-modo button', { hasText: 'Árvore' }).click(); await tirar('53d-cheia-arvore', { janelas: ['grande'], espera: 3600 }); }
      await ir('Início');
    }
  }
  await writeFile(join(pasta, 'medidas.json'), JSON.stringify(relatorio, null, 1));
  const ruins = relatorio.flatMap(r => r.contraste.map(c => ({ ...c, onde: `${r.tema} ${r.janela} ${r.tela}` })));
  const sobras = relatorio.filter(r => r.sobra.length);
  console.log(`${relatorio.length} telas medidas, ${ruins.length} textos abaixo do contraste, ${sobras.length} telas com sobra lateral`);
  const porClasse = new Map();
  for (const c of ruins) { const k = `${c.onde.split(' ')[0]} ${c.quem}`; const v = porClasse.get(k) ?? { n: 0, pior: 99, ex: c.texto, onde: c.onde }; v.n++; if (c.razao < v.pior) { v.pior = c.razao; v.onde = c.onde; v.ex = c.texto; } porClasse.set(k, v); }
  for (const [k, v] of [...porClasse].sort((a, b) => a[1].pior - b[1].pior).slice(0, 40)) console.log(`  ${v.pior.toFixed(2)}  ${k}  x${v.n}  "${v.ex}"  (${v.onde})`);
  for (const r of sobras.slice(0, 12)) console.log('  sobra:', r.tema, r.janela, r.tela, r.sobra.slice(0, 3).join(' | '));
};
