// A sincronia numa thread própria: ela lê a pasta inteira e resume cada arquivo, e no processo principal isso travaria a janela.
// `vigiar` roda sem parar; `uma` é uma rodada pedida (conferir antes de ligar, sincronizar agora, confirmar que é para apagar).
import { parentPort } from 'node:worker_threads';
import { sincronizar, vigiar, type Opcoes, type Rodada } from '../../../../nuvem/cliente.mjs';

export type Pedido = { tipo: 'vigiar'; opcoes: Opcoes } | { tipo: 'uma'; n: number; opcoes: Opcoes } | { tipo: 'parar' };
export type Recado = { tipo: 'rodou'; r: Rodada } | { tipo: 'uma'; n: number; r: Rodada };

const porta = parentPort;
const dizer = (r: Recado): void => porta?.postMessage(r);
let parar: (() => void) | null = null;

async function uma(opcoes: Opcoes): Promise<Rodada> {
  // Outra rodada da mesma pasta (a de sempre, ou a da linha de comando) termina antes.
  for (let vez = 0; ; vez++) {
    try { return { ok: true, ...await sincronizar(opcoes) }; } catch (e) {
      const codigo = (e as { codigo?: string }).codigo ?? 'falhou';
      if (codigo !== 'ocupado' || vez >= 120) return { ok: false, codigo, erro: e instanceof Error ? e.message : String(e) };
      await new Promise(r => setTimeout(r, 500));
    }
  }
}

porta?.on('message', (p: Pedido) => {
  if (p.tipo === 'uma') { void uma(p.opcoes).then(r => dizer({ tipo: 'uma', n: p.n, r })); return; }
  parar?.();
  parar = p.tipo === 'vigiar' ? vigiar(p.opcoes, r => dizer({ tipo: 'rodou', r })) : null;
  // Sem vigia e sem mensagens, a thread acaba sozinha depois da rodada que estiver no meio.
  if (p.tipo === 'parar') porta.close();
});
