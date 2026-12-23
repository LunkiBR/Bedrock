// As fitas do miolo do anel: uma por par de frentes que se citam, com a largura no número de ligações (diagrama de cordas).
// Sozinho, cada fio passaria pelo centro e centenas deles viram uma mancha; a fita diz quem se liga a quem, e quanto, sem somar luz.
// Só contas: a cena (oraculo-cena.ts) desenha.
import type { Lig } from './oraculo-modelo';

// a e b são as frentes; a0..a1 e b0..b1 são os trechos do arco de cada uma, em fração (0 a 1), para acompanhar a frente que abre.
export interface Fita { a: number; b: number; peso: number; a0: number; a1: number; b0: number; b1: number }

const CHEIO = 0.86, POR_LIGACAO = 0.05, FINA = 0.012; // quanto do arco as fitas ocupam; largura máxima por ligação e mínima, em radianos

export function fitasDe(lig: Pick<Lig, 'a' | 'b' | 'trac' | 'cruza'>[], fDe: ArrayLike<number>, ext: ArrayLike<number>): Fita[] {
  const NF = ext.length, peso = new Map<string, number>(), total = Array.from({ length: NF }, () => 0);
  for (const l of lig) {
    if (!l.cruza || l.trac) continue;
    const a = Math.min(fDe[l.a]!, fDe[l.b]!), b = Math.max(fDe[l.a]!, fDe[l.b]!), k = a + ' ' + b;
    peso.set(k, (peso.get(k) ?? 0) + 1); total[a]!++; total[b]!++;
  }
  const soma = total.reduce((x, y) => x + y, 0);
  if (!soma) return [];
  let arco = 0; for (let f = 0; f < NF; f++) if (total[f]) arco += ext[f]!;
  const unidade = Math.min(POR_LIGACAO, CHEIO * arco / soma);
  const trecho = new Map<string, [number, number]>();
  for (let f = 0; f < NF; f++) {
    // De quem vem logo antes no anel até quem vem logo depois: assim as fitas de uma frente não se cruzam entre si.
    const pares = Array.from({ length: NF - 1 }, (_, d) => (f - 1 - d + NF) % NF)
      .map(g => ({ g, w: peso.get(Math.min(f, g) + ' ' + Math.max(f, g)) ?? 0 })).filter(p => p.w > 0);
    const larg = pares.map(p => Math.max(FINA, p.w * unidade)), junto = larg.reduce((x, y) => x + y, 0);
    const k = Math.min(1, CHEIO * ext[f]! / junto) / ext[f]!;
    let s = 0.5 - junto * k / 2;
    pares.forEach((p, j) => { const e = s + larg[j]! * k; trecho.set(f + ' ' + p.g, [s, e]); s = e; });
  }
  return [...peso].map(([k, w]) => {
    const [a, b] = k.split(' ').map(Number) as [number, number], [a0, a1] = trecho.get(a + ' ' + b)!, [b0, b1] = trecho.get(b + ' ' + a)!;
    return { a, b, peso: w, a0, a1, b0, b1 };
  }).sort((x, y) => y.peso - x.peso); // as largas por baixo, as finas por cima
}
