// O dono da base, como mcp/dono.mjs: ~/.config/bedrock/dono.json (BEDROCK_CONFIG troca a pasta, nos testes).
// Sem arquivo, ou inválido: { nome: 'dono', nomes: [] }. Nunca lança.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export interface Dono { nome: string; nomes: string[] }
export const DONO_PADRAO: Dono = { nome: 'dono', nomes: [] };
const texto = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';

export function lerDono(dir: string = process.env.BEDROCK_CONFIG || join(homedir(), '.config', 'bedrock')): Dono {
  try {
    const j = JSON.parse(readFileSync(join(dir, 'dono.json'), 'utf8')) as { nome?: unknown; nomes?: unknown };
    const nomes = j.nomes ?? [];
    if (!texto(j.nome) || !Array.isArray(nomes) || nomes.length > 10 || !nomes.every(texto)) return { ...DONO_PADRAO };
    return { nome: j.nome.trim(), nomes: nomes.map(n => n.trim()) };
  } catch { return { ...DONO_PADRAO }; }
}
