import { describe, expect, it } from 'vitest';
import type { Base, Entidade } from '@contrato/base';
import { GAP_FR, K_NOTA, K_PROJ, K_SUB, PSEUDO_PROJETOS, TAU, construirOraculo, diaDaNota, grupoLigados, nomeGrupo, oraculoDe, trilhaDe, type Oraculo } from './oraculo-modelo';

const T = '2026-01-01T00:00:00.000Z';
const e = (id: string, tipo: Entidade['tipo'], extra: Partial<Entidade> = {}): Entidade => ({ id, tipo, titulo: id, filhos: [], itens: [], criadaEm: T, mudouEm: T, ...extra });
const base = (ents: Entidade[], raizFrentes: string[], raizProjetos: string[] = []): Base => ({ versao: 1, raizFrentes, raizProjetos, entidades: Object.fromEntries(ents.map(x => [x.id, x])), fontes: {} });

// Duas frentes. Clientes tem o projeto Farol (casa em Projetos, mostrado por atalho) com 3 notas, a subfrente Estudos com 1 nota
// e 1 nota solta; Pessoal tem 2 pessoas. Bedrock é projeto sem frente nenhuma.
const b = base([
  e('clientes', 'frente', { titulo: 'Clientes', cor: 'azul', filhos: ['farol', 'estudos', 'solta'] }),
  e('pessoal', 'frente', { titulo: 'Pessoal', cor: 'musgo', filhos: ['bia', 'rui'] }),
  e('farol', 'projeto', { titulo: 'Farol', casa: 'projetos', filhos: ['farol/a', 'farol/b', 'farol/c'], itens: [['firme', 'Usar RAG'], ['incerto', 'Preço'], ['firme', 'Prazo']], frase: 'Site de uma loja.' }),
  e('estudos', 'frente', { titulo: 'Estudos', filhos: ['estudos/n'] }),
  e('bedrock', 'projeto', { titulo: 'Bedrock', casa: 'projetos', filhos: ['bedrock/a'] }),
  e('farol/a', 'nota', { titulo: 'Diagnóstico', casa: 'farol', conteudo: 'Veja [[Preços]] e ![[Preços]], e [[Diagnóstico]] de novo, e [[Nada existe]].' }),
  e('farol/b', 'nota', { titulo: 'Preços', casa: 'farol', conteudo: '---\nid: farol/b\natualizado: 2025-03-02\n---\nFalamos com a Beatriz ontem.' }),
  e('farol/c', 'nota', { titulo: 'Escopo', casa: 'farol', conteudo: 'Mencionamos o Bedrock aqui, e [[Beatriz]] também.' }),
  e('estudos/n', 'nota', { titulo: 'Leitura', casa: 'estudos', conteudo: 'Sem links.' }),
  e('solta', 'nota', { titulo: 'Solta', casa: 'clientes', conteudo: 'Livre.' }),
  e('bia', 'pessoa', { titulo: 'Beatriz', casa: 'pessoal' }),
  e('rui', 'pessoa', { titulo: 'Rui', casa: 'pessoal' }),
  e('bedrock/a', 'nota', { titulo: 'Ideia', casa: 'bedrock', conteudo: 'Ideia.' })
], ['clientes', 'pessoal'], ['farol', 'bedrock']);

const o = construirOraculo(b);
const ix = (id: string): number => o.idx.get(id) as number;
const nomes = (o2: Oraculo): string[] => o2.frentes.map(f => o2.ents[f]?.id ?? '');

describe('o anel: um arco por frente, do tamanho das suas notas', () => {
  it('põe como frentes as raízes e o pseudo-raiz dos projetos sem frente', () => {
    expect(nomes(o)).toEqual(['clientes', 'pessoal', PSEUDO_PROJETOS]);
    expect(o.ents[ix(PSEUDO_PROJETOS)]?.titulo).toBe('Projetos');
  });
  it('soma 360 graus: os arcos mais os vãos entre as frentes fecham o círculo', () => {
    const soma = [...o.ext0].reduce((a, x) => a + x, 0) + o.frentes.length * GAP_FR;
    expect(soma).toBeCloseTo(TAU, 5);
  });
  it('cada arco é proporcional às notas e pessoas da frente (100% = a soma delas)', () => {
    expect([...o.nItens]).toEqual([5, 2, 1]);
    expect(o.N).toBe(8);
    o.frentes.forEach((_f, f) => expect((o.ext0[f] as number) / o.util).toBeCloseTo((o.nItens[f] as number) / o.N, 5));
  });
  it('começa o primeiro arco meio vão depois do topo e não deixa os arcos se cruzarem', () => {
    expect(o.ini0[0]).toBeCloseTo(GAP_FR / 2, 6);
    for (let f = 1; f < o.frentes.length; f++) expect((o.ini0[f] as number) - ((o.ini0[f - 1] as number) + (o.ext0[f - 1] as number))).toBeCloseTo(GAP_FR, 5);
  });
  it('uma base sem notas não tem frente no anel', () => {
    expect(construirOraculo(base([e('f', 'frente')], ['f'])).frentes).toEqual([]);
  });
});

describe('os grupos: projeto, senão subfrente, senão as soltas', () => {
  const clientes = o.grupos.filter(g => o.frentes[g.f] === ix('clientes'));
  it('põe a nota no projeto, e o projeto com casa em Projetos na frente que o lista', () => {
    const farol = clientes.find(g => g.ent === ix('farol'));
    expect(farol?.proj).toBe(true);
    expect(farol?.itens.map(i => o.ents[i]?.id).sort()).toEqual(['farol/a', 'farol/b', 'farol/c']);
    expect(o.kind[ix('farol')]).toBe(K_PROJ);
  });
  it('sem projeto, a nota vai para a subfrente mais próxima', () => {
    const estudos = clientes.find(g => g.ent === ix('estudos'));
    expect(estudos?.proj).toBe(false);
    expect(estudos?.itens).toEqual([ix('estudos/n')]);
    expect(o.kind[ix('estudos')]).toBe(K_SUB);
  });
  it('sem projeto nem subfrente, cai nas soltas da frente', () => {
    const soltas = clientes.find(g => g.ent === -1);
    expect(soltas?.itens).toEqual([ix('solta')]);
    expect(nomeGrupo(o, soltas as never)).toBe('Soltas de Clientes');
  });
  it('o projeto sem frente vira o grupo do pseudo-raiz', () => {
    const g = o.grupos.find(x => x.ent === ix('bedrock'));
    expect(g && o.ents[o.frentes[g.f] as number]?.id).toBe(PSEUDO_PROJETOS);
  });
  it('cada nota tem uma posição entre 0 e 1 no arco, e os grupos não se sobrepõem', () => {
    for (const g of o.grupos) { expect(g.s0).toBeGreaterThanOrEqual(0); expect(g.s1).toBeLessThanOrEqual(1); for (const i of g.itens) { expect(o.sItem[i]).toBeGreaterThan(g.s0); expect(o.sItem[i]).toBeLessThan(g.s1); } }
    for (const f of o.frentes.keys()) {
      const gs = o.grupos.filter(g => g.f === f);
      for (let k = 1; k < gs.length; k++) expect((gs[k] as { s0: number }).s0).toBeGreaterThanOrEqual((gs[k - 1] as { s1: number }).s1);
    }
  });
  it('conta as decisões do projeto por estado', () => {
    expect(o.ents[ix('farol')]?.estados).toEqual({ firme: 2, incerto: 1, conflito: 0, entregue: 0 });
  });
  it('a trilha de uma nota diz a frente e o projeto', () => {
    expect(trilhaDe(o, ix('farol/a'), null)).toBe('Clientes › Farol');
  });
});

describe('a data de cada nota: a mais antiga entre a criação e o atualizado do frontmatter', () => {
  it('usa o atualizado quando ele é mais antigo (a nota importada nasce no dia da importação)', () => {
    expect(diaDaNota({ criadaEm: '2026-12-01T10:00:00.000Z', conteudo: '---\nid: x\natualizado: 2025-06-10\n---\ntexto' })).toBe('2025-06-10');
    expect(o.ents[ix('farol/b')]?.dia).toBe('2025-03-02');
  });
  it('usa a criação quando o atualizado é mais novo, ou quando não há frontmatter', () => {
    expect(diaDaNota({ criadaEm: '2026-01-05T00:00:00.000Z', conteudo: '---\natualizado: 2026-09-09\n---\n' })).toBe('2026-01-05');
    expect(diaDaNota({ criadaEm: '2026-01-05T00:00:00.000Z', conteudo: 'sem frontmatter, atualizado: 2020-01-01' })).toBe('2026-01-05');
    expect(diaDaNota({ criadaEm: '2026-01-05T00:00:00.000Z' })).toBe('2026-01-05');
  });
  it('a altura do tempo cobre do primeiro ao último dia, e a nota mais antiga fica embaixo', () => {
    expect(o.dT1).toBeGreaterThan(o.dT0);
    expect(o.yDe(o.dT0)).toBeLessThan(o.yDe(o.dT1));
    expect(o.p3[ix('farol/b') * 3 + 1] as number).toBeLessThan(o.p3[ix('farol/a') * 3 + 1] as number);
  });
});

describe('as ligações', () => {
  const par = (a: string, c: string): boolean => o.links.some(([x, y]) => (x === ix(a) && y === ix(c)) || (x === ix(c) && y === ix(a)));
  it('extrai o [[link]] por título, ignora embed repetido, auto-link e alvo que não existe', () => {
    expect(par('farol/a', 'farol/b')).toBe(true);
    expect(o.links.filter(([x, y]) => x === ix('farol/a') && y === ix('farol/b')).length).toBe(1);
    expect(o.links.some(([x, y]) => x === y)).toBe(false);
    expect(o.links.length).toBe(2); // Diagnóstico liga a Preços; Escopo liga a Beatriz
  });
  it('a citação sem link a pessoa ou projeto é a ligação tracejada, e um par já ligado não conta de novo', () => {
    const cita = (a: string, c: string): boolean => o.impl.some(([x, y, t]) => t === 0 && ((x === ix(a) && y === ix(c)) || (x === ix(c) && y === ix(a))));
    expect(cita('farol/b', 'bia')).toBe(true); // "Falamos com a Beatriz", sem link
    expect(cita('farol/c', 'bedrock')).toBe(true);
    expect(cita('farol/c', 'bia')).toBe(false); // já é um [[link]]
    expect(cita('farol/a', 'farol')).toBe(false); // o projeto da própria nota não é citação
  });
  it('um filho listado por quem não é a casa dele é um atalho', () => {
    const atalho = o.impl.some(([x, y, t]) => t === 1 && x === ix('clientes') && y === ix('farol'));
    expect(atalho).toBe(false); // Farol tem a frente Clientes como casa efetiva
    const comAtalho = construirOraculo(base([...Object.values(b.entidades), e('outra', 'frente', { filhos: ['farol'] })], ['clientes', 'pessoal', 'outra'], ['farol', 'bedrock']));
    expect(comAtalho.impl.some(([x, y, t]) => t === 1 && x === comAtalho.idx.get('outra') && y === comAtalho.idx.get('farol'))).toBe(true);
  });
  it('as ligações entre frentes são as mais fortes, e cada feixe passa pela hierarquia', () => {
    const cruza = o.lig.find(l => l.cruza);
    expect(cruza?.caminho.map(p => p[0])).toContain(3); // sobe até o centro
    const mesmo = o.lig.find(l => l.a === ix('farol/a') && l.b === ix('farol/b'));
    expect(mesmo?.cruza).toBe(false);
    expect(mesmo?.caminho.length).toBeGreaterThanOrEqual(2);
  });
  it('a nota mais ligada fica mais alta', () => {
    expect(o.altura(ix('farol/a'))).toBeGreaterThan(o.altura(ix('estudos/n')));
    expect(o.altura(ix('estudos/n'))).toBeCloseTo(2.4, 5);
  });
  it('lista com quem o grupo conversa, da ligação mais forte à mais fraca', () => {
    const farol = o.grupos.find(g => g.ent === ix('farol')) as never;
    const l = grupoLigados(o, farol);
    expect(l.length).toBeGreaterThan(0);
    for (let k = 1; k < l.length; k++) expect((l[k - 1] as { n: number }).n).toBeGreaterThanOrEqual((l[k] as { n: number }).n);
  });
});

describe('o cache', () => {
  it('devolve o mesmo modelo para a mesma base, e outro para uma base nova', () => {
    expect(oraculoDe(b)).toBe(oraculoDe(b));
    expect(oraculoDe({ ...b })).not.toBe(oraculoDe(b));
    expect(o.kind[ix('farol/a')]).toBe(K_NOTA);
  });
});
