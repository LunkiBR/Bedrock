// O que a fonte tem e o estado gerado não tem: datas, horários, condições e pendências que ficaram fora das afirmações.
// Determinístico e sem IA. A pessoa escolhe o que entra pelo deck de revisão do MCP (origemTipo "migracao_lacuna").
import { hash, secoes, semAcento, type Bloco } from './obsidian';

export type TipoLacuna = 'data' | 'condicao' | 'pendencia';
export interface Lacuna {
  id: string; projeto: string; tipo: TipoLacuna; texto: string; sinais: string[];
  caminho: string; secao: string;
}
export interface Claim { texto: string; data?: string | undefined }
export interface FonteLacuna { caminho: string; md: string }

const MAX_POR_PROJETO = 60;
const MAX_POR_ARQUIVO = 12;
const COBERTURA = 0.6;
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const PARADAS = new Set(['para', 'como', 'esta', 'este', 'essa', 'esse', 'isso', 'mais', 'pelo', 'pela', 'entre', 'sobre', 'quando', 'depois', 'antes', 'ainda', 'muito', 'toda', 'todo', 'caso', 'desde', 'uma', 'umas', 'dos', 'das', 'nao', 'foi', 'ser', 'tem', 'sao']);

const p2 = (n: string | number): string => String(n).padStart(2, '0');
const ddmm = (d: string | number, m: string | number): string | null => (Number(m) >= 1 && Number(m) <= 12 && Number(d) >= 1 && Number(d) <= 31 ? `${p2(d)}/${p2(m)}` : null);

// Datas como dd/mm e horários como hh:mm, na mesma forma de qualquer jeito de escrever: "14/01", "2026-01-14", "14 de janeiro",
// "09h40", "9:40" e "às 9h". "2h de espera" é duração, não horário: hora sozinha só vale depois de "às"/"das".
export function tempoDe(texto: string): string[] {
  const t = semAcento(texto), saida = new Set<string>();
  const poe = (v: string | null): void => { if (v) saida.add(v); };
  for (const m of t.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) poe(ddmm(m[3] ?? '', m[2] ?? ''));
  for (const m of t.matchAll(/(?<![\d/-])(\d{1,2})\/(\d{1,2})(?:\/\d{2,4})?(?![\d/])/g)) poe(ddmm(m[1] ?? '', m[2] ?? ''));
  for (const m of t.matchAll(/\b(\d{1,2}) de (jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*\b/g)) poe(ddmm(m[1] ?? '', MESES.indexOf(m[2] ?? '') + 1));
  for (const m of t.matchAll(/\b([01]?\d|2[0-3])(?:h([0-5]\d)|:([0-5]\d))\b/g)) poe(`${p2(m[1] ?? 0)}:${m[2] ?? m[3]}`);
  for (const m of t.matchAll(/\b(?:as|das|ate as|aos?) ([01]?\d|2[0-3])h(?![0-5\d])/g)) poe(`${p2(m[1] ?? 0)}:00`);
  return [...saida];
}

const CONDICAO = /(?:^|[.;:,(!?]\s*|\b(?:e|mas|porem)\s+)(?:se|caso)\s+\p{L}|\b(?:desde que|contanto que|a menos que|somente se|so se|apenas se|salvo se|ate que)\b|\bate (?:o dia|dia|a data|o fim|o final|\d)/u;
const PENDENCIA = /\b(?:falta|faltam|faltando|aguardando|aguarda|aguardam|pendente|pendentes|pendencia|pendencias|a confirmar|por confirmar|a definir|a decidir|depende de|dependem de|esperando|sem resposta|ainda nao|bloquead[oa]s?|precisa (?:de |confirmar|decidir))\b/;

const palavras = (t: string): Set<string> => new Set((semAcento(t).match(/[a-z]{4,}/g) ?? []).filter(w => !PARADAS.has(w)));
const cobertura = (b: Set<string>, c: Set<string>): number => (b.size ? [...b].filter(w => c.has(w)).length / b.size : 0);
const limpar = (t: string): string => t.replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1').replace(/\*\*|__|`/g, '').replace(/\s+/g, ' ').trim();
const FRASE = /(?<=[.!?]\**)\s+(?=[A-ZÀ-Ý"“`(*])/u;

function textoDoBloco(b: Bloco): string | null {
  if (!b.cru) return b.texto;
  const t = b.texto.trim();
  if (t.startsWith('>')) return t.replace(/^>+\s*/, '');
  if (!t.startsWith('|') || /^\|?[\s|:-]+\|?$/.test(t)) return null;
  return t.replace(/^\||\|$/g, '').split('|').map(c => c.trim()).filter(Boolean).join(' | ');
}

// Candidatos de um projeto: cada frase das fontes com data, horário, condição ou pendência que as afirmações do estado
// (e o resumo) não trazem. Data e horário contam por valor (a frase "Chegada em Amsterdã" já no estado não cobre "14/01 às 09h40");
// condição e pendência contam por assunto (a frase já representada no estado não volta).
export function extrairLacunas(projeto: string, fontes: FonteLacuna[], estado: { claims: Claim[]; resumo: string }): { lacunas: Lacuna[]; cortado: boolean } {
  const claims = [...estado.claims, ...(estado.resumo ? [{ texto: estado.resumo }] : [])].map(c => ({ w: palavras(c.texto), tempo: new Set(tempoDe(c.texto)), data: c.data }));
  const nosTextos = new Set(claims.flatMap(c => [...c.tempo]));
  const vistos = new Set<string>(), saida: Lacuna[] = [];
  let truncou = false;
  for (const f of fontes) {
    let doArquivo = 0;
    for (const sec of secoes(f.md.replace(/^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, ''))) {
      for (const b of sec.blocos) {
        const bruto = textoDoBloco(b);
        if (!bruto || bruto.length < 12) continue;
        // Item longo vira as frases que têm sinal; item curto fica inteiro, com o rótulo.
        const frases = limpar(bruto).split(FRASE);
        for (const frase of frases.length > 1 ? frases : [limpar(bruto)]) {
          const n = semAcento(frase);
          if (frase.length < 12 || vistos.has(n)) continue;
          const tempo = tempoDe(frase);
          const pendente = (b.marca === ' ' && frases.length < 2) || PENDENCIA.test(n);
          const condicao = CONDICAO.test(n);
          if (!tempo.length && !condicao && !pendente) continue;
          const w = palavras(frase);
          const parecidas = claims.filter(c => cobertura(w, c.w) >= COBERTURA);
          const cobertos = new Set([...nosTextos, ...parecidas.map(c => c.data ? ddmm(c.data.slice(8, 10), c.data.slice(5, 7)) : null).filter((x): x is string => !!x)]);
          if (tempo.length ? tempo.every(t => cobertos.has(t)) : parecidas.length) continue;
          vistos.add(n);
          if (doArquivo >= MAX_POR_ARQUIVO || saida.length >= MAX_POR_PROJETO) { truncou = true; continue; }
          doArquivo++;
          const texto = frase.length > 400 ? frase.slice(0, 397).trimEnd() + '...' : frase;
          const tipo: TipoLacuna = tempo.length ? 'data' : condicao ? 'condicao' : 'pendencia';
          saida.push({
            id: 'lac/' + hash(projeto + '\n' + f.caminho + '\n' + n),
            projeto, tipo, texto, caminho: f.caminho, secao: sec.titulo,
            sinais: tempo.length ? tempo : [(CONDICAO.exec(n)?.[0] ?? PENDENCIA.exec(n)?.[0] ?? 'a fazer').replace(/^[.;:,(!?\s]+/, '').trim()]
          });
        }
      }
    }
  }
  return { lacunas: saida, cortado: truncou };
}
