// Posicionamento da prévia (ui/Previa.tsx): escolhe abaixo ou acima conforme o tamanho real da caixa e mantém tudo dentro da janela.
export interface CaixaAlvo { top: number; bottom: number; left: number; width: number }
export interface Dimensao { width: number; height: number }
export interface PosicaoPrevia { left: number; top: number; maxHeight: number }

export function calcularPosicaoPrevia(
  alvo: CaixaAlvo,
  caixa: Dimensao,
  tela: Dimensao,
  topoMin = 12,
  margem = 12,
  folga = 8
): PosicaoPrevia {
  const espacoAbaixo = tela.height - alvo.bottom - folga - margem;
  const espacoAcima = alvo.top - folga - topoMin;
  const embaixo = caixa.height <= espacoAbaixo || espacoAbaixo >= espacoAcima;
  const maxHeight = Math.max(120, Math.floor(embaixo ? espacoAbaixo : espacoAcima));
  const hEfetiva = Math.min(caixa.height, maxHeight);
  const topBruto = embaixo ? alvo.bottom + folga : alvo.top - folga - hEfetiva;
  const top = Math.max(topoMin, Math.min(topBruto, tela.height - margem - hEfetiva));
  const left = Math.max(margem, Math.min(alvo.left, tela.width - margem - caixa.width));
  return { left, top, maxHeight };
}

