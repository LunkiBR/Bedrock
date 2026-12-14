// O token do GitHub do perfil aberto: cifrado com o safeStorage do sistema e guardado na pasta do perfil.
// Nunca vai para ajustes.json nem para a interface; ela só sabe se existe um.
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { safeStorage } from 'electron';
import { tm } from './i18n';

let arquivo: string | null = null;
let atual: string | null = null;

// null: nenhum perfil aberto, nenhum token.
export async function carregarToken(de: string | null): Promise<void> {
  arquivo = de;
  atual = null;
  if (!de) return;
  try {
    const dado = await readFile(de);
    atual = cofreSeguro() ? safeStorage.decryptString(dado) : null;
  } catch { atual = null; }
}

// No Linux sem chaveiro o Electron cifra com uma chave fixa ("basic_text"): isso não protege nada, então não conta como cofre.
export function cofreSeguro(): boolean {
  if (!safeStorage.isEncryptionAvailable()) return false;
  const via = (safeStorage as { getSelectedStorageBackend?: () => string }).getSelectedStorageBackend;
  return via ? via.call(safeStorage) !== 'basic_text' : true;
}

export const tokenAtual = (): string | null => atual;

export async function guardarToken(token: string | null): Promise<void> {
  if (!arquivo) throw new Error(tm().githubToken.semPerfil);
  if (token === null) {
    await rm(arquivo, { force: true });
    atual = null;
    return;
  }
  if (!cofreSeguro()) throw new Error(tm().githubToken.semCofre);
  // Grava num arquivo ao lado e troca: nunca fica um arquivo pela metade. Só o dono do usuário lê (0600 onde o sistema respeita).
  const tmp = arquivo + '.tmp';
  await writeFile(tmp, safeStorage.encryptString(token), { mode: 0o600 });
  await rename(tmp, arquivo);
  atual = token;
}
