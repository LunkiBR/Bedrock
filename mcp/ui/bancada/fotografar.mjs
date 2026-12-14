// Fotografa cada caso da bancada num PNG (Chrome ou Edge sem janela, movimento reduzido, escala 2), para comparar pixel a pixel.
// Uso (em mcp/, depois de npm run build:ui): node ui/bancada/fotografar.mjs [--saida pasta] [--brilho sim|nao] [--url pagina]
// Cada elemento com data-foto vira <saida>/<data-foto>.png. Sem --url, fotografa ui/dist/bancada.html.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const arg = (nome, padrao) => {
  const i = process.argv.indexOf(`--${nome}`);
  return i > 0 ? process.argv[i + 1] : padrao;
};
const saida = resolve(arg('saida', join(import.meta.dirname, '..', 'dist', 'fotos')));
const url = arg('url', `${pathToFileURL(join(import.meta.dirname, '..', 'dist', 'bancada.html')).href}?brilho=${arg('brilho', 'sim')}`);

const NAVEGADORES = [
  process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
];
const exe = NAVEGADORES.find(p => p && existsSync(p));
if (!exe) throw new Error('Nenhum Chrome ou Edge encontrado; passe o caminho em CHROME.');

const perfil = mkdtempSync(join(tmpdir(), 'bancada-chrome-'));
const nav = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${perfil}`, '--force-prefers-reduced-motion', '--hide-scrollbars', '--no-first-run', 'about:blank']);
const wsUrl = await new Promise((ok, falha) => {
  let buf = '';
  nav.stderr.on('data', d => { buf += d; const m = buf.match(/ws:\/\/\S+/); if (m) ok(m[0]); });
  nav.on('exit', c => falha(new Error(`navegador saiu (${c}): ${buf}`)));
});

const ws = new WebSocket(wsUrl);
await new Promise(ok => ws.addEventListener('open', ok, { once: true }));
let seq = 0;
const pendentes = new Map();
ws.addEventListener('message', ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pendentes.has(m.id)) {
    const { ok, falha } = pendentes.get(m.id);
    pendentes.delete(m.id);
    if (m.error) falha(new Error(m.error.message)); else ok(m.result);
  }
});
const cdp = (method, params = {}, sessionId) => new Promise((ok, falha) => {
  const id = ++seq;
  pendentes.set(id, { ok, falha });
  ws.send(JSON.stringify({ id, method, params, sessionId }));
});
const esperar = ms => new Promise(r => setTimeout(r, ms));

// Iframe fora da janela não pinta: a janela cresce até a página inteira caber, e a foto só sai quando a altura parar de mudar.
async function fotografarPagina(s, endereco) {
  await s('Emulation.setDeviceMetricsOverride', { width: 1500, height: 1000, deviceScaleFactor: 2, mobile: false });
  await s('Page.navigate', { url: endereco });
  const altura = async () => (await s('Runtime.evaluate', { expression: 'document.documentElement.scrollHeight', returnByValue: true })).result.value;
  let antes = -1;
  for (let i = 0; i < 40; i++) {
    await esperar(i < 3 ? 1000 : 500);
    const h = await altura();
    await s('Emulation.setDeviceMetricsOverride', { width: 1500, height: h, deviceScaleFactor: 2, mobile: false });
    if (i >= 3 && h === antes) break;
    antes = h;
  }
  await esperar(600);
  const { result } = await s('Runtime.evaluate', {
    returnByValue: true,
    expression: `[...document.querySelectorAll('[data-foto]')].map(e => { const r = e.getBoundingClientRect(); return { nome: e.dataset.foto, x: r.x, y: r.y, w: r.width, h: r.height }; })`,
  });
  for (const f of result.value) {
    const { data } = await s('Page.captureScreenshot', { format: 'png', clip: { x: f.x, y: f.y, width: f.w, height: f.h, scale: 1 } });
    writeFileSync(join(saida, `${f.nome}.png`), Buffer.from(data, 'base64'));
  }
  return result.value.length;
}

try {
  const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true });
  const s = (m, p) => cdp(m, p, sessionId);
  mkdirSync(saida, { recursive: true });
  const paginas = arg('url') ? [url] : ['memoria', 'busca', 'escopo', 'nota', 'mapa', 'revisar'].map(w => `${url}&widget=${w}`);
  let total = 0;
  for (const p of paginas) total += await fotografarPagina(s, p);
  console.log(`${total} fotos em ${saida}`);
} finally {
  ws.close();
  // No Windows os processos filhos do Chrome seguram o perfil por um tempo depois que ele sai: espera a saída e tenta apagar com folga.
  const saiu = new Promise(r => nav.once('exit', r));
  nav.kill();
  await Promise.race([saiu, esperar(5000)]);
  try {
    rmSync(perfil, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  } catch (e) {
    console.warn(`O perfil temporário do Chrome ficou em ${perfil} (${e.code}).`);
  }
}
