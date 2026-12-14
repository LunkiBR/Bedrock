import { describe, expect, it } from 'vitest';
import type { Base, Entidade } from '@contrato/base';
import type { Evento } from '@contrato/registro';
import { faixa, novos, projetoDe } from './mudou';

const t0 = '2026-12-08T10:00:00.000Z';
const ent = (id: string, tipo: Entidade['tipo'], filhos: string[] = []): Entidade => ({ id, tipo, titulo: id, filhos, itens: [], criadaEm: t0, mudouEm: t0 });
const base: Base = {
  versao: 1,
  raizFrentes: ['pac'],
  raizProjetos: ['bedrock'],
  fontes: {},
  entidades: {
    pac: ent('pac', 'frente', ['pac/visao', 'pac/autocad']),
    'pac/visao': ent('pac/visao', 'nota'),
    'pac/autocad': ent('pac/autocad', 'projeto', ['pac/autocad/plano']),
    'pac/autocad/plano': ent('pac/autocad/plano', 'nota'),
    bedrock: ent('bedrock', 'projeto')
  }
};
const ev = (entidade: string, quando: string, extra: Partial<Evento> = {}): Evento => ({ entidade, quando, quem: 'agente', tipo: 'nota', resumo: 'Nota editada: ' + entidade, ...extra });

describe('projetoDe', () => {
  it('acha o projeto mais perto, ou nada fora de projetos', () => {
    expect(projetoDe(base, 'pac/autocad/plano')).toBe('pac/autocad');
    expect(projetoDe(base, 'bedrock')).toBe('bedrock');
    expect(projetoDe(base, 'pac/visao')).toBeNull();
  });
});

describe('faixa', () => {
  it('agrupa pelo projeto, o mais recente primeiro, com a substituída logo depois da decisão', () => {
    const f = faixa(base, [
      ev('bedrock', '2026-12-09T08:00:00.000Z', { quem: 'voce' }),
      ev('pac/autocad/plano', '2026-12-09T09:00:00.000Z'),
      ev('pac/autocad', '2026-12-09T11:00:00.000Z', { tipo: 'decisao', resumo: 'Usa Postgres', substituiu: 'Usa SQLite' }),
      ev('pac/visao', '2026-12-09T12:00:00.000Z'),
      ev('sumiu', '2026-12-09T12:00:00.000Z')
    ]);
    expect(f.map(m => m.pr.id)).toEqual(['pac/autocad', 'bedrock']);
    expect(f[0]).toMatchObject({ quem: 'agente', quando: '2026-12-09T11:00:00.000Z', n: 2 });
    expect(f[0]?.itens).toEqual([['decisao', 'Usa Postgres'], ['substituida', 'Usa SQLite'], ['nota', 'Nota editada: pac/autocad/plano']]);
    expect(f[1]?.quem).toBe('voce');
  });

  it('um tipo que a tela não conhece vira nota', () => {
    expect(faixa(base, [ev('bedrock', t0, { tipo: 'outro' })])[0]?.itens).toEqual([['nota', 'Nota editada: bedrock']]);
  });
});

describe('novos', () => {
  const eventos = [ev('pac/autocad/plano', '2026-12-09T09:00:00.000Z')];

  it('marca a coisa que mudou e o caminho até ela', () => {
    expect([...novos(base, eventos, {})].sort()).toEqual(['pac', 'pac/autocad', 'pac/autocad/plano']);
  });

  it('abrir o projeto tira o novo dele, mas não da nota que mudou', () => {
    expect([...novos(base, eventos, { 'pac/autocad': '2026-12-09T10:00:00.000Z' })].sort()).toEqual(['pac', 'pac/autocad/plano']);
  });

  it('abrir a própria nota tira o novo de todo o caminho', () => {
    expect(novos(base, eventos, { 'pac/autocad/plano': '2026-12-09T10:00:00.000Z' }).size).toBe(0);
  });

  it('o que você mudou não é novo', () => {
    expect(novos(base, [ev('bedrock', t0, { quem: 'voce' })], {}).size).toBe(0);
  });
});
