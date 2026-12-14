import { describe, expect, it } from 'vitest';
import type { Base } from '@contrato/base';
import { resolverPorNome } from './dominio';

const agora = '2026-12-06T20:00:00.000Z';

const base: Base = {
  versao: 1,
  raizFrentes: ['pessoas'],
  raizProjetos: [],
  fontes: {},
  entidades: {
    pessoas: {
      id: 'pessoas',
      tipo: 'frente',
      titulo: 'Pessoas',
      filhos: ['pessoas/marina', 'pessoas/pedro-alves', 'pessoas/pedro-moura'],
      itens: [],
      criadaEm: agora,
      mudouEm: agora
    },
    'pessoas/marina': {
      id: 'pessoas/marina',
      tipo: 'pessoa',
      titulo: 'Marina Duarte Lima',
      filhos: [],
      casa: 'pessoas',
      itens: [],
      apelidos: ['Mari', 'Marina'],
      sameAs: ['pessoal/sobre-mim', 'marina-duarte-lima'],
      papeis: { 'coletivo-de-ia/presidencia': 'Presidente e fundador' },
      criadaEm: agora,
      mudouEm: agora
    },
    'pessoas/pedro-alves': {
      id: 'pessoas/pedro-alves',
      tipo: 'pessoa',
      titulo: 'Pedro Alves de Oliveira',
      filhos: [],
      casa: 'pessoas',
      itens: [],
      apelidos: ['Pedro Alves', 'PA', 'João'],
      sameAs: ['coletivo-de-ia-presidencia/pedro-alves'],
      criadaEm: agora,
      mudouEm: agora
    },
    'pessoas/pedro-moura': {
      id: 'pessoas/pedro-moura',
      tipo: 'pessoa',
      titulo: 'Pedro Moura Ferraz',
      filhos: [],
      casa: 'pessoas',
      itens: [],
      apelidos: ['Pedro Moura', 'Moura', 'João'],
      sameAs: ['coletivo-de-ia-operacoes/pedro-moura'],
      criadaEm: agora,
      mudouEm: agora
    }
  }
};

describe('resolverPorNome (sameAs e apelidos)', () => {
  it('resolve por id, titulo normalizado e sameAs', () => {
    expect(resolverPorNome(base, 'pessoas/marina')?.id).toBe('pessoas/marina');
    expect(resolverPorNome(base, 'marina duarte lima')?.id).toBe('pessoas/marina');
    expect(resolverPorNome(base, 'marina-duarte-lima')?.id).toBe('pessoas/marina');
    expect(resolverPorNome(base, 'pessoal/sobre-mim')?.id).toBe('pessoas/marina');
  });

  it('resolve apelido inequivoco e recusa apelido ambiguo', () => {
    expect(resolverPorNome(base, 'PA')?.id).toBe('pessoas/pedro-alves');
    expect(resolverPorNome(base, 'Moura')?.id).toBe('pessoas/pedro-moura');
    expect(resolverPorNome(base, 'Mari')?.id).toBe('pessoas/marina');
    expect(resolverPorNome(base, 'João')).toBeUndefined();
  });
});
