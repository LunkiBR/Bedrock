// A versão do código que o daemon roda, tirada dos arquivos que ele carrega: muda quando um deles muda no disco.
// O daemon guarda a dele ao subir; a ponte (servidor.mjs) compara com a do disco e, se diferente, reinicia o daemon.
// A ponte, as ferramentas dela e os testes ficam de fora: mudar a ponte não pede daemon novo.
import { createHash } from 'node:crypto';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const DIR = import.meta.dirname;
const FORA = new Set(['servidor.mjs', 'ferramentas.mjs', 'versao.mjs']);

// shortcut: usa a data de modificação, não o conteúdo; um checkout sem mudança só custa um reinício a mais.
export function versaoCodigo(dir = DIR) {
  const h = createHash('sha256');
  for (const f of readdirSync(dir).filter(f => f.endsWith('.mjs') && !f.startsWith('test') && !FORA.has(f)).sort()) {
    h.update(`${f}:${Math.floor(statSync(join(dir, f)).mtimeMs)}\n`);
  }
  return h.digest('hex').slice(0, 16);
}
