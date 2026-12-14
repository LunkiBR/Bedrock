// Escrita atômica compartilhada pelo motor e pelo Porteiro: grava ao lado e renomeia por cima.
// No Windows o rename falha por instantes quando o antivírus, o OneDrive ou o Obsidian seguram o arquivo:
// tenta de novo com pausas curtas e, se não passar, lança. Nunca grava direto no destino (ficaria pela metade).
import { existsSync, mkdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const TRAVAS = ['EPERM', 'EBUSY', 'EACCES'];
const TENTATIVAS = 6;
const pausa = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// `renomear` e `esperar` só existem para o teste trocar o rename e não esperar de verdade.
export function escreverAtomico(abs, conteudo, { renomear = renameSync, esperar = pausa } = {}) {
  mkdirSync(dirname(abs), { recursive: true });
  const tmp = `${abs}.tmp-${process.pid}-${Date.now()}`;
  try {
    writeFileSync(tmp, conteudo, 'utf8');
    for (let i = 1; ; i++) {
      try { renomear(tmp, abs); return; } catch (e) {
        if (i >= TENTATIVAS || !TRAVAS.includes(e?.code)) throw e;
        esperar(40 * i);
      }
    }
  } catch (e) {
    try { if (existsSync(tmp)) unlinkSync(tmp); } catch { /* ignora */ }
    throw new Error(`Não consegui gravar ${abs}: ${e?.code ? `${e.code} - ` : ''}${e?.message || e}. O arquivo anterior foi mantido; feche o que o segura (antivírus, OneDrive, Obsidian) e tente de novo.`, { cause: e });
  }
}
