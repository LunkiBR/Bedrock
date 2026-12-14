// As pendências da base inteira para a tela Pendências: os "em aberto" vigentes de cada .bedrock/estado/*.json, agrupados pela regra do MCP
// (mcp/pendencias.mjs, a mesma da ferramenta pendencias()): esta semana, aguardando alguém e sem prazo.
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { Base } from '@contrato/base';
import { EstadoProjeto } from '@contrato/estado';
import { GRUPOS_PENDENCIA, type ListaPendencias, type Pendencia } from '@contrato/pendencias';
import { tituloCurto } from '../estado/index';
import { ORDEM_GRUPO, classificarPendencia, idsDoDono, indicePessoas } from '../../../mcp/pendencias.mjs';

// O dia de hoje no relógio do computador (toISOString daria o dia em UTC, que à noite já é amanhã).
export const hojeLocal = (agora: Date = new Date()): string => new Date(agora.getTime() - agora.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);

// O título numa lista não leva o ponto final da frase (as reticências de um título cortado ficam).
const semPontoFinal = (t: string): string => (t.endsWith('.') && !t.endsWith('...') ? t.slice(0, -1) : t);

// `idDoCaminho` diz qual entidade mora num caminho da pasta, para a pendência abrir a nota de onde veio.
export async function pendenciasDaBase(interna: string, base: Base, idDoCaminho: (rel: string) => string | undefined, hoje: string = hojeLocal()): Promise<ListaPendencias> {
  const dir = join(interna, 'estado');
  const nomes = await readdir(dir, { recursive: true }).catch(() => [] as string[]);
  const estados = await Promise.all(nomes.filter(n => n.endsWith('.json')).sort().map(async n => {
    try { return EstadoProjeto.safeParse(JSON.parse(await readFile(join(dir, n), 'utf8'))).data; } catch { return undefined; }
  }));
  const todas = Object.values(base.entidades);
  const pessoas = indicePessoas(todas, idsDoDono(todas));
  const itens: Pendencia[] = [];
  for (const e of estados) {
    // Um estado cujo projeto saiu da base não tem onde abrir.
    if (!e || !base.entidades[e.projeto]) continue;
    for (const a of e.emAberto) {
      if (a.validaAte !== null) continue;
      const c = classificarPendencia(a.texto, { hoje, pessoas });
      const nota = a.fonte ? idDoCaminho(a.fonte.caminho) : undefined;
      itens.push({
        id: a.id, projeto: e.projeto, titulo: semPontoFinal(tituloCurto(a.texto)), texto: a.texto, data: a.data, quemDisse: a.quemDisse,
        estado: a.origem === 'inferido' && a.confianca !== 'alta' ? 'incerto' : 'firme',
        grupo: c.grupo, prazo: c.prazo, atrasada: c.atrasada,
        com: c.aguardando?.pessoas ?? [], espera: c.aguardando?.frase ?? false,
        ...(nota ? { nota } : {})
      });
    }
  }
  return { hoje, itens: GRUPOS_PENDENCIA.flatMap(g => itens.filter(i => i.grupo === g).sort(ORDEM_GRUPO[g])) };
}
