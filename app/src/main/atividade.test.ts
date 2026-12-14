import { expect, test } from 'vitest';
import type { Base, Entidade } from '@contrato/base';
import { avisoDoAgente, eventosDe, lerLinhas, rotuloDasLinhas } from './atividade';

const ent = (id: string, tipo: Entidade['tipo'], titulo: string, conteudo?: string): Entidade =>
  ({ id, tipo, titulo, filhos: [], itens: [], criadaEm: '2026-12-08T10:00:00.000Z', mudouEm: '2026-12-08T10:00:00.000Z', ...(conteudo === undefined ? {} : { conteudo }) });
const linha = (quando: string, entidade: string | null, resumo: string, extra: object = {}): object =>
  ({ quando, ferramenta: 'anotar', entidade, titulo: 'Atlas', tipo: 'decisao', resumo, origem: 'claude-code', ...extra });
const base = (...es: Entidade[]): Base => ({ versao: 1, raizFrentes: [], raizProjetos: [], entidades: Object.fromEntries(es.map(e => [e.id, e])), fontes: {} });

test('lê só as linhas inteiras e no formato do contrato', () => {
  const texto = JSON.stringify(linha('2026-12-09T10:00:00-03:00', 'atlas', 'Usa Postgres')) + '\n{quebrada\n' + JSON.stringify({ quando: 'ontem' }) + '\n';
  expect(lerLinhas(texto).map(l => l.resumo)).toEqual(['Usa Postgres']);
});

test('o aviso do agente diz o que ele salvou e abre a entidade que existe', () => {
  const b = base(ent('atlas', 'projeto', 'Atlas'));
  const [uma] = lerLinhas(JSON.stringify(linha('2026-12-09T10:00:00-03:00', 'atlas', 'Usa Postgres', { substituiu: 'Usa SQLite' })));
  expect(uma && avisoDoAgente([uma], b)).toEqual({ tipo: 'agente', titulo: 'O agente salvou uma decisão em Atlas', detalhe: 'Usa Postgres Substituiu: Usa SQLite', entidade: 'atlas' });
  const varias = lerLinhas([linha('2026-12-09T10:00:00Z', 'sumiu', 'Um'), ...['Dois', 'Três', 'Quatro', 'Cinco'].map(r => linha('2026-12-09T10:00:00Z', 'atlas', r, { ferramenta: 'escrever', tipo: 'nota' }))].map(x => JSON.stringify(x)).join('\n'));
  expect(avisoDoAgente(varias, b)).toEqual({ tipo: 'agente', titulo: 'O agente fez 5 mudanças', detalhe: 'Um · Dois · Três e mais 2', entidade: 'atlas' });
  expect(rotuloDasLinhas(varias)).toBe('O agente fez 5 mudanças');
});

test('a faixa junta o agente (das linhas de atividade), você e a pasta, desde ontem e sem repetir', () => {
  const desde = Date.parse('2026-12-08T03:00:00.000Z');
  const plano = ent('plano', 'nota', 'Plano', 'a'), plano2 = { ...plano, conteudo: 'b' };
  const h = [
    // Antes de ontem: fica de fora.
    { quando: '2026-12-07T12:00:00.000Z', rotulo: 'Criou Plano', antes: { plano: null }, depois: { plano }, quem: 'voce' },
    // Uma linha antiga, sem quem, lida da pasta.
    { quando: '2026-12-08T12:00:00.000Z', rotulo: 'Mudou na pasta do Bedrock', antes: { plano }, depois: { plano: plano2 } },
    // A mesma nota salva duas vezes pela interface conta uma vez, a mais nova.
    { quando: '2026-12-09T09:00:00.000Z', rotulo: 'Escreveu', antes: { plano: plano2 }, depois: { plano: { ...plano, conteudo: 'c' } } },
    { quando: '2026-12-09T09:05:00.000Z', rotulo: 'Escreveu', antes: { plano: plano2 }, depois: { plano: { ...plano, conteudo: 'd' } } },
    // Só os filhos mudaram: barulho.
    { quando: '2026-12-09T09:10:00.000Z', rotulo: 'Moveu', antes: { obra: ent('obra', 'frente', 'Obra') }, depois: { obra: { ...ent('obra', 'frente', 'Obra'), filhos: ['plano'] } } },
    // Uma fonte lida não muda a entidade.
    { quando: '2026-12-09T09:20:00.000Z', rotulo: 'Leu a fonte x.pdf', antes: null, depois: { fonte: 'f' }, entidade: 'plano' },
    // O agente: a nota espelho mudou na pasta, mas o que conta são as linhas dele, cada uma na sua hora.
    { quando: '2026-12-09T10:00:05.000Z', rotulo: 'O agente fez 2 mudanças', quem: 'agente', antes: { espelho: ent('espelho', 'nota', 'Registro', 'x') }, depois: { espelho: ent('espelho', 'nota', 'Registro', 'y') },
      atividade: [linha('2026-12-09T07:00:00-03:00', 'atlas', 'Usa Postgres', { substituiu: 'Usa SQLite' }), linha('2026-12-09T07:00:01-03:00', null, 'Mandou para a lixeira', { ferramenta: 'organizar', tipo: 'estrutura' })] }
  ].map(x => JSON.stringify(x)).join('\n') + '\n{quebrada';
  // A edição da pasta de ontem e as suas de hoje são a mesma linha na faixa: fica a mais nova, sua.
  expect(eventosDe(h, desde)).toEqual([
    { entidade: 'plano', quando: '2026-12-09T09:05:00.000Z', quem: 'voce', tipo: 'nota', resumo: 'Nota editada: Plano' },
    { entidade: 'atlas', quando: '2026-12-09T10:00:00.000Z', quem: 'agente', tipo: 'decisao', resumo: 'Usa Postgres', substituiu: 'Usa SQLite' }
  ]);
  expect(eventosDe(h, Date.parse('2026-12-08T13:00:00.000Z')).map(e => e.quem)).toEqual(['voce', 'agente']);
  expect(eventosDe(h, Date.parse('2026-12-07T00:00:00.000Z')).map(e => e.resumo)).toEqual(['Nota nova: Plano', 'Nota editada: Plano', 'Usa Postgres']);
});
