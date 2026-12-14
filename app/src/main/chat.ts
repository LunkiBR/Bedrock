// Os cartões das escritas no chat do Claude: a escolha fica onde o MCP (mcp/servidor.mjs) a lê ao ligar, em
// ~/.config/bedrock/chat.json, porque o MCP roda com o app fechado. Sem o arquivo, desligados.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { dirIa } from './ia';

const arquivo = (dir: string): string => join(dir, 'chat.json');

export async function lerCartoes(dir = dirIa()): Promise<boolean> {
  try { return JSON.parse(await readFile(arquivo(dir), 'utf8')).cartoesEscrita === true; } catch { return false; }
}

export async function gravarCartoes(ligados: boolean, dir = dirIa()): Promise<void> {
  await mkdir(dir, { recursive: true });
  const tmp = arquivo(dir) + '.tmp';
  await writeFile(tmp, JSON.stringify({ cartoesEscrita: ligados }, null, 2) + '\n', 'utf8');
  await rename(tmp, arquivo(dir));
}
