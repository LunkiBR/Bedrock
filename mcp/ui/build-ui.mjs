// Empacota cada widget dedicado (ui/widgets/*.mjs) + ui/estilo.css + @modelcontextprotocol/ext-apps
// em seu próprio HTML autocontido em ui/dist/<nome>.html (CSP restritiva: zero scripts/fontes externos),
// e a bancada de teste em ui/dist/bancada.html (os 6 widgets com os payloads de ui/bancada/exemplos.json).
import { build } from 'esbuild';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dir = dirname(fileURLToPath(import.meta.url));
const dirDist = join(__dir, 'dist');
mkdirSync(dirDist, { recursive: true });
const require = createRequire(import.meta.url);

// bandas: os widgets que mostram a band de um projeto (escopo, e quem navega até ele) levam a arte embutida.
const WIDGETS = [
  { id: 'busca', titulo: 'Bedrock - Busca' },
  { id: 'escopo', titulo: 'Bedrock - Escopo', bandas: true },
  { id: 'nota', titulo: 'Bedrock - Nota' },
  { id: 'memoria', titulo: 'Bedrock - Memória', bandas: true },
  { id: 'revisar', titulo: 'Bedrock - Revisão' },
  { id: 'mapa', titulo: 'Bedrock - Mapa', bandas: true },
];

// O texto usa a fonte do host; só a Gloock (marca e nome do projeto) vai dentro do HTML, no subconjunto latino.
// Se o host bloquear fonte em data:, ela cai no Georgia, sem quebrar.
const fonte = (pacote, arquivo) => readFileSync(join(dirname(require.resolve(`${pacote}/package.json`)), 'files', arquivo)).toString('base64');
const LATINO = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
const fontes = `@font-face{font-family:"Gloock";font-weight:400;font-display:swap;unicode-range:${LATINO};src:url(data:font/woff2;base64,${fonte('@fontsource/gloock', 'gloock-latin-400-normal.woff2')}) format("woff2")}
`;

const semFecho = (txt, tag) => txt.replace(new RegExp(`</${tag}`, 'gi'), `<\\/${tag}`);
// A arte das bands (design/interface/bands, reduzida para 560 px em ui/bandas/*.webp, cerca de 15 KB por cor) vira uma variável por cor.
const dirBandas = join(__dir, 'bandas');
const bandas = `:root{${readdirSync(dirBandas).filter(f => f.endsWith('.webp')).map(f => `--arte-${f.slice(0, -5)}:url(data:image/webp;base64,${readFileSync(join(dirBandas, f)).toString('base64')})`).join(';')}}\n`;
const estilo = readFileSync(join(__dir, 'estilo.css'), 'utf8');
const cssDe = w => semFecho(fontes + (w.bandas ? bandas : '') + estilo, 'style');
const empacotar = async entrada => (await build({
  entryPoints: [entrada],
  bundle: true,
  format: 'esm',
  minify: true,
  target: ['es2022'],
  write: false,
})).outputFiles[0].text;

const paginas = {};
for (const w of WIDGETS) {
  const js = semFecho(await empacotar(join(__dir, 'widgets', `${w.id}.mjs`)), 'script');
  const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${w.titulo}</title>
<style>${cssDe(w)}</style>
</head>
<body>
<div id="app"></div>
<script type="module">${js}</script>
</body>
</html>
`;
  writeFileSync(join(dirDist, `${w.id}.html`), html, 'utf8');
  paginas[w.id] = html;
  console.log(`build-ui ok: ${w.id}.html (${(Buffer.byteLength(html, 'utf8') / 1024).toFixed(1)} KB)`);
}

const exemplos = JSON.parse(readFileSync(join(__dir, 'bancada', 'exemplos.json'), 'utf8'));
const dados = JSON.stringify({ widgets: paginas, exemplos }).replace(/</g, '\\u003c');
const bancada = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Bancada dos widgets - Bedrock</title>
<style>${semFecho(fontes + readFileSync(join(__dir, 'bancada', 'bancada.css'), 'utf8'), 'style')}</style>
</head>
<body>
<header class="topo"><h1>bancada</h1><p>Os 6 widgets do MCP em cada estado, com o protocolo do host e os payloads reais do motor.</p><div id="controles"></div></header>
<main id="casos"></main>
<script type="application/json" id="dados">${dados}</script>
<script type="module">${semFecho(await empacotar(join(__dir, 'bancada', 'bancada.mjs')), 'script')}</script>
</body>
</html>
`;
writeFileSync(join(dirDist, 'bancada.html'), bancada, 'utf8');
console.log(`build-ui ok: bancada.html (${(Buffer.byteLength(bancada, 'utf8') / 1024).toFixed(1)} KB)`);
