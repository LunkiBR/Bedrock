// Mover, tirar e apagar pela árvore: monta o plano (arvore.ts), manda ao principal e cuida do que a tela precisa depois.
import { abrir, irInicio, lerEstado, mudar } from '@/loja';
import { ehRaiz, planoApagar, planoMover, planoRenomear, planoTirar, prefixos, type Origem, type PlanoAviso } from './arvore';
import { abrirChaves, definirRenomeando } from './estadoLado';

const enviar = (p: PlanoAviso): Promise<boolean> => mudar(p.mudanca, { titulo: p.titulo, ...(p.detalhe ? { detalhe: p.detalhe } : {}) });

export async function moverPara(a: Origem, para: string): Promise<boolean> {
  const b = lerEstado().base, plano = b && planoMover(b, a, para);
  if (!plano) return false;
  // O lugar de destino abre antes, para a linha ter onde pousar.
  if (!ehRaiz(para)) abrirChaves(prefixos(para));
  return enviar(plano);
}

export async function tirarAtalho(a: Origem): Promise<boolean> {
  const b = lerEstado().base, plano = b && planoTirar(b, a);
  return plano ? enviar(plano) : false;
}

export async function renomear(id: string, nome: string): Promise<boolean> {
  definirRenomeando(null);
  const b = lerEstado().base, plano = b && planoRenomear(b, id, nome);
  return plano ? enviar(plano) : false;
}

// Abre a entidade e leva a tela ao Histórico dela (a seção chega depois de ler o registro).
export function abrirHistorico(id: string, caminho: string[]): void {
  abrir(id, caminho);
  let tentativas = 0;
  const ir = (): void => {
    const h = document.getElementById('t-hist-' + id);
    if (h) { h.scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
    if (++tentativas < 40) requestAnimationFrame(ir);
  };
  requestAnimationFrame(ir);
}

// Apagar: se a tela estava dentro do que saiu, sobe para o lugar mais próximo que ficou.
export async function apagarEntidade(id: string): Promise<boolean> {
  const { base: b, vista } = lerEstado(), plano = b && planoApagar(b, id);
  if (!plano) return false;
  const c = vista.tipo === 'entidade' ? vista.caminho : [], i = c.findIndex(k => plano.fora.has(k));
  if (!(await enviar(plano))) return false;
  if (i >= 0) { const resto = c.slice(0, i), ultimo = resto.at(-1); if (ultimo) abrir(ultimo, resto); else irInicio(); }
  return true;
}
