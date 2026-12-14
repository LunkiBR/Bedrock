// O modelo de IA do Porteiro: guarda a escolha e a chave onde o Porteiro (mcp/porteiro.mjs) as lê, fora do app.
// O Porteiro roda com o app fechado, então a chave não pode ficar no safeStorage do Electron, que só o app decifra:
// fica cifrada pelo DPAPI do Windows, que qualquer processo deste usuário do Windows decifra e nenhum outro usuário.
// Os arquivos ficam em ~/.config/bedrock/, fora da pasta do Bedrock (que é sincronizada e lida por agentes).
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { PROVEDORES, Provedor, type EstadoIa, type SalvarIa, type TestarIa } from '@contrato/ia';
import type { ResultadoTeste } from '@contrato/ipc';
import { f, tm } from './i18n';

// shortcut: uma escolha e uma chave por usuário do Windows, comum a todos os perfis; separar por perfil quando um computador tiver duas pessoas.
export const dirIa = (casa = homedir()): string => join(casa, '.config', 'bedrock');
const arqEscolha = (dir: string): string => join(dir, 'porteiro.json');
// A chave da Anthropic mantém o nome de antes do seletor de provedor, que o "node porteiro.mjs chave" já grava.
export const arqChave = (dir: string, p: Provedor): string => join(dir, p === 'anthropic' ? 'porteiro-chave.dpapi' : `porteiro-chave-${p}.dpapi`);

// O nome do provedor para os dois idiomas: o português precisa do artigo certo (oNome, doNome), o inglês usa o nome.
const nomes = (p: Provedor): { nome: string; oNome: string; doNome: string } => ({ nome: PROVEDORES[p].nome, oNome: PROVEDORES[p].oNome, doNome: PROVEDORES[p].doNome });

const disponivel = (): boolean => process.platform === 'win32';

function powershell(script: string, env: Record<string, string>, entrada = ''): Promise<string> {
  return new Promise((ok, falha) => {
    const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { env: { ...process.env, ...env }, windowsHide: true });
    let saida = '';
    p.stdout.on('data', (d: Buffer) => { saida += d.toString('utf8'); });
    p.on('error', falha);
    p.on('close', cod => (cod === 0 ? ok(saida) : falha(new Error(tm().ia.cofreMudo))));
    // A chave entra pela entrada padrão: nunca na linha de comando nem no ambiente, que outros processos podem ler.
    p.stdin.end(entrada);
  });
}

export async function estadoIa(dir = dirIa()): Promise<EstadoIa> {
  let provedor: Provedor = 'anthropic';
  try { provedor = Provedor.parse(JSON.parse(await readFile(arqEscolha(dir), 'utf8')).provedor); } catch { /* sem escolha ou de outra versão: a Anthropic */ }
  const chaves = Object.fromEntries(Provedor.options.map(p => [p, existsSync(arqChave(dir, p))])) as Record<Provedor, boolean>;
  return { disponivel: disponivel(), provedor, chaves };
}

async function gravarAtomico(arq: string, texto: string): Promise<void> {
  const tmp = arq + '.tmp';
  await writeFile(tmp, texto, { mode: 0o600 });
  await rename(tmp, arq);
}

export async function salvarIa(s: SalvarIa, dir = dirIa()): Promise<EstadoIa> {
  if (!disponivel()) throw new Error(tm().ia.soWindows);
  await mkdir(dir, { recursive: true });
  if (s.chave !== null) {
    const tmp = arqChave(dir, s.provedor) + '.tmp';
    await powershell('$k = [Console]::In.ReadToEnd().Trim(); ConvertTo-SecureString $k -AsPlainText -Force | ConvertFrom-SecureString | Set-Content -Encoding ascii -LiteralPath $env:BEDROCK_ARQ_CHAVE',
      { BEDROCK_ARQ_CHAVE: tmp }, s.chave);
    await rename(tmp, arqChave(dir, s.provedor));
  } else if (!existsSync(arqChave(dir, s.provedor))) {
    throw new Error(f(tm().ia.coleAChave, nomes(s.provedor)));
  }
  await gravarAtomico(arqEscolha(dir), JSON.stringify({ provedor: s.provedor }, null, 2) + '\n');
  return estadoIa(dir);
}

export async function removerChave(p: Provedor, dir = dirIa()): Promise<EstadoIa> {
  await rm(arqChave(dir, p), { force: true });
  return estadoIa(dir);
}

export async function lerChave(p: Provedor, dir = dirIa()): Promise<string> {
  const arq = arqChave(dir, p);
  if (!existsSync(arq)) throw new Error(f(tm().ia.semChave, nomes(p)));
  const chave = (await powershell('$s = Get-Content -LiteralPath $env:BEDROCK_ARQ_CHAVE | ConvertTo-SecureString; [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))',
    { BEDROCK_ARQ_CHAVE: arq })).trim();
  if (!PROVEDORES[p].chave.test(chave)) throw new Error(tm().ia.chaveNaoAbriu);
  return chave;
}

// O pedido que confere a chave e o acesso ao modelo de uma vez, sem gastar tokens: ler os dados do modelo.
export function pedidoDeTeste(p: Provedor, chave: string): { url: string; headers: Record<string, string> } {
  const m = encodeURIComponent(PROVEDORES[p].modelo.id);
  if (p === 'anthropic') return { url: `https://api.anthropic.com/v1/models/${m}`, headers: { 'x-api-key': chave, 'anthropic-version': '2023-06-01' } };
  if (p === 'openai') return { url: `https://api.openai.com/v1/models/${m}`, headers: { authorization: `Bearer ${chave}` } };
  return { url: `https://generativelanguage.googleapis.com/v1beta/models/${m}`, headers: { 'x-goog-api-key': chave } };
}

export function frasePorStatus(p: Provedor, status: number): ResultadoTeste {
  const t = tm().ia, vars = { ...nomes(p), modelo: PROVEDORES[p].modelo.nome, status };
  if (status >= 200 && status < 300) return { ok: true, mensagem: f(t.funciona, vars) };
  if (status === 401 || status === 403) return { ok: false, mensagem: f(t.recusou, vars) };
  if (status === 404) return { ok: false, mensagem: f(t.semAcessoAoModelo, vars) + (p === 'openai' ? t.confiraProjeto : t.modeloSaiu) };
  if (status === 429) return { ok: false, mensagem: f(t.limite, vars) };
  return { ok: false, mensagem: f(t.erroHttp, vars) };
}

export async function testarIa(t: TestarIa, dir = dirIa()): Promise<ResultadoTeste> {
  const chave = t.chave ?? (await lerChave(t.provedor, dir));
  const { url, headers } = pedidoDeTeste(t.provedor, chave);
  try {
    // Um redirecionamento é recusado: a chave só vai para o endereço do provedor.
    const r = await fetch(url, { headers, redirect: 'error', signal: AbortSignal.timeout(10_000) });
    return frasePorStatus(t.provedor, r.status);
  } catch {
    return { ok: false, mensagem: f(tm().ia.semResposta, nomes(t.provedor)) };
  }
}
