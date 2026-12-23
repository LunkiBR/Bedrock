// O cofre do Windows (DPAPI): cifra um segredo que só este usuário do Windows abre, em qualquer programa dele (o Porteiro, a sincronia).
import { spawn } from 'node:child_process';
import { tm } from './i18n';

export function powershell(script: string, env: Record<string, string>, entrada = ''): Promise<string> {
  return new Promise((ok, falha) => {
    // Sem herdar PSModulePath: aberto de dentro do PowerShell 7, o powershell.exe acharia os módulos do 7 e não conseguiria cifrar.
    const semModulos = Object.fromEntries(Object.entries(process.env).filter(([k]) => k.toUpperCase() !== 'PSMODULEPATH'));
    const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { env: { ...semModulos, ...env }, windowsHide: true });
    let saida = '';
    p.stdout.on('data', (d: Buffer) => { saida += d.toString('utf8'); });
    p.on('error', falha);
    p.on('close', cod => (cod === 0 ? ok(saida) : falha(new Error(tm().ia.cofreMudo))));
    // O segredo entra pela entrada padrão: nunca na linha de comando nem no ambiente, que outros processos podem ler.
    p.stdin.end(entrada);
  });
}

// O mesmo formato de guardarToken e lerToken em nuvem/cliente.mjs, sem parar o app enquanto o PowerShell responde.
export const cifrar = async (segredo: string): Promise<string> => (process.platform === 'win32'
  ? (await powershell('ConvertTo-SecureString ([Console]::In.ReadToEnd().Trim()) -AsPlainText -Force | ConvertFrom-SecureString', {}, segredo)).trim() : segredo);
export const decifrar = async (guardado: string): Promise<string> => (process.platform === 'win32'
  ? (await powershell('[Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR(([Console]::In.ReadToEnd().Trim() | ConvertTo-SecureString)))', {}, guardado)).trim() : guardado.trim());
