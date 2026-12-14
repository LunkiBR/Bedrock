// Migra um vault do Obsidian para a pasta do Bedrock, fora do app. A origem nunca é escrita.
// Uso: node scripts/migrar-obsidian.mjs --origem C:\vault --destino <pasta do Bedrock> [--ensaio] [--relatorio arquivo.json] [--prefixo <pasta>]
// --prefixo põe o vault inteiro numa pasta própria da base (o que a ferramenta migrar_obsidian do MCP usa, para caber mais de um vault).
// Sem --destino, só o ensaio. Rodar de novo não duplica: o que mudou no destino desde a última vez fica como está.
import { registerHooks } from 'node:module';
import { writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { homedir } from 'node:os';

// O código do app importa sem extensão ('./obsidian'); o Node, que tira os tipos sozinho, precisa do '.ts'.
// Sem app/node_modules (instalação só do MCP), as dependências (só o zod) vêm de mcp/node_modules, na mesma versão.
const doMcp = new URL('../../mcp/package.json', import.meta.url).href;
registerHooks({
  resolve(espec, ctx, proximo) {
    try { return proximo(espec, ctx); } catch (e) {
      if (espec.startsWith('.') && !/\.[cm]?[jt]s$/.test(espec)) return proximo(espec + '.ts', ctx);
      if (!espec.startsWith('.') && !espec.startsWith('node:') && ctx.parentURL !== doMcp) return proximo(espec, { ...ctx, parentURL: doMcp });
      throw e;
    }
  }
});

const { values: a } = parseArgs({ options: { origem: { type: 'string' }, destino: { type: 'string' }, ensaio: { type: 'boolean' }, relatorio: { type: 'string' }, prefixo: { type: 'string' } } });
if (!a.origem) { console.error('Uso: node scripts/migrar-obsidian.mjs --origem <vault> [--destino <pasta do Bedrock>] [--ensaio] [--relatorio arquivo.json]'); process.exit(2); }
// "~/Bedrock" entre aspas chega sem o shell expandir o til.
for (const k of ['origem', 'destino']) if (a[k]) a[k] = a[k].replace(/^~(?=$|[\\/])/, homedir());
const { migrar, resumir } = await import('../src/migracao/migrar.ts');
const r = await migrar({ origem: a.origem, destino: a.destino, ensaio: a.ensaio || !a.destino, prefixo: a.prefixo });
console.log(resumir(r));
if (a.relatorio) { await writeFile(a.relatorio, JSON.stringify(r, null, 2) + '\n', 'utf8'); console.log('Relatório completo em ' + a.relatorio); }
