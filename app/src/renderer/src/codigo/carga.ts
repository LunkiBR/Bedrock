// Lê algo do GitHub pelo principal: lendo, pronto ou com erro (a mensagem já vem em português), e dá para tentar de novo.
import { useEffect, useState } from 'react';

export type Carga<T> = { estado: 'lendo' } | { estado: 'ok'; dados: T } | { estado: 'erro'; mensagem: string };

export const mensagemDe = (e: unknown): string =>
  e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e);

interface Guardada<T> { chave: string; tentativa: number; carga: Carga<T> }

// `chave` identifica o que se lê: ao mudar, volta a "lendo" e lê de novo. Respostas atrasadas de uma chave velha são ignoradas.
export function useCarga<T>(chave: string, ler: () => Promise<T>): [Carga<T>, () => void] {
  const [tentativa, setTentativa] = useState(0);
  const [guardada, setGuardada] = useState<Guardada<T> | null>(null);
  useEffect(() => {
    let vivo = true;
    ler().then(
      dados => { if (vivo) setGuardada({ chave, tentativa, carga: { estado: 'ok', dados } }); },
      (e: unknown) => { if (vivo) setGuardada({ chave, tentativa, carga: { estado: 'erro', mensagem: mensagemDe(e) } }); }
    );
    return () => { vivo = false; };
    // `ler` muda a cada render; só a chave e a tentativa pedem uma leitura nova.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [chave, tentativa]);
  const atual = guardada && guardada.chave === chave && guardada.tentativa === tentativa ? guardada.carga : { estado: 'lendo' as const };
  return [atual, () => setTentativa(t => t + 1)];
}
