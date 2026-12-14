import { expect, test } from 'vitest';
import { aplicar, conferir } from '../../../main/armazem';
import { Mudanca, type Base, type Entidade } from '@contrato/base';
import { aApagar, chavesComFilhos, destinosPara, ehAtalhoEm, ordenarArvore, planoApagar, planoCriar, planoMover, planoTirar, podeArrastar, podeSoltar, planoRenomear, tiposEm, type Origem } from './arvore';

const T = '2026-12-01T10:00:00.000Z';
const e = (id: string, tipo: Entidade['tipo'], filhos: string[] = [], extra: Partial<Entidade> = {}): Entidade =>
  ({ id, tipo, titulo: id.toUpperCase(), filhos, itens: [], criadaEm: T, mudouEm: T, ...extra });

// frentes: a (filhos: sub, n1, sub2), b (filhos: p1, atalho de sub2); projetos: p1 (casa projetos, filho n2), p2; entrada: e1
function base(): Base {
  const ents = [
    e('entrada', 'frente', ['e1']), e('e1', 'nota'),
    e('a', 'frente', ['sub', 'n1', 'sub2'], { cor: 'azul' }), e('sub', 'frente', ['n3']), e('n3', 'nota'), e('n1', 'nota'),
    e('b', 'frente', ['p1', 'sub2']), e('sub2', 'frente', [], { casa: 'a' }),
    e('p1', 'projeto', ['n2'], { casa: 'projetos' }), e('n2', 'nota', [], { casa: 'p1' }), e('p2', 'projeto')
  ];
  return { versao: 1, raizFrentes: ['a', 'b'], raizProjetos: ['p1', 'p2'], entidades: Object.fromEntries(ents.map(x => [x.id, x])), fontes: {} };
}
const o = (id: string, ch: string, pai: string): Origem => ({ id, ch, pai });
// Aplica um plano como o principal faria e confere a integridade.
function aplicado(b: Base, m: Parameters<typeof Mudanca.parse>[0]): Base {
  const r = aplicar(b, Mudanca.parse(m)).base;
  expect(conferir(r)).toBeNull();
  return r;
}

test('tiposEm: cada lugar aceita o que faz sentido', () => {
  const b = base();
  expect(tiposEm(b, 'raiz:frentes')).toEqual(['frente']);
  expect(tiposEm(b, 'raiz:projetos')).toEqual(['projeto']);
  expect(tiposEm(b, 'entrada')).toEqual(['nota']);
  expect(tiposEm(b, 'b>p1')).toEqual(['nota', 'subfrente']);
  expect(tiposEm(b, 'a')).toEqual(['nota', 'subfrente', 'pessoa']);
  expect(tiposEm(b, 'a>n1')).toEqual([]);
});

test('podeSoltar: nem em si mesmo, nem dentro de si, nem no mesmo lugar', () => {
  const b = base();
  expect(podeSoltar(b, o('a', 'a', 'raiz:frentes'), 'a')).toBe(false);
  expect(podeSoltar(b, o('a', 'a', 'raiz:frentes'), 'a>sub')).toBe(false);
  expect(podeSoltar(b, o('n1', 'a>n1', 'a'), 'a')).toBe(false);
  expect(podeSoltar(b, o('n1', 'a>n1', 'a'), 'b')).toBe(true);
  expect(podeSoltar(b, o('a', 'a', 'raiz:frentes'), 'b')).toBe(true);
});

test('podeSoltar: notas e frentes só nas listas certas, e a Entrada só aceita notas', () => {
  const b = base();
  expect(podeSoltar(b, o('n1', 'a>n1', 'a'), 'raiz:frentes')).toBe(false);
  expect(podeSoltar(b, o('sub', 'a>sub', 'a'), 'raiz:frentes')).toBe(true);
  expect(podeSoltar(b, o('sub', 'a>sub', 'a'), 'raiz:projetos')).toBe(false);
  expect(podeSoltar(b, o('n1', 'a>n1', 'a'), 'entrada')).toBe(true);
  expect(podeSoltar(b, o('sub', 'a>sub', 'a'), 'entrada')).toBe(false);
});

test('podeSoltar: projeto mora numa frente só e soltar na caixa de Projetos o tira da frente', () => {
  const b = base();
  expect(podeSoltar(b, o('p1', 'b>p1', 'b'), 'a')).toBe(true);
  expect(podeSoltar(b, o('p1', 'b>p1', 'b'), 'b')).toBe(false);
  expect(podeSoltar(b, o('p1', 'b>p1', 'b'), 'raiz:projetos')).toBe(true);
  expect(podeSoltar(b, o('p1', 'b>p1', 'b'), 'raiz:frentes')).toBe(false);
  expect(podeSoltar(b, o('p2', 'p2', 'raiz:projetos'), 'raiz:projetos')).toBe(false);
  expect(podeSoltar(b, o('p2', 'p2', 'raiz:projetos'), 'a')).toBe(true);
  expect(podeSoltar(b, o('p2', 'p2', 'raiz:projetos'), 'entrada')).toBe(false);
  // não entra dentro de um projeto, nem dentro de si mesmo
  expect(podeSoltar(b, o('p2', 'p2', 'raiz:projetos'), 'p1')).toBe(false);
});

test('podeArrastar e ehAtalhoEm: atalho de não-projeto fica; projeto sempre anda; Entrada nunca', () => {
  const b = base();
  expect(podeArrastar(b.entidades.sub2!, 'b')).toBe(false);
  expect(podeArrastar(b.entidades.sub2!, 'a')).toBe(true);
  expect(podeArrastar(b.entidades.p1!, 'b')).toBe(true);
  expect(podeArrastar(b.entidades.entrada!, 'raiz:entrada')).toBe(false);
  expect(ehAtalhoEm(b.entidades.sub2!, 'b')).toBe(true);
  expect(ehAtalhoEm(b.entidades.p1!, 'raiz:projetos')).toBe(false);
});

test('planoMover: nota entre frentes gera uma mudança íntegra', () => {
  const b = base(), p = planoMover(b, o('n1', 'a>n1', 'a'), 'b');
  expect(p?.titulo).toBe('N1 foi para B');
  const r = aplicado(b, p!.mudanca);
  expect(r.entidades.a!.filhos).toEqual(['sub', 'sub2']);
  expect(r.entidades.b!.filhos).toEqual(['p1', 'sub2', 'n1']);
});

test('planoMover: frente do topo para dentro de outra, e de volta ao topo', () => {
  const b = base(), p = planoMover(b, o('a', 'a', 'raiz:frentes'), 'b');
  const r = aplicado(b, p!.mudanca);
  expect(r.raizFrentes).toEqual(['b']);
  expect(r.entidades.b!.filhos).toContain('a');
  const volta = planoMover(r, o('a', 'b>a', 'b'), 'raiz:frentes');
  const r2 = aplicado(r, volta!.mudanca);
  expect(r2.raizFrentes).toEqual(['b', 'a']);
  expect(r2.entidades.b!.filhos).not.toContain('a');
});

test('planoMover: a casa acompanha a entidade', () => {
  const b = base(), r = aplicado(b, planoMover(b, o('sub2', 'a>sub2', 'a'), 'raiz:frentes')!.mudanca);
  expect(r.entidades.sub2!.casa).toBeUndefined();
  expect(r.raizFrentes).toContain('sub2');
});

test('planoMover: projeto sai da frente antiga, entra na nova e continua em Projetos', () => {
  const b = base(), p = planoMover(b, o('p1', 'b>p1', 'b'), 'a');
  expect(p?.detalhe).toBe('Saiu de B. Continua em Projetos.');
  const r = aplicado(b, p!.mudanca);
  expect(r.entidades.b!.filhos).not.toContain('p1');
  expect(r.entidades.a!.filhos).toContain('p1');
  expect(r.raizProjetos).toEqual(['p1', 'p2']);
  const so = planoMover(r, o('p1', 'a>p1', 'a'), 'raiz:projetos');
  expect(so?.titulo).toBe('P1 saiu de A');
  expect(aplicado(r, so!.mudanca).entidades.a!.filhos).not.toContain('p1');
});

test('planoRenomear: muda só o título; vazio ou igual não manda nada', () => {
  const b = base(), e = b.entidades['sub2']!;
  const p = planoRenomear(b, 'sub2', '  Outro nome  ');
  expect(p?.mudanca.entidades?.['sub2']).toMatchObject({ id: 'sub2', titulo: 'Outro nome', filhos: e.filhos });
  expect(planoRenomear(b, 'sub2', '   ')).toBeNull();
  expect(planoRenomear(b, 'sub2', e.titulo)).toBeNull();
  expect(planoRenomear(b, 'nao-existe', 'x')).toBeNull();
});

test('planoTirar: tira o atalho e a entidade continua na casa', () => {
  const b = base(), p = planoTirar(b, o('sub2', 'b>sub2', 'b'));
  expect(p?.detalhe).toBe('Continua em A.');
  expect(aplicado(b, p!.mudanca).entidades.b!.filhos).toEqual(['p1']);
});

test('destinosPara: só onde dá para soltar, com o nível de cada lugar', () => {
  const b = base(), d = destinosPara(b, o('n1', 'a>n1', 'a'), 'nome-az');
  expect(d.map(x => x.ch)).toEqual(['entrada', 'a>sub', 'a>sub2', 'b', 'p1', 'p2']); // os atalhos de b não entram
  expect(d.find(x => x.ch === 'a>sub')?.nivel).toBe(1);
  const dp = destinosPara(b, o('p1', 'b>p1', 'b'), 'nome-az');
  expect(dp[0]?.ch).toBe('raiz:projetos');
  expect(dp.map(x => x.ch)).toContain('a');
  expect(dp.map(x => x.ch)).not.toContain('b');
});

test('aApagar: vai junto o que mora dentro; projetos e atalhos de outras casas ficam', () => {
  const b = base();
  expect([...aApagar(b, 'a')].sort()).toEqual(['a', 'n1', 'n3', 'sub', 'sub2']);
  // b guarda o projeto p1 e o atalho de sub2 (casa a): nenhum dos dois vai
  expect([...aApagar(b, 'b')]).toEqual(['b']);
  expect([...aApagar(b, 'p1')].sort()).toEqual(['n2', 'p1']);
});

test('planoApagar: tira dos pais e das raízes, limpa o chefe e mantém a árvore íntegra', () => {
  const b = base();
  b.entidades.n1 = { ...b.entidades.n1!, chefe: 'n3' };
  const p = planoApagar(b, 'a')!;
  expect(p.detalhe).toBe('Com 4 coisas que estavam dentro.');
  const r = aplicado(b, p.mudanca);
  expect(r.raizFrentes).toEqual(['b']);
  expect(r.entidades.b!.filhos).toEqual(['p1']); // o atalho de sub2 sai junto com a casa dele
  expect(r.entidades.sub2).toBeUndefined();
  const q = planoApagar(b, 'p1')!;
  const r2 = aplicado(b, q.mudanca);
  expect(r2.raizProjetos).toEqual(['p2']);
  expect(r2.entidades.b!.filhos).toEqual(['sub2']);
  expect(planoApagar(b, 'entrada')).toBeNull();
});

test('planoCriar: nota no pai, frente e projeto nas raízes, cor própria e conteúdo', () => {
  const b = base();
  const n = planoCriar(b, 'a', 'nota', 'Ideia nova')!;
  expect(n.id).toBe('a/ideia-nova');
  expect(n.titulo).toBe('Nota criada em A');
  expect(n.caminho).toEqual(['a', 'a/ideia-nova']);
  const r = aplicado(b, n.mudanca);
  expect(r.entidades['a/ideia-nova']?.conteudo).toBe('# Ideia nova\n');
  expect(r.entidades.a!.filhos).toEqual(['sub', 'n1', 'sub2', 'a/ideia-nova']);

  const f = planoCriar(b, 'raiz:frentes', 'frente', 'Saúde')!;
  expect(f.id).toBe('saude');
  expect(aplicado(b, f.mudanca).raizFrentes).toEqual(['a', 'b', 'saude']);
  expect(aplicado(b, f.mudanca).entidades.saude?.cor).toBe('anil'); // azul já foi usada

  const p = planoCriar(b, 'raiz:projetos', 'projeto', 'Novo app')!;
  const rp = aplicado(b, p.mudanca);
  expect(rp.raizProjetos).toEqual(['p1', 'p2', 'novo-app']);
  expect(rp.entidades['novo-app']).toMatchObject({ tipo: 'projeto', casa: 'projetos', icone: 'novo-projeto' });
  expect(p.titulo).toBe('Projeto criado em Projetos');

  expect(planoCriar(b, 'entrada', 'nota', 'Solta')?.detalhe).toBe('O agente vai propor onde ela mora.');
  // o id é livre mesmo com título repetido
  expect(planoCriar(aplicado(b, n.mudanca), 'a', 'nota', 'Ideia nova')?.id).toBe('a/ideia-nova-2');
});

test('ordenarArvore: por nome e por edição, com desempate por nome', () => {
  const l = [e('b', 'frente', [], { mudouEm: '2026-12-02T00:00:00.000Z' }), e('a', 'frente', [], { mudouEm: '2026-12-02T00:00:00.000Z' }), e('c', 'frente', [], { mudouEm: '2026-12-03T00:00:00.000Z' })];
  expect(ordenarArvore(l, 'nome-za').map(x => x.id)).toEqual(['c', 'b', 'a']);
  expect(ordenarArvore(l, 'edicao-recentes').map(x => x.id)).toEqual(['c', 'a', 'b']);
});

test('chavesComFilhos: só lugares que têm filhos, pelo caminho em que aparecem', () => {
  expect(chavesComFilhos(base()).sort()).toEqual(['a', 'a>sub', 'b', 'b>p1', 'entrada', 'p1'].sort());
});
