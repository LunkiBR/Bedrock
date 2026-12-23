// Abre o app construído (out/) num perfil descartável, executa passos e tira capturas. Para conferir telas sem mexer nos dados reais.
// Uso: node scripts/ver.mjs <pasta-de-saida> [passos.mjs]   (SAIDA=out-x usa um build feito com --outDir out-x)
// A janela abre fora da tela (BEDROCK_OCULTA); VER_VISIVEL=1 mostra. A pasta do Bedrock fica em <perfil>/Bedrock (BEDROCK_PASTA) e a ligação com a nuvem em <perfil>/config (BEDROCK_CONFIG).
// O app não liga o daemon do MCP para essa pasta descartável (BEDROCK_SEM_DAEMON); VER_DAEMON=1 liga, e quem ligou desliga.
// passos.mjs exporta default async ({ pagina, foto, app }) => {}
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { _electron as electron } from '@playwright/test';

const saida = resolve(process.argv[2] ?? 'capturas');
const perfil = mkdtempSync(join(tmpdir(), 'bedrock-ver-'));
const app = await electron.launch({ args: [process.env.SAIDA ? join(process.env.SAIDA, 'main/index.js') : '.', '--user-data-dir=' + perfil], env: { ...process.env, BEDROCK_OCULTA: process.env.VER_VISIVEL === '1' ? '0' : '1', BEDROCK_PASTA: join(perfil, 'Bedrock'), BEDROCK_CONFIG: join(perfil, 'config'), BEDROCK_SEM_DAEMON: process.env.VER_DAEMON === '1' ? '0' : '1' }, cwd: resolve(import.meta.dirname, '..') });
const pagina = await app.firstWindow();
const erros = [];
pagina.on('console', m => { if (m.type() === 'error') erros.push(m.text()); });
pagina.on('pageerror', e => erros.push(String(e)));
await pagina.setViewportSize({ width: 1320, height: 900 });
// O Playwright finge um sistema claro; sem isso o tema "sistema" não acompanha o Windows nas capturas.
await pagina.emulateMedia({ colorScheme: null });
await pagina.waitForSelector('.app');
let n = 0;
const foto = async nome => { await pagina.waitForTimeout(250); await pagina.screenshot({ path: join(saida, String(++n).padStart(2, '0') + '-' + nome + '.png') }); };
try {
  if (process.argv[3]) await (await import(pathToFileURL(resolve(process.argv[3])).href)).default({ pagina, foto, app, perfil });
  else await foto('inicio');
} finally {
  console.log(erros.length ? 'ERROS NO CONSOLE:\n' + erros.join('\n') : 'console limpo');
  await app.close();
}
