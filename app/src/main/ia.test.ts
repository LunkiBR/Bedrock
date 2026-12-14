import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { custoPorAnotacao, PROVEDORES, SalvarIa } from '@contrato/ia';
import { arqChave, estadoIa, frasePorStatus, lerChave, pedidoDeTeste, removerChave, salvarIa } from './ia';

const CHAVE = 'sk-ant-api03-' + 'a'.repeat(40);
const novaPasta = (): Promise<string> => mkdtemp(join(tmpdir(), 'bedrock-ia-'));

describe('modelo de IA do Porteiro', () => {
  it('sem nada guardado, o provedor é a Anthropic e não há chave', async () => {
    const e = await estadoIa(await novaPasta());
    expect(e.provedor).toBe('anthropic');
    expect(e.chaves).toEqual({ anthropic: false, openai: false, gemini: false });
  });

  it('confere a chave pelo formato do provedor', () => {
    expect(SalvarIa.safeParse({ provedor: 'anthropic', chave: CHAVE }).success).toBe(true);
    expect(SalvarIa.safeParse({ provedor: 'openai', chave: CHAVE }).success).toBe(false);
    expect(SalvarIa.safeParse({ provedor: 'gemini', chave: 'AIza' + 'b'.repeat(35) }).success).toBe(true);
    expect(SalvarIa.safeParse({ provedor: 'openai', chave: null }).success).toBe(true);
    expect(SalvarIa.safeParse({ provedor: 'anthropic', chave: 'sk-ant-admin01-' + 'a'.repeat(30) }).success).toBe(false);
  });

  it('o teste lê os dados do modelo, com a chave só no cabeçalho', () => {
    for (const p of ['anthropic', 'openai', 'gemini'] as const) {
      const { url, headers } = pedidoDeTeste(p, 'CHAVE');
      expect(url.startsWith('https://')).toBe(true);
      expect(url).not.toContain('CHAVE');
      expect(url).toContain(PROVEDORES[p].modelo.id);
      expect(Object.values(headers).join(' ')).toContain('CHAVE');
    }
    expect(frasePorStatus('openai', 404)).toEqual({ ok: false, mensagem: 'A chave funciona, mas não chega ao GPT-5 nano. Confira se o projeto da chave libera esse modelo.' });
    expect(frasePorStatus('gemini', 200)).toEqual({ ok: true, mensagem: 'A chave funciona e a conta tem o Gemini 3.1 Flash-Lite.' });
  });

  it('o custo por anotação usa o tamanho medido no PAC', () => {
    expect(custoPorAnotacao(PROVEDORES.anthropic.modelo)).toBeCloseTo(0.0013, 4);
  });

  it('sem chave guardada e sem chave nova, não troca de provedor', async () => {
    const dir = await novaPasta();
    if (process.platform !== 'win32') return;
    await expect(salvarIa({ provedor: 'openai', chave: null }, dir)).rejects.toThrow(/Cole a chave/);
  });

  // O que o Porteiro lê: o arquivo do DPAPI que o "node porteiro.mjs chave" também grava.
  // Fora da CI: no runner do GitHub o PowerShell não consegue cifrar com o DPAPI do usuário.
  it.runIf(process.platform === 'win32' && !process.env.CI)('guarda cifrado pelo DPAPI, lê de volta e remove', async () => {
    const dir = await novaPasta();
    const e = await salvarIa({ provedor: 'anthropic', chave: CHAVE }, dir);
    expect(e.provedor).toBe('anthropic');
    expect(e.chaves.anthropic).toBe(true);
    expect(await readFile(arqChave(dir, 'anthropic'), 'utf8')).not.toContain('sk-ant');
    expect(JSON.parse(await readFile(join(dir, 'porteiro.json'), 'utf8'))).toEqual({ provedor: 'anthropic' });
    expect(await lerChave('anthropic', dir)).toBe(CHAVE);
    expect((await readdir(dir)).sort()).toEqual(['porteiro-chave.dpapi', 'porteiro.json']);
    expect((await removerChave('anthropic', dir)).chaves.anthropic).toBe(false);
  }, 20_000);

  it.runIf(process.platform === 'win32')('uma chave que não abre pede para colar de novo', async () => {
    const dir = await novaPasta();
    await writeFile(arqChave(dir, 'gemini'), 'lixo');
    await expect(lerChave('gemini', dir)).rejects.toThrow();
  }, 20_000);
});
