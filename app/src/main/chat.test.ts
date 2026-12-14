import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { gravarCartoes, lerCartoes } from './chat';

describe('cartões das escritas no chat', () => {
  it('sem arquivo ficam desligados; gravar liga e desliga no formato que o MCP lê', async () => {
    const dir = join(await mkdtemp(join(tmpdir(), 'bedrock-chat-')), 'config');
    expect(await lerCartoes(dir)).toBe(false);
    await gravarCartoes(true, dir);
    expect(await lerCartoes(dir)).toBe(true);
    expect(JSON.parse(await readFile(join(dir, 'chat.json'), 'utf8'))).toEqual({ cartoesEscrita: true });
    await gravarCartoes(false, dir);
    expect(await lerCartoes(dir)).toBe(false);
  });
});
