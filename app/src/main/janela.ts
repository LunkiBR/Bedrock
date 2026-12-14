// Onde a janela abre: o último lugar e tamanho (se ainda couber num monitor ligado) ou um tamanho que cabe na tela principal.
import { writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { z } from 'zod';

export interface Retangulo { x: number; y: number; width: number; height: number }

const Salvo = z.object({
  x: z.number().int(), y: z.number().int(), width: z.number().int().positive(), height: z.number().int().positive(),
  maximizada: z.boolean(), cheia: z.boolean().default(false)
});
export type LugarSalvo = z.infer<typeof Salvo>;

export const MINIMO = { width: 480, height: 400 };
const PADRAO = { width: 1320, height: 900 };
// Ao menos esta área da barra de título precisa estar num monitor, para dar para pegar e arrastar a janela.
const VISIVEL = 120;

const sobreposicao = (a: Retangulo, b: Retangulo): number =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

// telas: as áreas úteis (sem a barra de tarefas) dos monitores; a primeira é a principal.
export function lugarInicial(salvo: LugarSalvo | null, telas: Retangulo[]): Retangulo & { maximizada: boolean; cheia: boolean } {
  const principal = telas[0] ?? { x: 0, y: 0, ...PADRAO };
  if (salvo) {
    // A faixa de cima da janela (onde se arrasta) tem de cair num monitor que ainda existe.
    const topo = { x: salvo.x, y: salvo.y, width: salvo.width, height: 40 };
    const tela = telas.find(t => sobreposicao(topo, t) >= Math.min(VISIVEL, salvo.width) * 20);
    if (tela) {
      const width = Math.max(MINIMO.width, Math.min(salvo.width, tela.width));
      const height = Math.max(MINIMO.height, Math.min(salvo.height, tela.height));
      return { x: salvo.x, y: salvo.y, width, height, maximizada: salvo.maximizada, cheia: salvo.cheia };
    }
  }
  // Primeira vez (ou o monitor sumiu): 90% da tela principal, até o tamanho padrão, centrada.
  const width = Math.min(PADRAO.width, Math.round(principal.width * 0.9));
  const height = Math.min(PADRAO.height, Math.round(principal.height * 0.9));
  return {
    x: principal.x + Math.round((principal.width - width) / 2), y: principal.y + Math.round((principal.height - height) / 2),
    width, height, maximizada: false, cheia: false
  };
}

export async function lerLugar(arquivo: string): Promise<LugarSalvo | null> {
  try { return Salvo.parse(JSON.parse(await readFile(arquivo, 'utf8'))); } catch { return null; }
}

// Síncrono: roda no fechar da janela, logo antes de o app sair.
export function gravarLugar(arquivo: string, l: LugarSalvo): void {
  try { writeFileSync(arquivo, JSON.stringify(l), 'utf8'); } catch { /* sem lugar salvo, a próxima abre no padrão */ }
}
