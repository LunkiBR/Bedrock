// Gera src/renderer/src/ui/icones-svg.ts com os ícones do protótipo fechado, como texto SVG constante.
// Uso: node scripts/gerar-icones.mjs (rodar de novo só se o protótipo mudar).
import { readFileSync, writeFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../../design/interface/prototipo.html', import.meta.url), 'utf8');
// No Windows o checkout pode vir com CRLF: o \r no fim impediria o $ de casar.
const linhas = html.split(/\r?\n/);
const nomes = [];
const codigo = [];
for (let i = 0; i < linhas.length; i++) {
  const l = linhas[i];
  const m = /^const ([A-Z][A-Z_0-9]*) = (.*)$/.exec(l);
  if (!m) continue;
  const [, nome, resto] = m;
  if (!/^('<svg|IC18\(|IC\(|SVG_PR\(|SVG_CK\(|d =>|\{ aberta)/.test(resto) && nome !== 'ICONES') continue;
  // ICONES ocupa várias linhas até "};"
  if (nome === 'ICONES') {
    let j = i; const bloco = [];
    while (!/^};/.test(linhas[j])) bloco.push(linhas[j++]);
    bloco.push('};');
    codigo.push(bloco.join('\n'));
  } else codigo.push(l);
  if (!/^d =>/.test(resto)) nomes.push(nome);
}
const ctx = {};
vm.runInNewContext(codigo.join('\n') + '\nthis.saida = {' + nomes.join(',') + '};', ctx);
let ts = '// Gerado por scripts/gerar-icones.mjs a partir do protótipo. Não editar à mão.\n';
for (const [k, v] of Object.entries(ctx.saida)) ts += 'export const ' + k + ' = ' + JSON.stringify(v) + (typeof v === 'object' ? ' as const' : '') + ';\n';
writeFileSync(new URL('../src/renderer/src/ui/icones-svg.ts', import.meta.url), ts);
console.log('ok', nomes.join(' '));
