import { mkdtemp, readdir, readFile, writeFile, mkdir, cp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { EstadoProjeto } from '../contrato/estado.ts';
import { ErroEstado, acrescentarPasso, estado, gravarEstado, lerEstado, lerLinha, lerRegistro, listar, montar, resolver, tituloCurto, tokens } from './index.ts';

const FIXTURES = join(import.meta.dirname, 'fixtures', 'Bedrock');
const HOJE = '2026-12-04';
const temp = (): Promise<string> => mkdtemp(join(tmpdir(), 'bedrock-estado-'));

describe('resolver', () => {
  it('acha o projeto por apelido, título ou id, sem acento e sem caixa', async () => {
    const r = await lerRegistro(FIXTURES);
    for (const nome of ['Nia', 'nia', 'CIAX', 'coletivo de ia', 'CÓLETIVO-DE-IA', 'Coletivo de IA da UniVale', 'ciax', 'univale.ai'])
      expect(resolver(r, nome).id, nome).toBe('ciax');
    expect(resolver(r, 'calendario univale').id).toBe('ciax/calendario-do-coletivo');
    expect(resolver(r, 'calendario-do-coletivo').id).toBe('ciax/calendario-do-coletivo');
    // Entidade antiga, sem caminho nem apelidos, ainda se acha pelo título.
    expect(resolver(r, 'projeto antigo').id).toBe('antigo');
  });

  it('ignora pessoas e notas com o mesmo apelido e recusa nome desconhecido', async () => {
    const r = await lerRegistro(FIXTURES);
    expect(resolver(r, 'Nia').tipo).toBe('projeto');
    expect(() => resolver(r, 'Reunião de kickoff')).toThrow(ErroEstado);
    expect(() => resolver(r, 'ninguém')).toThrow(/nenhum projeto/);
  });

  it('acusa nome ambíguo em vez de escolher um', () => {
    const r = { versao: 1 as const, entidades: {
      a: { id: 'a', tipo: 'projeto', titulo: 'A', caminho: 'a', apelidos: ['Coletivo'] },
      b: { id: 'b', tipo: 'projeto', titulo: 'B', apelidos: ['coletivo'] }
    } };
    expect(() => resolver(r, 'COLETIVO')).toThrow(/ambíguo: a, b/);
  });
});

describe('estado e orçamento', () => {
  it('entrega tudo na ordem do container quando cabe, com o inferido marcado e o vencido fora', async () => {
    const r = await estado('Nia', { pasta: FIXTURES, orcamento: 5000, hoje: HOJE });
    expect(r.deFora).toEqual([]);
    expect(r.texto).not.toContain('## Fora daqui');
    const ordem = ['# Coletivo de IA da UniVale', '## Onde está', '## Decidido', '## Em aberto', '## Fatos', '## Ligado a', '## Notas', '## Fontes', '## Livre'];
    const posicoes = ordem.map(t => r.texto.indexOf(t));
    expect(posicoes.every(p => p >= 0)).toBe(true);
    expect([...posicoes].sort((a, b) => a - b)).toEqual(posicoes);
    expect(r.texto).toContain('- A capacitação deve terminar antes do Festival Aurora. [a-2, 2026-11-28, inferida]');
    expect(r.texto).toContain('- Reuniões do núcleo às quintas, 19h. [d-2, 2026-11-10]');
    expect(r.texto).toContain('- Notas: Projetos/ciax/');
    expect(r.texto).toContain('escopo("Coletivo de IA da UniVale")');
    expect(r.texto).not.toContain('Reuniões às terças');
    expect(r.estado.decisoes.map(d => d.id)).toEqual(['d-3', 'd-2']);
    expect(r.estado.indice.notas[0]).toEqual({ id: 'ciax/reuniao-kickoff', titulo: 'Reunião de kickoff' });
    expect(r.texto).not.toContain('Projetos/ciax/playbook.md');
  });

  it('corta no orçamento sem perder o mais recente de cada parte e lista o que ficou de fora', async () => {
    const tudo = await estado('ciax', { pasta: FIXTURES, orcamento: 5000, hoje: HOJE });
    // Abaixo do piso: o resumo e o item mais recente de cada parte 1 a 4 vão mesmo assim, e o aviso diz por quê.
    const minimo = await estado('ciax', { pasta: FIXTURES, orcamento: 10, hoje: HOJE });
    expect(minimo.estado.resumo).toBe(tudo.estado.resumo);
    expect([minimo.estado.agora, minimo.estado.decisoes, minimo.estado.emAberto].map(l => l.map(a => a.id))).toEqual([['a-2'], ['d-3'], ['e-2']]);
    expect(minimo.estado.ligadoA).toHaveLength(1);
    expect(minimo.texto).toContain('pequeno demais');
    expect(minimo.deFora.map(d => d.parte)).toEqual(['decisões', 'em aberto', 'agora', 'ligado a', 'índice: notas', 'índice: fontes', 'livre']);
    for (const orcamento of [minimo.tokens + 5, minimo.tokens + 20, Math.floor((minimo.tokens + tudo.tokens) / 2), tudo.tokens - 1]) {
      const r = await estado('ciax', { pasta: FIXTURES, orcamento, hoje: HOJE });
      expect(r.tokens, `orçamento ${orcamento}`).toBeLessThanOrEqual(orcamento);
      expect(r.texto).toMatch(/## Fora daqui\n.*Ficaram de fora: /);
      // Cada parte entrega um prefixo dela mesma, e o aviso conta exatamente o resto.
      for (const k of ['agora', 'decisoes', 'emAberto', 'ligadoA'] as const) {
        expect(r.estado[k].length).toBeGreaterThan(0);
        expect(tudo.estado[k].slice(0, r.estado[k].length)).toEqual(r.estado[k]);
      }
      const fora = Object.fromEntries(r.deFora.map(d => [d.parte, d.fora]));
      expect(fora['decisões'] ?? 0).toBe(tudo.estado.decisoes.length - r.estado.decisoes.length);
      expect(fora['índice: notas'] ?? 0).toBe(tudo.estado.indice.notas.length - r.estado.indice.notas.length);
    }
    const r = await estado('ciax', { pasta: FIXTURES, orcamento: tudo.tokens - 1, hoje: HOJE });
    expect(r.deFora.at(-1)).toEqual({ parte: 'livre', fora: 1, total: 1 });
    expect(r.estado.livre).toBe('');
  });

  it('um agora enorme não tira decisões nem em aberto do orçamento', () => {
    const afirmacao = (id: string, tipo: 'fato' | 'decisao' | 'intencao', data: string, texto: string) =>
      ({ id, tipo, texto, quemDisse: 'Mari', firmeza: 'dito', origem: 'inferido', confianca: 'media', data }) as const;
    const e = estadoDe({
      agora: Array.from({ length: 500 }, (_, n) => afirmacao(`a-${n}`, 'fato', `2026-0${1 + (n % 9)}-10`, `Fato número ${n} com um texto de tamanho razoável para pesar.`)),
      decisoes: [afirmacao('d-1', 'decisao', '2026-10-01', 'Decisão antiga.'), afirmacao('d-2', 'decisao', '2026-12-01', 'Decisão nova.'), afirmacao('d-3', 'decisao', '2026-11-01', 'Decisão do meio.')],
      emAberto: [afirmacao('e-1', 'intencao', '2026-11-01', 'Passo um.'), afirmacao('e-2', 'intencao', '2026-12-02', 'Passo dois.')],
      ligadoA: [{ para: 'plane', tipo: 'usa', rotulo: 'Plane' }]
    });
    const r = montar(e, 600, HOJE);
    expect(r.tokens).toBeLessThanOrEqual(600);
    expect(r.estado.decisoes.map(d => d.id)).toEqual(['d-2', 'd-3', 'd-1']);
    expect(r.estado.emAberto.map(d => d.id)).toEqual(['e-2', 'e-1']);
    expect(r.estado.ligadoA).toHaveLength(1);
    expect(r.estado.agora.length).toBeGreaterThan(3);
    expect(r.estado.agora.every((a, n, l) => n === 0 || l[n - 1]!.data >= a.data)).toBe(true);
    expect(r.deFora).toEqual([{ parte: 'agora', fora: 500 - r.estado.agora.length, total: 500 }]);
    expect(r.texto.indexOf('## Decidido')).toBeLessThan(r.texto.indexOf('## Fatos'));
    expect(r.texto).toMatch(/Ficaram de fora: fatos \d+ de 500\. Veja com escopo\("X"\)/);
  });

  it('o que mudou desde a última sessão vem primeiro e sai das outras partes, com o que deixou de valer', async () => {
    const r = await estado('ciax', { pasta: FIXTURES, orcamento: 5000, hoje: HOJE, desde: '2026-11-28' });
    const mudou = r.texto.slice(r.texto.indexOf('## Mudou desde 2026-11-28'), r.texto.indexOf('## Decidido'));
    expect(mudou.match(/\[(\w-\d)/g)).toEqual(['[e-2', '[e-1', '[a-2']);
    expect(r.texto).not.toContain('## Em aberto');
    expect(r.texto.indexOf('## Mudou desde')).toBeLessThan(r.texto.indexOf('## Decidido'));
    expect(r.estado.emAberto.map(a => a.id)).toEqual(['e-2', 'e-1']);
    const comSaida = await estado('ciax', { pasta: FIXTURES, orcamento: 5000, hoje: HOJE, desde: '2026-11-10' });
    expect(comSaida.texto).toContain('- Deixou de valer (decisão): Reuniões às terças. [d-1, 2026-11-10]');
    expect(comSaida.texto).toContain('- Novo (decisão): Reuniões do núcleo às quintas, 19h. [d-2, 2026-11-10]');
    expect(comSaida.estado.decisoes.map(d => d.id)).not.toContain('d-1');
    // A anotação que o Porteiro desmembrou não "deixou de valer": as partes dela entram como novas.
    const af = (id: string, extra: object) => ({ id, tipo: 'fato', texto: `Texto de ${id}.`, quemDisse: 'agente', firmeza: 'dito', origem: 'lido', data: '2026-12-03', ...extra }) as const;
    const r2 = montar(estadoDe({ agora: [af('longa', { validaAte: '2026-12-04', desmembradaEm: ['p-1'] }), af('p-1', { origem: 'inferido', confianca: 'alta', data: '2026-12-04' })] }), 5000, HOJE, { desde: '2026-12-04' });
    expect(r2.texto).toContain('- Novo (fato): Texto de p-1. [p-1, 2026-12-04]');
    expect(r2.texto).not.toContain('longa');
  });

  it('o título curto tira a data do começo e corta em palavra inteira', () => {
    expect(tituloCurto('2026-12-09: o pacote terceiro foi refeito a pedido da Mari. Folhas novas.')).toBe('o pacote terceiro foi refeito a pedido da Mari.');
    expect(tituloCurto('Correção em 2026-12-09: o TO BE do pacote novo não usa a Fábrica Reconfigurável.')).toBe('o TO BE do pacote novo não usa a Fábrica Reconfigurável.');
    const longo = tituloCurto('palavra '.repeat(40));
    expect(longo.length).toBeLessThanOrEqual(113);
    expect(longo).toMatch(/palavra\.\.\.$/);
  });

  it('o livre só entra inteiro', () => {
    const e = estadoDe({ livre: 'a'.repeat(700) });
    const base = montar(e, 5000, HOJE);
    const r = montar(e, base.tokens - 10, HOJE);
    expect(r.texto).not.toContain('aaaa');
    expect(r.deFora).toEqual([{ parte: 'livre', fora: 1, total: 1 }]);
  });

  it('estima tokens de forma conservadora', () => {
    expect(tokens('')).toBe(0);
    expect(tokens('abcdefg')).toBe(2);
  });
});

// Um estado mínimo com os padrões do esquema, mais o que o teste trouxer.
const estadoDe = (extra: Partial<z.input<typeof EstadoProjeto>>): EstadoProjeto =>
  EstadoProjeto.parse({ versao: 1, projeto: 'x', titulo: 'X', atualizado: HOJE, resumo: 'curto', ...extra });

describe('JSON inválido', () => {
  const pastaCom = async (estadoTexto: string, registro?: string): Promise<string> => {
    const p = await temp();
    await cp(join(FIXTURES, '.bedrock', 'entidades.json'), join(p, '.bedrock', 'entidades.json'), { recursive: true });
    if (registro !== undefined) await writeFile(join(p, '.bedrock', 'entidades.json'), registro);
    await mkdir(join(p, '.bedrock', 'estado'), { recursive: true });
    await writeFile(join(p, '.bedrock', 'estado', 'ciax.json'), estadoTexto);
    return p;
  };

  it('JSON quebrado vira ErroEstado com o caminho', async () => {
    const p = await pastaCom('{"versao": 1,');
    await expect(estado('Nia', { pasta: p })).rejects.toThrow(/JSON ilegível em .*ciax\.json/);
  });

  it('formato errado vira ErroEstado dizendo o campo', async () => {
    const p = await pastaCom(JSON.stringify({ versao: 1, projeto: 'ciax', titulo: 'x', atualizado: 'ontem', resumo: '' }));
    await expect(estado('Nia', { pasta: p })).rejects.toThrow(/formato inválido[\s\S]*atualizado/);
  });

  it('registro inválido e estado ausente também', async () => {
    const p = await pastaCom('{}', '{"versao": 2, "entidades": []}');
    await expect(estado('Nia', { pasta: p })).rejects.toThrow(/entidades\.json[\s\S]*versao/);
    // A lista solta, formato antigo deste módulo, não passa: entidades é um objeto por id.
    const lista = await pastaCom('{}', '{"versao": 1, "entidades": [{"id": "ciax", "tipo": "projeto", "titulo": "x"}]}');
    await expect(estado('Nia', { pasta: lista })).rejects.toThrow(/entidades\.json[\s\S]*entidades/);
    await expect(lerEstado(FIXTURES, 'ciax/calendario-do-coletivo')).rejects.toThrow(/não existe/);
    await expect(estado('calendario do coletivo', { pasta: FIXTURES })).rejects.toThrow('"Calendário do Coletivo" (ciax/calendario-do-coletivo) não tem estado gravado');
    await expect(lerEstado(FIXTURES, 'a/../../fora')).rejects.toThrow(/id inválido/);
  });

  it('listar pula quem não tem estado e mostra o erro de quem está quebrado', async () => {
    expect((await listar(FIXTURES)).map(i => [i.id, i.etapa, i.atualizado])).toEqual([
      ['bedrock', 'construção', '2026-12-04'],
      ['ciax', 'estruturação', '2026-12-03']
    ]);
    const p = await pastaCom('não é json');
    const [item] = await listar(p);
    expect(item?.erro).toMatch(/JSON ilegível/);
  });
});

describe('gravar', () => {
  it('grava de forma atômica e lê de volta igual, sem deixar temporário', async () => {
    const p = await temp();
    const original = await lerEstado(FIXTURES, 'ciax');
    await gravarEstado(p, { ...original, etapa: 'capacitação' });
    expect(await lerEstado(p, 'ciax')).toEqual({ ...original, etapa: 'capacitação' });
    expect(await readdir(join(p, '.bedrock', 'estado'))).toEqual(['ciax.json']);
  });

  it('grava o estado de uma subfrente num arquivo só, com o nome que o MCP lê', async () => {
    const p = await temp();
    const original = await lerEstado(FIXTURES, 'ciax');
    await gravarEstado(p, { ...original, projeto: 'coletivo-de-ia/growth' });
    await acrescentarPasso(p, 'coletivo-de-ia/growth', { data: '2026-12-01', texto: 'Primeiro', quemDisse: 'Mari' });
    expect(await readdir(join(p, '.bedrock', 'estado'))).toEqual(['coletivo-de-ia-growth.json']);
    expect(await readdir(join(p, '.bedrock', 'linha'))).toEqual(['coletivo-de-ia-growth.jsonl']);
    expect((await lerEstado(p, 'coletivo-de-ia/growth')).projeto).toBe('coletivo-de-ia/growth');
  });

  it('recusa estado inválido sem tocar no arquivo que já existe', async () => {
    const p = await temp();
    await gravarEstado(p, await lerEstado(FIXTURES, 'bedrock'));
    const antes = await readFile(join(p, '.bedrock', 'estado', 'bedrock.json'), 'utf8');
    await expect(gravarEstado(p, { versao: 1, projeto: 'bedrock', titulo: 'B', atualizado: '2026-13-40', resumo: '' })).rejects.toThrow(ErroEstado);
    expect(await readFile(join(p, '.bedrock', 'estado', 'bedrock.json'), 'utf8')).toBe(antes);
  });
});

describe('linha do tempo', () => {
  it('acrescenta passos e lê na ordem em que entraram', async () => {
    const p = await temp();
    await acrescentarPasso(p, 'ciax', { data: '2026-12-01', texto: 'Primeiro', quemDisse: 'Mari' });
    await acrescentarPasso(p, 'ciax', { data: '2026-12-02', texto: 'Segundo', quemDisse: 'Mari', fonte: { caminho: 'Projetos/ciax/a.md', bloco: 'b1' } });
    const { passos, ilegiveis } = await lerLinha(p, 'ciax');
    expect(passos.map(x => x.texto)).toEqual(['Primeiro', 'Segundo']);
    expect(passos[1]?.fonte).toEqual({ caminho: 'Projetos/ciax/a.md', bloco: 'b1' });
    expect(ilegiveis).toEqual([]);
  });

  it('lê a fixture, devolve vazio sem arquivo e aponta linhas ilegíveis sem perder as boas', async () => {
    expect((await lerLinha(FIXTURES, 'ciax')).passos).toHaveLength(2);
    expect(await lerLinha(FIXTURES, 'bedrock')).toEqual({ passos: [], ilegiveis: [] });
    const p = await temp();
    await acrescentarPasso(p, 'x', { data: '2026-12-01', texto: 'Bom', quemDisse: 'Mari' });
    await writeFile(join(p, '.bedrock', 'linha', 'x.jsonl'), '{"data":"2026-12-02","tex', { flag: 'a' });
    expect(await lerLinha(p, 'x')).toMatchObject({ ilegiveis: [2], passos: [{ texto: 'Bom' }] });
    await expect(acrescentarPasso(p, 'x', { data: 'hoje', texto: '', quemDisse: 'Mari' })).rejects.toThrow(ErroEstado);
  });
});
