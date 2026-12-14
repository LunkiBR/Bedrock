// A foto do perfil, quando a pessoa escolheu uma. Sem foto não há avatar: nada de inicial no lugar.
import type { ReactElement } from 'react';

export function Avatar({ foto, tamanho }: { foto: string | null | undefined; tamanho: number }): ReactElement | null {
  return foto ? <img className="foto" src={foto} alt="" width={tamanho} height={tamanho} draggable={false} /> : null;
}
