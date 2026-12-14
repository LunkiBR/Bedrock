import { describe, expect, it } from 'vitest';
import type { Base, Entidade } from '@contrato/base';
import { construir, ligacoesDe, textoLigacao } from './modelo';

const T = '2026-01-01T00:00:00.000Z';
const e = (id: string, tipo: Entidade['tipo'], extra: Partial<Entidade> = {}): Entidade => ({ id, tipo, titulo: id, filhos: [], itens: [], criadaEm: T, mudouEm: T, ...extra });
const base = (ents: Entidade[], raizFrentes: string[], raizProjetos: string[]): Base => ({ versao: 1, raizFrentes, raizProjetos, entidades: Object.fromEntries(ents.map(x => [x.id, x])), fontes: {} });

// Duas frentes; Farol e Vela são projetos (casa na raiz), mostrados na frente por atalho.
const b = base([
  e('clientes', 'frente', { filhos: ['farol', 'vela'] }),
  e('produtos', 'frente', { filhos: ['bedrock'] }),
  e('farol', 'projeto', { titulo: 'Farol', casa: 'projetos', filhos: ['farol/a', 'farol/b'], apelidos: ['Lavanda'] }),
  e('vela', 'projeto', { titulo: 'Vela', casa: 'projetos', filhos: ['vela/a'] }),
  e('bedrock', 'projeto', { titulo: 'Bedrock', casa: 'projetos', filhos: ['bedrock/a'] }),
  e('farol/a', 'nota', { titulo: 'Diagnóstico', casa: 'farol', conteudo: 'Veja [[Vela]] e também [[vela/a]].', facetas: { tecnica: ['RAG'] } }),
  e('farol/b', 'nota', { titulo: 'Preços', casa: 'farol', conteudo: 'Nada ligado.', facetas: { tecnica: ['RAG'] } }),
  e('vela/a', 'nota', { titulo: 'Site', casa: 'vela', conteudo: 'Fizemos para a Lavanda, sem link. Bedrock também.' }),
  e('bedrock/a', 'nota', { titulo: 'Ideia', casa: 'bedrock', conteudo: 'bedrock é o nome. Cita [[Farol]].' })
], ['clientes', 'produtos'], ['farol', 'vela', 'bedrock']);

describe('construir', () => {
  const g = construir(b);
  it('põe os projetos nas frentes, os mais cheios primeiro, e conta as notas de cada um', () => {
    expect(g.faixas.map(f => [f.id, f.projetos.map(p => [p.id, p.notas])])).toEqual([['clientes', [['farol', 2], ['vela', 1]]], ['produtos', [['bedrock', 1]]]]);
    expect(g.notas).toBe(4);
  });
  it('liga por [[link]], juntando os dois sentidos do mesmo par', () => {
    const l = g.ligacoes.find(x => x.a === 'farol' && x.b === 'vela');
    expect(l).toMatchObject({ links: 2, mencoes: 1 }); // dois [[links]] na nota do Farol, e o Site cita Lavanda (apelido do Farol)
    expect(textoLigacao(l!)).toBe('2 links e 1 menção');
  });
  it('conta a menção pelo nome ou apelido, sem link, e não repete o que já é link', () => {
    expect(g.ligacoes.find(x => x.a === 'bedrock' && x.b === 'vela')).toMatchObject({ links: 0, mencoes: 1, exemplo: { de: 'Site', para: 'Bedrock', link: false } });
  });
  it('ordena as ligações de um lugar pelo peso', () => {
    expect(ligacoesDe(g, 'farol').map(l => l.outro)).toEqual(['vela', 'bedrock']);
  });
  it('só oferece a técnica que 2 notas de um projeto citam', () => {
    expect(g.tecnicas.map(t => [t.nome, t.conta.get('farol')])).toEqual([['RAG', 2]]);
  });
  it('mostra num grupo à parte o projeto que nenhuma frente tem', () => {
    const solto = construir(base([e('p', 'projeto', { casa: 'projetos' })], [], ['p']));
    expect(solto.faixas.map(f => [f.titulo, f.projetos.length])).toEqual([['Projetos', 1]]);
  });
});
