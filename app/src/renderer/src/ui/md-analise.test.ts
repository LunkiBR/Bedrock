import { describe, expect, it } from 'vitest';
import { acrescentar, alvosDe, analisar, blocosDe, inline, substituir, urlsPr } from './md-analise';

const MD = '# Título\nAbertura\n\n## Seção\n- um\n- dois\n\nhttps://github.com/a/b/pull/7\n';

describe('blocosDe', () => {
  it('separa título, parágrafo, lista e PR, e guarda onde cada um mora no texto', () => {
    const bl = blocosDe(MD);
    expect(bl.map(b => b.tipo)).toEqual(['h', 'p', 'h', 'li', 'p']);
    for (const b of bl) expect(MD.slice(b.de, b.ate)).toBe(b.src);
    expect(bl[3]?.src).toBe('- um\n- dois');
  });
  it('trata uma cerca de código como um trecho só, com linhas em branco dentro', () => {
    const md = 'antes\n\n```js\na\n\nb\n```\n\ndepois';
    const bl = blocosDe(md);
    expect(bl.map(b => b.tipo)).toEqual(['p', 'codigo', 'p']);
    expect(bl[1]?.src).toBe('```js\na\n\nb\n```');
  });
  it('aguenta CRLF sem levar o \\r para dentro do trecho', () => {
    const bl = blocosDe('a\r\nb\r\n\r\nc');
    expect(bl.map(b => b.src)).toEqual(['a\r\nb', 'c']);
  });
  it('não cria trechos de um texto vazio', () => { expect(blocosDe('\n\n')).toEqual([]); });
});

describe('substituir e acrescentar', () => {
  it('troca só o trecho e deixa o resto como está', () => {
    const b = blocosDe(MD)[1];
    expect(b && substituir(MD, b.de, b.ate, 'Novo\ntexto  \n')).toBe(MD.replace('Abertura', 'Novo\ntexto'));
  });
  it('sem texto, o trecho some com a linha em branco que o separava', () => {
    const b = blocosDe(MD)[1];
    expect(b && substituir(MD, b.de, b.ate, '  ')).toBe(MD.replace('Abertura\n\n', ''));
  });
  it('apagar o último trecho não deixa linhas em branco sobrando', () => {
    const md = 'a\n\nb\n';
    const b = blocosDe(md)[1];
    expect(b && substituir(md, b.de, b.ate, '')).toBe('a\n');
  });
  it('acrescenta no fim, separado por uma linha em branco', () => {
    expect(acrescentar('a\n', 'b')).toBe('a\n\nb\n');
    expect(acrescentar('', 'b')).toBe('b\n');
    expect(acrescentar('a\n', '   ')).toBe('a\n');
  });
});

describe('inline', () => {
  it('lê negrito, código, itálico, [[link]] com apelido e PR', () => {
    expect(inline('a **b** `c` *d* [[Nota|apelido]] https://github.com/x/y/pull/3 fim')).toEqual([
      { t: 'texto', v: 'a ' }, { t: 'negrito', f: [{ t: 'texto', v: 'b' }] }, { t: 'texto', v: ' ' }, { t: 'codigo', v: 'c' }, { t: 'texto', v: ' ' },
      { t: 'italico', f: [{ t: 'texto', v: 'd' }] }, { t: 'texto', v: ' ' }, { t: 'wiki', alvo: 'Nota', rotulo: 'apelido' }, { t: 'texto', v: ' ' },
      { t: 'pr', url: 'https://github.com/x/y/pull/3' }, { t: 'texto', v: ' fim' }
    ]);
  });
  it('põe um link dentro do negrito e não toca em asteriscos soltos', () => {
    expect(inline('**vê [[A]]**')).toEqual([{ t: 'negrito', f: [{ t: 'texto', v: 'vê ' }, { t: 'wiki', alvo: 'A', rotulo: 'A' }] }]);
    expect(inline('2 * 3')).toEqual([{ t: 'texto', v: '2 * 3' }]);
  });
  it('lista os links e as PRs sem repetir', () => {
    expect(alvosDe('[[A]] e [[a|x]] e [[B]] e [[A]]')).toEqual(['A', 'a', 'B']);
    expect(urlsPr('https://github.com/x/y/pull/3 e de novo https://github.com/x/y/pull/3')).toEqual(['https://github.com/x/y/pull/3']);
  });
});

describe('analisar', () => {
  it('esconde o título e vira h3 o subtítulo', () => {
    expect(analisar('# T\n## S\ntexto')).toEqual([{ t: 'h', nivel: 2, texto: 'S' }, { t: 'p', texto: 'texto' }]);
  });
  it('lê tarefas, itens "falta" e a linha de cada item', () => {
    const [n] = analisar('- [ ] a\n- [x] b\n- Issues: ?');
    expect(n?.t === 'lista' && n.lista.itens.map(i => [i.linha, i.marca, i.texto, i.falta])).toEqual([[0, ' ', 'a', false], [1, 'x', 'b', false], [2, null, 'Issues', true]]);
  });
  it('aninha pelo recuo e separa lista numerada', () => {
    const nos = analisar('- a\n  - b\n  - c\n- d\n\n1. x\n2. y');
    expect(nos).toHaveLength(2);
    const [l1, l2] = nos;
    expect(l1?.t === 'lista' && l1.lista.itens.map(i => [i.texto, i.sub[0]?.itens.map(s => s.texto) ?? []])).toEqual([['a', ['b', 'c']], ['d', []]]);
    expect(l2?.t === 'lista' && l2.lista.ordenada).toBe(true);
  });
  it('reconhece a PR sozinha na linha e o código cercado', () => {
    expect(analisar('https://github.com/a/b/pull/7')).toEqual([{ t: 'pr', url: 'https://github.com/a/b/pull/7' }]);
    expect(analisar('```\n- não é lista\n```')).toEqual([{ t: 'codigo', texto: '- não é lista' }]);
  });
  it('esconde frontmatter YAML na leitura e preserva ao editar trecho abaixo', () => {
    const md = '---\ntipo: nota\nentidade: ciax\n---\n\n# Título\n\n> **Citação**\n> Linha 2\n\n---\n\nParágrafo\n';
    const bl = blocosDe(md);
    expect(bl.map(b => b.tipo)).toEqual(['h', 'citacao', 'hr', 'p']);
    const p = bl[3];
    expect(p && substituir(md, p.de, p.ate, 'Editado')).toBe(md.replace('Parágrafo', 'Editado'));
    expect(analisar(md)).toEqual([
      { t: 'citacao', linhas: ['**Citação**', 'Linha 2'] },
      { t: 'hr' },
      { t: 'p', texto: 'Parágrafo' }
    ]);
  });
  it('lê tabela GFM, com alinhamento, linhas curtas e [[alias|rótulo]] sem partir a célula', () => {
    const md = 'Antes\n| # | Aposta | Valor |\n|---|:---:|---:|\n| 1 | [[a|b]] e `x` | 10 |\n| 2 | só duas |\n\nDepois';
    expect(analisar(md)).toEqual([
      { t: 'p', texto: 'Antes' },
      { t: 'tabela', alinhar: [null, 'center', 'right'], cabeca: ['#', 'Aposta', 'Valor'], linhas: [['1', '[[a|b]] e `x`', '10'], ['2', 'só duas', '']] },
      { t: 'p', texto: 'Depois' }
    ]);
  });
  it('tabela com \\| escapado e sem barras nas pontas; barra sozinha não é tabela', () => {
    const [t] = analisar('a | b\n--|--\nx \\| y | z');
    expect(t).toMatchObject({ t: 'tabela', cabeca: ['a', 'b'], linhas: [['x | y', 'z']] });
    expect(analisar('a | b\nsó texto')).toEqual([{ t: 'p', texto: 'a | b' }, { t: 'p', texto: 'só texto' }]);
  });
});
