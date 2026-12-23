import { describe, expect, it } from 'vitest';
import { diaDe, tituloDe, umaLinha } from './Chegou';

const t = { tipos: { decisao: 'Decisão', fato: 'Fato', em_aberto: 'Pendência', nota: 'Nota', outro: 'Registro' }, tipoEm: '{tipo} em {onde}' };

describe('O que chegou', () => {
  it('uma linha tira a marcação e pula as vazias', () => {
    expect(umaLinha('\n\n## Lista da **reforma**\n- azulejo')).toBe('Lista da reforma');
    expect(umaLinha('- Azulejo azul, 12 m²')).toBe('Azulejo azul, 12 m²');
    expect(umaLinha('')).toBe('');
  });
  it('o título diz o que é, sem repetir o texto gravado', () => {
    expect(tituloDe({ titulo: 'decisão em Entregas', depois: 'O pedido mínimo sobe.', tipo: 'decisao', onde: 'Entregas' }, t)).toBe('Decisão em Entregas');
    expect(tituloDe({ titulo: 'O pedido mínimo...', depois: 'O pedido mínimo sobe.', tipo: 'decisao', onde: null }, t)).toBe('Decisão');
    expect(tituloDe({ titulo: 'O pedido mínimo sobe.', depois: 'O pedido mínimo sobe.', tipo: '', onde: null }, t)).toBe('Registro');
    expect(tituloDe({ titulo: 'Lista da reforma', depois: '# Lista da reforma\n\n- azulejo', tipo: 'nota', onde: null }, t)).toBe('Lista da reforma');
    expect(tituloDe({ titulo: 'nota "Lista da reforma"', depois: '- azulejo', tipo: 'nota', onde: 'Casa' }, t)).toBe('Lista da reforma');
    expect(tituloDe({ titulo: 'pessoa Dora', depois: null, tipo: 'estrutura', onde: null }, t)).toBe('Pessoa Dora');
  });
  it('separa por dia', () => { expect(diaDe(new Date().toISOString())).toBe('hoje'); });
});
