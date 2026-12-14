import { describe, expect, it } from 'vitest';
import { resolverIdioma } from '@contrato/idioma';
import { definirIdioma, f, idiomaAtual, localeAtual, plural, tt } from './index';
import { en } from './en';
import { pt } from './pt';

// Todas as folhas de um dicionário, com o caminho (ex.: "shell.lado.novo").
function folhas(o: unknown, caminho = ''): [string, unknown][] {
  if (typeof o !== 'object' || o === null) return [[caminho, o]];
  return Object.entries(o).flatMap(([k, v]) => folhas(v, caminho ? caminho + '.' + k : k));
}
// {doNome}, {aoNome} e {oNome} são o nome do provedor com o artigo do português; o inglês usa só {nome}.
const variaveis = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map(m => (m[1] as string).replace(/^(do|ao|o)Nome$/, 'nome')).sort();

describe('dicionários', () => {
  const dpt = new Map(folhas(pt)), den = new Map(folhas(en));

  it('toda chave do português existe no inglês e vice-versa', () => {
    expect([...den.keys()].sort()).toEqual([...dpt.keys()].sort());
  });
  it('nenhum texto é vazio nem deixa de ser texto', () => {
    for (const [caminho, v] of [...dpt, ...den]) {
      expect(typeof v, caminho).toBe('string');
      expect((v as string).trim(), caminho).not.toBe('');
    }
  });
  it('o inglês usa as mesmas variáveis {x} do português (nenhuma a mais, nenhuma a menos)', () => {
    for (const [caminho, v] of dpt) {
      expect(variaveis(den.get(caminho) as string), caminho).toEqual(variaveis(v as string));
    }
  });
  it('sem travessão em nenhum texto', () => {
    for (const [caminho, v] of [...dpt, ...den]) expect(v as string, caminho).not.toMatch(/[—–]/);
  });
  it('um texto singular e um plural em cada par {um, outros}', () => {
    for (const d of [pt, en]) {
      for (const [caminho] of folhas(d).filter(([c]) => c.endsWith('.um'))) {
        expect(folhas(d).some(([c]) => c === caminho.replace(/\.um$/, '.outros')), caminho).toBe(true);
      }
    }
  });
});

describe('interpolação', () => {
  it('troca {nome} pelo valor e deixa a variável sem valor como está', () => {
    expect(f('Faltam {n} dias para {quem}', { n: 3, quem: 'você' })).toBe('Faltam 3 dias para você');
    expect(f('Oi {nome}', {})).toBe('Oi {nome}');
    expect(f('Sem variáveis')).toBe('Sem variáveis');
  });
  it('repete a mesma variável', () => { expect(f('{a} e {a}', { a: 'x' })).toBe('x e x'); });
  it('plural escolhe o singular só para 1 (0 é plural) e preenche {n}', () => {
    const par = { um: '{n} item', outros: '{n} itens' };
    expect(plural(1, par)).toBe('1 item');
    expect(plural(0, par)).toBe('0 itens');
    expect(plural(5, par)).toBe('5 itens');
  });
});

describe('idioma', () => {
  it('"sistema" segue a língua do sistema: pt* é português, o resto é inglês', () => {
    expect(resolverIdioma('sistema', 'pt-BR')).toBe('pt');
    expect(resolverIdioma('sistema', 'pt-PT')).toBe('pt');
    expect(resolverIdioma('sistema', 'en-US')).toBe('en');
    expect(resolverIdioma('sistema', 'es-ES')).toBe('en');
    expect(resolverIdioma('sistema', undefined)).toBe('en');
  });
  it('a escolha explícita vale mais que o sistema', () => {
    expect(resolverIdioma('en', 'pt-BR')).toBe('en');
    expect(resolverIdioma('pt', 'en-US')).toBe('pt');
  });
  it('definirIdioma troca o dicionário e a região de datas e números', () => {
    definirIdioma('en');
    expect(idiomaAtual()).toBe('en');
    expect(tt().shell.lado.novo).toBe(en.shell.lado.novo);
    expect(localeAtual()).toBe('en-US');
    definirIdioma('pt');
    expect(tt().shell.lado.novo).toBe(pt.shell.lado.novo);
    expect(localeAtual()).toBe('pt-BR');
  });
});
