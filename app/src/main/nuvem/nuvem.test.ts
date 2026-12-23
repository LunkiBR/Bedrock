import { mkdtempSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import type { Base } from '@contrato/base';
import { normalizarEndereco, PedidoLigar, type EstadoNuvem } from '@contrato/nuvem';
import type { NovaNotificacao } from '@contrato/registro';
import type { Opcoes, Rodada } from '../../../../nuvem/cliente.mjs';
import { arquivoDoConflito, juntar } from '../../../../nuvem/juntar.mjs';
import { Armazem, baseVazia } from '../armazem';
import { cifrar, decifrar } from '../cofre';
import { lerEm, montarTexto, porEm, trechos } from './conflitos';
import { lerPainel, Nuvem } from './index';
import type { Motor } from './motor';

const CHAVE = 'bdk_' + 'a'.repeat(43), agora = '2026-12-20T10:00:00.000Z';
const nada = { subiu: 0, desceu: 0, apagou: { aqui: 0, la: 0 }, conflitos: [], fora: [], igual: true };
let raiz: string, armazem: Armazem, estados: EstadoNuvem[], avisos: NovaNotificacao[], rodadas: Rodada[], pedidos: Opcoes[], vigia: ((r: Rodada) => void) | null;

const motor: Motor = {
  vigiar: (_o, f) => { vigia = f; },
  uma: async o => { pedidos.push(o); return rodadas.shift() ?? { ok: true, ...nada }; },
  parar: () => { vigia = null; }
};
const painelVazio = { tokens: [], contas: [], gravacoes: [], entregas: [] };
const criar = (buscar: typeof fetch = async () => Response.json(painelVazio)): Nuvem =>
  new Nuvem({ armazem, dir: join(raiz, 'ligacao'), motor, buscar, aoMudar: e => estados.push(e), avisar: n => avisos.push(n) });

const base = (): Base => ({
  ...baseVazia(), raizFrentes: ['padaria'],
  entidades: {
    ...baseVazia().entidades,
    padaria: { id: 'padaria', tipo: 'frente', titulo: 'Padaria', frase: 'A casa toda', filhos: ['padaria/loja', 'padaria/horario'], itens: [], criadaEm: agora, mudouEm: agora },
    'padaria/loja': { id: 'padaria/loja', tipo: 'projeto', titulo: 'Loja da Vila', frase: 'Aberta em 2021', filhos: [], itens: [], casa: 'padaria', criadaEm: agora, mudouEm: agora },
    'padaria/horario': { id: 'padaria/horario', tipo: 'nota', titulo: 'Horário', conteudo: '# Horário\n\nSemana das 7h às 19h.\n\nDomingo das 7h às 12h.\n\nFeriado fechado.\n', filhos: [], itens: [], casa: 'padaria', criadaEm: agora, mudouEm: agora }
  }
});

beforeEach(async () => {
  raiz = mkdtempSync(join(tmpdir(), 'bedrock-nuvem-'));
  armazem = new Armazem(join(raiz, 'Bedrock'));
  estados = []; avisos = []; rodadas = []; pedidos = []; vigia = null;
  await armazem.abrir(undefined, false);
  await armazem.trocarTudo(base(), 'teste');
});
afterEach(async () => { await armazem.fechar(); await rm(raiz, { recursive: true, force: true }); });

// O PC e a nuvem partem do arquivo de hoje; cada lado muda, a junção decide e escreve os conflitos na pasta, como numa rodada.
async function chocar(rel: string, aqui: (t: string) => string | null, la: (t: string) => string | null): Promise<void> {
  const t = await readFile(join(armazem.raiz, rel), 'utf8'), mapa = (s: string | null): Map<string, Buffer> => new Map(s === null ? [] : [[rel, Buffer.from(s)]]);
  const { final, conflitos } = juntar({ base: mapa(t), aqui: mapa(aqui(t)), la: mapa(la(t)) });
  expect(conflitos.length).toBeGreaterThan(0);
  for (const [c, b] of [...final, ...conflitos.map(x => arquivoDoConflito(x, agora))]) {
    await mkdir(dirname(join(armazem.raiz, c)), { recursive: true });
    await writeFile(join(armazem.raiz, c), b);
  }
  await armazem.lerPasta();
}
const notaRel = (): string => (armazem.caminhoDe('padaria/horario') ?? '').slice(armazem.raiz.length + 1).replaceAll('\\', '/');

test('o endereço digitado vira a origem, e só vale https ou o próprio computador', () => {
  expect(normalizarEndereco(' bedrock.exemplo.com/mcp ')).toBe('https://bedrock.exemplo.com');
  expect(normalizarEndereco('http://127.0.0.1:4555/')).toBe('http://127.0.0.1:4555');
  for (const ruim of ['', 'http://bedrock.exemplo.com', 'https://rita:senha@bedrock.exemplo.com', 'ftp://x.com', 'nada']) expect(normalizarEndereco(ruim)).toBeNull();
  expect(PedidoLigar.safeParse({ endereco: 'x.com', chave: 'bdk_curta' }).success).toBe(false);
});

test('um lugar num JSON é achado por chaves com barra e por item de lista', () => {
  const doc = { entidades: { liga: { frase: 'a' }, 'liga/site': { frase: 'b', itens: [{ id: 'x/1', texto: 'c' }] } } };
  expect(lerEm(doc, 'entidades/liga/site/itens/x/1/texto')).toBe('c');
  expect(porEm(doc, 'entidades/liga/site/itens/x/1/texto', 'd')).toMatchObject({ entidades: { 'liga/site': { itens: [{ id: 'x/1', texto: 'd' }] } } });
  expect(porEm(doc, 'entidades/liga/site/itens/x/1', null)).toMatchObject({ entidades: { liga: { frase: 'a' }, 'liga/site': { itens: [] } } });
  expect(doc.entidades['liga/site'].itens).toHaveLength(1);
});

test('os trechos diferentes de dois textos se escolhem um a um', () => {
  const ts = trechos('a\nb\nc\nd\ne', 'a\nB\nc\nd\nE\nf');
  expect(ts.filter(t => !t.igual)).toEqual([{ aqui: ['b'], nuvem: ['B'] }, { aqui: ['e'], nuvem: ['E', 'f'] }]);
  expect(montarTexto(ts, ['aqui', 'nuvem'])).toBe('a\nb\nc\nd\nE\nf');
  expect(montarTexto(ts, ['aqui', 'aqui'])).toBe('a\nb\nc\nd\ne');
});

test('uma nota mudada nos dois lados: escolher a nuvem num trecho não leva o resto, e dá para voltar', async () => {
  await chocar(notaRel(), t => t.replace('às 12h', 'às 11h').replace('Feriado fechado', 'Feriado das 8h às 10h'), t => t.replace('às 12h', 'às 13h'));
  const n = criar(), [c] = await n.conflitos();
  expect(c).toMatchObject({ tipo: 'nota', titulo: 'Horário', onde: 'Nota em Padaria', partes: [{ aqui: 'Domingo das 7h às 11h.', nuvem: 'Domingo das 7h às 13h.' }, { aqui: 'Feriado das 8h às 10h.', nuvem: 'Feriado fechado.' }] });
  const token = await n.resolver({ id: c?.id ?? '', marca: c?.marca ?? '', escolhas: ['nuvem', 'aqui'] });
  const nota = await readFile(join(armazem.raiz, notaRel()), 'utf8');
  expect(nota).toContain('Domingo das 7h às 13h.');
  expect(nota).toContain('Feriado das 8h às 10h.');
  expect(await n.conflitos()).toEqual([]);
  expect(estados.at(-1)?.conflitos).toBe(0);
  await n.reabrir(token);
  expect(await readFile(join(armazem.raiz, notaRel()), 'utf8')).toContain('às 11h');
  expect(await n.conflitos()).toHaveLength(1);
});

test('uma nota que mudou depois de mostrada não aceita a escolha antiga', async () => {
  await chocar(notaRel(), t => t.replace('às 12h', 'às 11h'), t => t.replace('às 12h', 'às 13h'));
  const n = criar(), [c] = await n.conflitos(), e = armazem.atual().entidades['padaria/horario'];
  if (!c || !e) throw new Error('faltou o conflito');
  await armazem.mudar({ entidades: { [e.id]: { ...e, conteudo: 'Outro texto.\n' } }, rotulo: 'edição' });
  await expect(n.resolver({ id: c.id, marca: c.marca, escolhas: ['nuvem'] })).rejects.toThrow('mudou enquanto');
  expect(armazem.atual().entidades['padaria/horario']?.conteudo).toBe('Outro texto.\n');
});

test('a descrição de um projeto mudada nos dois lados vira o texto da nuvem', async () => {
  await chocar('.bedrock/entidades.json', t => t.replace('Aberta em 2021', 'A primeira loja'), t => t.replace('Aberta em 2021', 'A maior das duas'));
  const n = criar(), [c] = await n.conflitos();
  expect(c).toMatchObject({ tipo: 'campo', titulo: 'Loja da Vila', onde: 'Descrição', entidade: 'padaria/loja', partes: [{ aqui: 'A primeira loja', nuvem: 'A maior das duas' }] });
  await n.resolver({ id: c?.id ?? '', marca: c?.marca ?? '', escolhas: ['nuvem'] });
  expect(armazem.atual().entidades['padaria/loja']?.frase).toBe('A maior das duas');
});

test('uma nota apagada de um lado e mudada do outro: fica, e a pessoa pode apagar e voltar', async () => {
  await chocar(notaRel(), t => t.replace('às 12h', 'às 11h'), () => null);
  const n = criar(), [c] = await n.conflitos();
  expect(c).toMatchObject({ tipo: 'apagado', titulo: 'Horário', partes: [{ nuvem: null }] });
  const token = await n.resolver({ id: c?.id ?? '', marca: c?.marca ?? '', escolhas: ['nuvem'] });
  expect(armazem.atual().entidades['padaria/horario']).toBeUndefined();
  expect(armazem.atual().entidades.padaria?.filhos).toEqual(['padaria/loja']);
  await n.reabrir(token);
  expect(armazem.atual().entidades['padaria/horario']?.titulo).toBe('Horário');
});

test('uma decisão mudada nos dois lados grava no estado do projeto', async () => {
  const rel = '.bedrock/estado/padaria-loja.json', arq = join(armazem.raiz, rel);
  await mkdir(dirname(arq), { recursive: true });
  await writeFile(arq, JSON.stringify({ projeto: 'padaria/loja', decisoes: [{ id: 'd1', texto: 'Pão a R$ 1' }] }, null, 2) + '\n');
  await chocar(rel, t => t.replace('R$ 1', 'R$ 2'), t => t.replace('R$ 1', 'R$ 3'));
  const n = criar(), [c] = await n.conflitos();
  expect(c).toMatchObject({ titulo: 'Loja da Vila', onde: 'Decisão', partes: [{ aqui: 'Pão a R$ 2', nuvem: 'Pão a R$ 3' }] });
  const antes = await readFile(arq, 'utf8'), token = await n.resolver({ id: c?.id ?? '', marca: c?.marca ?? '', escolhas: ['nuvem'] });
  expect(await readFile(arq, 'utf8')).toBe(antes.replace('R$ 2', 'R$ 3'));
  await n.reabrir(token);
  expect(await readFile(arq, 'utf8')).toBe(antes);
});

test('um conflito que aponta para fora da pasta é ignorado', async () => {
  const dir = join(armazem.interna, 'conflitos');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'aaaaaaaaaaaa.json'), JSON.stringify({ id: 'aaaaaaaaaaaa', quando: agora, situacao: 'aberto', caminho: '../fora.txt', onde: '', ficou: null, outro: 'x' }));
  expect(await criar().conflitos()).toEqual([]);
});

test('ligar confere a chave, pergunta antes de juntar duas bases e guarda a ligação', async () => {
  rodadas = [{ ok: true, ...nada, subiu: 5, desceu: 7, igual: false }];
  const n = criar(), pedido = { endereco: 'https://nuvem.teste.com', chave: CHAVE, juntar: false };
  expect(await n.ligar(pedido)).toEqual({ ligou: false, subiriam: 5, desceriam: 7 });
  expect(n.estado().ligada).toBe(false);
  expect(await n.ligar({ ...pedido, juntar: true })).toMatchObject({ ligou: true, estado: { ligada: true, endereco: pedido.endereco, erro: null } });
  expect(pedidos.map(p => p.ensaio ?? false)).toEqual([true, true, false]);
  expect(vigia).not.toBeNull();
  // O segredo não fica à vista, e a mesma ligação volta na próxima abertura.
  if (process.platform === 'win32') expect(await readFile(join(raiz, 'ligacao', 'token'), 'utf8')).not.toContain(CHAVE);
  n.fechar();
  const outra = criar();
  await outra.abrir();
  expect(outra.estado()).toMatchObject({ ligada: true, endereco: pedido.endereco });
  expect((await outra.desligar()).ligada).toBe(false);
  const depois = criar();
  await depois.abrir();
  expect(depois.estado().ligada).toBe(false);
}, 30_000);

test('uma chave que o servidor recusa não liga nada', async () => {
  const n = criar(async () => Response.json({ erro: 'Token inválido.' }, { status: 401 }));
  await expect(n.ligar({ endereco: 'https://nuvem.teste.com', chave: CHAVE, juntar: false })).rejects.toThrow('não aceitou esta chave');
  expect(pedidos).toEqual([]);
  await expect(criar(async () => new Response('<html>')).ligar({ endereco: 'https://site.com', chave: CHAVE, juntar: false })).rejects.toThrow('não é uma nuvem');
});

test('a rodada que falha diz por quê, avisa uma vez e volta ao normal', async () => {
  const n = criar();
  await n.ligar({ endereco: 'https://nuvem.teste.com', chave: CHAVE, juntar: false });
  const erro: Rodada = { ok: false, codigo: 'apagar_muito', erro: 'Esta rodada apagaria 45 arquivos na nuvem. Nada mudou. Se é isso mesmo, confirme.' };
  vigia?.(erro); vigia?.(erro);
  await expect.poll(() => n.estado().erro).toMatchObject({ codigo: 'apagar_muito', somem: { n: 45, aqui: false } });
  await expect.poll(() => avisos.length).toBe(1);
  await n.agora(true);
  expect(pedidos.at(-1)?.confirmarApagar).toBe(true);
  expect(n.estado()).toMatchObject({ erro: null });
}, 20_000);

test('o painel vira quem entra e o que chegou, sem o que foi revogado', () => {
  const p = lerPainel({
    tokens: [{ nome: 'Claude do celular', escopo: 'escrita', usado: agora, revogado: null }, { nome: 'Velho', escopo: 'leitura', usado: null, revogado: agora }],
    contas: [{ nome: 'Rita', dono: true, revogada: null }, { nome: 'Duet', dono: false, revogada: null }],
    gravacoes: [
      { n: 3, quando: agora, nome: 'Rita', acao: 'desfazer', titulo: 'Desfez', desfaz: 2 },
      { n: 2, quando: agora, nome: 'Duet', acao: 'anotar', tipo: 'decisao', titulo: 'Decisão', depois: 'Fecha às 13h', quem: 'Duet (ouviu de Dora)', projeto: { tipo: 'projeto', id: 'padaria/loja', titulo: 'Loja da Vila' }, entrega: 1, desfeitaPor: 3 }
    ],
    entregas: [{ n: 1, quando: agora, nome: 'Duet', situacao: 'pronta', texto: 'Falei com a Dora.' }, { n: 2, quando: agora, nome: 'Duet', situacao: 'pergunta', texto: 'Mudou o preço.', perguntas: [{ pergunta: 'De qual loja?' }, { pergunta: 'Quando?', resposta: 'Hoje' }] }]
  }, base());
  expect(p.acessos.map(a => a.nome)).toEqual(['Claude do celular', 'Duet']);
  expect(p.gravacoes).toEqual([expect.objectContaining({ n: 2, tipo: 'decisao', quem: 'Duet', disse: 'Duet (ouviu de Dora)', entidade: 'padaria/loja', entrega: 'Falei com a Dora.', desfeita: 3 })]);
  expect(p.entregas).toEqual([expect.objectContaining({ n: 2, situacao: 'pergunta', perguntas: ['De qual loja?'] })]);
});

test('o cofre abre o que guardou, e o cliente da linha de comando também', async () => {
  const { lerToken } = await import('../../../../nuvem/cliente.mjs') as unknown as { lerToken: (dir: string) => string };
  await mkdir(join(raiz, 'cofre'));
  await writeFile(join(raiz, 'cofre', 'token'), await cifrar(CHAVE));
  expect(lerToken(join(raiz, 'cofre'))).toBe(CHAVE);
  expect(await decifrar(await readFile(join(raiz, 'cofre', 'token'), 'utf8'))).toBe(CHAVE);
}, 30_000);
