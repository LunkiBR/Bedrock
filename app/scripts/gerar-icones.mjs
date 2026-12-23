// Gera src/renderer/src/ui/icones-svg.ts com os ícones do protótipo (design/interface/prototipo.html), como texto SVG constante.
// O conjunto inteiro mora lá, entre as marcas ICONES:INICIO e ICONES:FIM: para mudar ou criar um ícone, edite ali e rode de novo.
// Uso: node scripts/gerar-icones.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../../design/interface/prototipo.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const bloco = /\/\/ ICONES:INICIO\n([\s\S]*?)\/\/ ICONES:FIM/.exec(html)?.[1];
if (!bloco) throw new Error('Não achei as marcas ICONES:INICIO e ICONES:FIM no protótipo');
const nomes = [...bloco.matchAll(/^const ([A-Z][A-Z_]*) = (?!d =>)/gm)].map(m => m[1]);
const ctx = {};
vm.runInNewContext(bloco + '\nthis.saida = {' + nomes.join(',') + '};', ctx);
let ts = '// Gerado por scripts/gerar-icones.mjs a partir do protótipo. Não editar à mão.\n';
for (const [nome, v] of Object.entries(ctx.saida)) ts += 'export const ' + nome + ' = ' + JSON.stringify(v) + (typeof v === 'object' ? ' as const' : '') + ';\n';
writeFileSync(new URL('../src/renderer/src/ui/icones-svg.ts', import.meta.url), ts);
console.log(nomes.length + ' ícones: ' + nomes.join(' '));
