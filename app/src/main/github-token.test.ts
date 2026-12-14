import { mkdtemp, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

// Um cofre de mentira que inverte os bytes: o suficiente para provar que o arquivo não guarda o texto puro.
vi.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (t: string) => Buffer.from(t).reverse(),
    decryptString: (b: Buffer) => Buffer.from(b).reverse().toString()
  }
}));
const { carregarToken, guardarToken, tokenAtual } = await import('./github-token');

const TOKEN = 'github_pat_11AAAAAAA0abcdefghijklmnop_qrstuvwxyz0123456789';

describe('token do GitHub', () => {
  it('grava cifrado, sem sobras, e volta ao reabrir o perfil', async () => {
    const pasta = await mkdtemp(join(tmpdir(), 'bedrock-token-'));
    const arquivo = join(pasta, 'github.token');
    await carregarToken(arquivo);
    await guardarToken(TOKEN);
    expect(tokenAtual()).toBe(TOKEN);
    expect((await readFile(arquivo)).toString()).not.toContain('github_pat_');
    expect(await readdir(pasta)).toEqual(['github.token']);
    await carregarToken(null);
    expect(tokenAtual()).toBeNull();
    await carregarToken(arquivo);
    expect(tokenAtual()).toBe(TOKEN);
  });
  it('desconectar apaga o arquivo e esquece o token', async () => {
    const pasta = await mkdtemp(join(tmpdir(), 'bedrock-token-'));
    await carregarToken(join(pasta, 'github.token'));
    await guardarToken(TOKEN);
    await guardarToken(null);
    expect(tokenAtual()).toBeNull();
    expect(await readdir(pasta)).toEqual([]);
  });
});
