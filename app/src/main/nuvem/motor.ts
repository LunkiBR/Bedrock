// Quem roda a sincronia: no app, a thread de fio.ts; nos testes, um de mentira.
import criarFio from './fio?nodeWorker';
import type { Opcoes, Rodada } from '../../../../nuvem/cliente.mjs';
import type { Pedido, Recado } from './fio';

export interface Motor {
  vigiar(o: Opcoes, aoRodar: (r: Rodada) => void): void;
  uma(o: Opcoes): Promise<Rodada>;
  parar(): void;
}

const VOLTAR = 60_000;

export function criarMotor(): Motor {
  let fio: ReturnType<typeof criarFio> | null = null, ouvir: (r: Rodada) => void = () => undefined, n = 0;
  // O que está sendo vigiado, para voltar a vigiar se a thread cair.
  let vigiando: Opcoes | null = null, volta: ReturnType<typeof setTimeout> | undefined;
  const esperas = new Map<number, (r: Rodada) => void>();
  const ligado = (): ReturnType<typeof criarFio> => {
    if (fio) return fio;
    const novo = criarFio({});
    novo.on('message', (m: Recado) => { if (m.tipo === 'rodou') ouvir(m.r); else { esperas.get(m.n)?.(m.r); esperas.delete(m.n); } });
    // Uma thread que caiu não leva o app junto: quem esperava recebe a falha, e em um minuto outra continua de onde parou.
    novo.on('error', e => {
      if (fio === novo) fio = null;
      const r: Rodada = { ok: false, codigo: 'falhou', erro: e instanceof Error ? e.message : String(e) };
      for (const f of esperas.values()) f(r);
      esperas.clear();
      ouvir(r);
      clearTimeout(volta);
      volta = setTimeout(() => { if (vigiando) pedir({ tipo: 'vigiar', opcoes: vigiando }); }, VOLTAR);
    });
    fio = novo;
    return novo;
  };
  const pedir = (p: Pedido): void => ligado().postMessage(p);
  return {
    vigiar: (opcoes, aoRodar) => { ouvir = aoRodar; vigiando = opcoes; clearTimeout(volta); pedir({ tipo: 'vigiar', opcoes }); },
    uma: opcoes => new Promise(ok => { esperas.set(++n, ok); pedir({ tipo: 'uma', n, opcoes }); }),
    parar: () => { ouvir = () => undefined; vigiando = null; clearTimeout(volta); fio?.postMessage({ tipo: 'parar' } satisfies Pedido); fio = null; }
  };
}
