import { afterEach, describe, expect, it } from 'vitest';
import { avisoDoAgente } from '../atividade';
import { frasePorStatus } from '../ia';
import { montarDiagnostico } from '../diagnostico';
import { f, configurarIdioma, localeMain, plural, tm, validacaoTraduzida } from './index';
import { en } from './en';
import { pt } from './pt';
import { NovoPerfil } from '@contrato/perfil';

const caminhos = (o: unknown, pre = ''): string[] =>
  typeof o === 'string' ? [pre] : Object.entries(o as Record<string, unknown>).flatMap(([k, v]) => caminhos(v, pre ? pre + '.' + k : k));
const folhas = (o: unknown): string[] => (typeof o === 'string' ? [o] : Object.values(o as Record<string, unknown>).flatMap(folhas));

afterEach(() => configurarIdioma(() => 'pt', () => 'pt-BR'));

describe('dicionários do principal', () => {
  it('português e inglês têm as mesmas chaves e nenhuma folha vazia', () => {
    expect(caminhos(en)).toEqual(caminhos(pt));
    for (const d of [pt, en]) for (const t of folhas(d)) expect(t.trim()).not.toBe('');
  });

  it('o inglês só usa variáveis que o português também tem (ou {nome}, no lugar do artigo)', () => {
    const vars = (t: string): string[] => [...t.matchAll(/\{(\w+)\}/g)].map(m => m[1] as string);
    const valor = (d: unknown, c: string): string => c.split('.').reduce((a, k) => (a as Record<string, unknown>)[k], d) as string;
    for (const c of caminhos(pt)) {
      const permitidas = [...vars(valor(pt, c)), 'nome'];
      for (const v of vars(valor(en, c))) expect(permitidas, c).toContain(v);
    }
  });

  it('nenhum texto leva travessão', () => {
    for (const t of [...folhas(pt), ...folhas(en)]) expect(t).not.toContain('—');
  });
});

describe('f e plural', () => {
  it('troca {nome} e deixa o que não tem valor', () => {
    expect(f('Faltam {n} de {total}', { n: 3, total: 'dez' })).toBe('Faltam 3 de dez');
    expect(f('Oi {x}', {})).toBe('Oi {x}');
  });
  it('plural escolhe um ou outros e preenche {n}', () => {
    const par = { um: '{n} nota', outros: '{n} notas' };
    expect([plural(1, par), plural(0, par), plural(5, par)]).toEqual(['1 nota', '0 notas', '5 notas']);
  });
});

describe('idioma', () => {
  it('sem leitor configurado vale o português', () => {
    expect(tm()).toBe(pt);
  });
  it('"sistema" segue a língua do Windows', () => {
    configurarIdioma(() => 'sistema', () => 'pt-BR');
    expect([tm(), localeMain()]).toEqual([pt, 'pt-BR']);
    configurarIdioma(() => 'sistema', () => 'en-US');
    expect([tm(), localeMain()]).toEqual([en, 'en-US']);
  });
  it('a escolha explícita vale mais que o sistema, e é lida a cada uso', () => {
    let escolha: 'pt' | 'en' | 'sistema' = 'en';
    configurarIdioma(() => escolha, () => 'pt-BR');
    expect(tm()).toBe(en);
    escolha = 'pt';
    expect(tm()).toBe(pt);
  });
});

describe('mensagens nas duas línguas', () => {
  it('validação do contrato: a mensagem do zod sai no idioma de agora', () => {
    const r = NovoPerfil.safeParse({ nome: '', senha: null });
    const msg = r.error?.issues[0]?.message ?? '';
    expect(validacaoTraduzida(msg)).toBe('Diga um nome.');
    configurarIdioma(() => 'en', () => 'pt-BR');
    expect(validacaoTraduzida(msg)).toBe('Enter a name.');
    expect(validacaoTraduzida('Mensagem fora do dicionário')).toBe('Mensagem fora do dicionário');
  });

  it('ia: o aviso do provedor usa o artigo em português e o nome em inglês', () => {
    expect(frasePorStatus('anthropic', 429).mensagem).toBe('A Anthropic pediu para esperar: a conta está no limite ou sem crédito.');
    configurarIdioma(() => 'en', () => 'pt-BR');
    expect(frasePorStatus('anthropic', 429).mensagem).toBe('Anthropic asked to wait: the account is at its limit or out of credit.');
  });

  it('aviso do agente com plural e entidade', () => {
    const base = { versao: 1, raizFrentes: [], raizProjetos: [], entidades: {}, fontes: {} } as never;
    const l = (resumo: string) => ({ quando: '2026-01-01T00:00:00Z', ferramenta: 'anotar', tipo: 'decisao', resumo }) as never;
    expect(avisoDoAgente([l('a'), l('b')], base).titulo).toBe('O agente fez 2 mudanças');
    configurarIdioma(() => 'en', () => 'pt-BR');
    expect(avisoDoAgente([l('a'), l('b')], base).titulo).toBe('The agent made 2 changes');
    expect(avisoDoAgente([l('a')], base).titulo).toBe('The agent saved a decision');
  });

  it('diagnóstico copiado vem no idioma da pessoa', () => {
    const a = { app: '1', electron: '2', node: '3', sistema: 'win32', canal: 'beta', atualizador: 'ocioso' };
    expect(montarDiagnostico(a, '')).toContain('Últimas linhas do registro:\n(vazio)');
    configurarIdioma(() => 'en', () => 'pt-BR');
    expect(montarDiagnostico(a, '')).toContain('Last lines of the log:\n(empty)');
  });
});
