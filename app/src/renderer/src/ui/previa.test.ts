import { describe, expect, it } from 'vitest';
import { calcularPosicaoPrevia } from './previa-pos';

describe('calcularPosicaoPrevia', () => {
  const tela = { width: 1280, height: 800 };

  it('fica abaixo do cartão quando há espaço', () => {
    const p = calcularPosicaoPrevia({ top: 120, bottom: 260, left: 300, width: 260 }, { width: 320, height: 220 }, tela, 40);
    expect(p.top).toBe(268);
    expect(p.left).toBe(300);
    expect(p.maxHeight).toBeGreaterThanOrEqual(220);
  });

  it('vira acima quando falta espaço abaixo mas sobra acima', () => {
    const p = calcularPosicaoPrevia({ top: 520, bottom: 680, left: 300, width: 260 }, { width: 320, height: 260 }, tela, 40);
    expect(p.top).toBe(520 - 8 - 260);
    expect(p.top).toBeGreaterThanOrEqual(40);
  });

  it('limita maxHeight e mantém toda a caixa dentro da janela quando é muito alta', () => {
    const p = calcularPosicaoPrevia({ top: 200, bottom: 500, left: 300, width: 260 }, { width: 320, height: 900 }, tela, 40, 12, 8);
    expect(p.top).toBeGreaterThanOrEqual(40);
    expect(p.top + Math.min(900, p.maxHeight)).toBeLessThanOrEqual(tela.height - 12);
  });

  it('respeita as bordas esquerda e direita', () => {
    const dir = calcularPosicaoPrevia({ top: 120, bottom: 260, left: 1120, width: 260 }, { width: 320, height: 200 }, tela);
    expect(dir.left).toBe(1280 - 12 - 320);

    const esq = calcularPosicaoPrevia({ top: 120, bottom: 260, left: -10, width: 260 }, { width: 320, height: 200 }, tela);
    expect(esq.left).toBe(12);
  });
});

