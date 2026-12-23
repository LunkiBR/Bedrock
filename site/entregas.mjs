// O que os agentes entregaram, como chegou: um arquivo por entrega, dentro da base, gravado antes de qualquer IA.
// O texto nunca muda; o resto conta o que foi feito com ele. Fica fora da busca: é material bruto, que pode trazer ordens de quem escreveu.
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { escreverAtomico } from '../mcp/escrita-atomica.mjs';

export function abrirEntregas(dir) {
  mkdirSync(dir, { recursive: true });
  const arquivo = n => `${String(n).padStart(6, '0')}.json`;
  // shortcut: todas na memória; acima de alguns milhares, guardar só o resumo.
  const todas = new Map(readdirSync(dir).filter(f => /^\d{6}\.json$/.test(f)).sort().map(f => { const e = JSON.parse(readFileSync(join(dir, f), 'utf8')); return [e.n, e]; }));
  const salvar = e => { escreverAtomico(join(dir, arquivo(e.n)), JSON.stringify(e, null, 1)); todas.set(e.n, e); return e; };
  return {
    arquivo,
    lista: () => [...todas.values()],
    ver: n => todas.get(n) ?? null,
    guardar: v => salvar({ n: Math.max(0, ...todas.keys()) + 1, quando: new Date().toISOString(), situacao: 'fila', tratados: [], ignorados: [], perguntas: [], sobrou: [], rodadas: [], ...v }).n,
    mudar: (n, v) => salvar({ ...todas.get(n), ...v }),
  };
}
