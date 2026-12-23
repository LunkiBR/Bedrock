// O protótipo em um comando: node site/prototipo.mjs [--porta 4380]
// As entregas são processadas pela assinatura do Claude Code deste computador: --modelo haiku --esforco medium.
// Monta a base fictícia do zero numa pasta temporária, cria as contas e abre o site só neste computador. Nada daqui toca a base real.
import { randomBytes } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export async function abrirPrototipo({ raiz, porta = 0, agentes = ['Instinct', 'Muse', 'Duet'], ia = null }) {
  // O nome do dono vem daqui, não do ~/.config/bedrock de quem roda; vale para o motor também.
  const dados = join(raiz, 'site'), pasta = join(raiz, 'Bedrock');
  process.env.BEDROCK_CONFIG = dados;
  const { montarBase, DONA } = await import('./base-ficticia.mjs');
  const { criarSite } = await import('./servidor.mjs');
  mkdirSync(dados, { recursive: true });
  writeFileSync(join(dados, 'dono.json'), JSON.stringify({ nome: DONA, nomes: [DONA, 'Rita Prado'] }));
  montarBase(pasta);
  const site = await criarSite({ pasta, dados, dono: DONA, ia });
  const senhas = {};
  for (const nome of [...agentes, DONA]) {
    senhas[nome] = randomBytes(9).toString('base64url');
    site.contas.criar({ nome, senha: senhas[nome], dono: nome === DONA });
  }
  return { site, pasta, dados, senhas, endereco: await site.abrir(porta) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const raiz = join(tmpdir(), 'bedrock-site-prototipo'), arg = (nome, padrao) => { const i = process.argv.indexOf(`--${nome}`); return i > 0 ? process.argv[i + 1] : padrao; };
  rmSync(raiz, { recursive: true, force: true });
  const { iaClaude } = await import('./interna.mjs');
  const p = await abrirPrototipo({ raiz, porta: Number(arg('porta', 4380)), ia: iaClaude({ modelo: arg('modelo'), esforco: arg('esforco') }) });
  console.log(`Site do Bedrock para agentes (base fictícia, só neste computador)\n\n  ${p.endereco}\n\nContas de teste, novas a cada vez:`);
  for (const [nome, senha] of Object.entries(p.senhas)) console.log(`  ${nome.padEnd(9)} ${senha}`);
  console.log(`\nBase: ${p.pasta}\nCtrl+C para parar.`);
}
