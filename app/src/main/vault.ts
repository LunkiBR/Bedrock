// Importar um vault do Obsidian para a base do app, pelo mesmo plano da migração (src/migracao), e exportar as notas e as pastas de volta.
// O índice, as afirmações e o histórico ficam no Bedrock: a exportação leva só o que é do usuário.
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { HUE, type Base, type Cor, type Entidade } from '@contrato/base';
import { planejar } from '../migracao/migrar';
import { gravarAtomico } from './armazem';
import { comSufixo } from './pasta';

const CORES = Object.keys(HUE) as Cor[];

// A primeira frase de verdade da nota (sem frontmatter, títulos nem listas vazias), para a prévia.
export function fraseDe(md: string): string | undefined {
  const corpo = md.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '');
  for (const linha of corpo.split('\n')) {
    const l = linha.replace(/^\s*(?:[-*+]|\d+\.)\s+(?:\[[ x]\]\s+)?/, '').replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_m, a: string, b?: string) => b ?? a).replace(/[*_`]/g, '').trim();
    if (l && !linha.trimStart().startsWith('#') && !/^[-=]{3,}$/.test(l)) return l.length > 200 ? l.slice(0, 197) + '...' : l;
  }
  return undefined;
}

export interface Importado { base: Base; notas: number; pastas: number; ignorados: number }

const titulo = (t: string): string => (t.length > 200 ? t.slice(0, 197) + '...' : t) || 'sem nome';

// Os ids vêm do plano e são estáveis: importar de novo atualiza as mesmas entidades em vez de duplicar.
export async function importarVault(raiz: string, atual: Base): Promise<Importado> {
  const plano = await planejar(raiz);
  const agora = new Date().toISOString();
  const entidades: Record<string, Entidade> = { ...atual.entidades };
  const raizProjetos = new Set(plano.raizProjetos);
  // shortcut: a base ainda não guarda estado nem linha do tempo; até o armazém em pastas, os originais convertidos (ESTADO-ATUAL, capturas, INDEX) entram como notas.
  const convertidasPor = new Map<string, string[]>();
  for (const c of plano.convertidas) if (c.convertida !== 'registro') convertidasPor.set(c.pai, [...(convertidasPor.get(c.pai) ?? []), c.id]);
  plano.pastas.forEach((p, i) => {
    const antes = entidades[p.id];
    entidades[p.id] = {
      ...antes, id: p.id, tipo: p.tipo, titulo: titulo(p.titulo), cor: antes?.cor ?? (CORES[i % CORES.length] as Cor),
      filhos: [...new Set([...(convertidasPor.get(p.id) ?? []), ...p.filhos, ...(antes?.filhos ?? [])])], itens: antes?.itens ?? [],
      criadaEm: antes?.criadaEm ?? agora, mudouEm: agora,
      ...(raizProjetos.has(p.id) ? { casa: 'projetos', atividade: antes?.atividade ?? 'semana' } : {}),
      ...(p.escopo ? { frase: p.escopo.slice(0, 400) } : {}),
      ...(p.repo ? { repo: p.repo.slice(0, 200) } : {})
    };
  });
  for (const n of [...plano.notas, ...plano.convertidas.filter(c => c.convertida !== 'registro')]) {
    const frase = fraseDe(n.conteudo);
    entidades[n.id] = {
      ...entidades[n.id], id: n.id, tipo: 'nota', titulo: titulo(n.titulo), arquivo: n.caminho.split('/').at(-1)?.slice(0, 200) ?? n.titulo,
      conteudo: n.conteudo, filhos: entidades[n.id]?.filhos ?? [], itens: entidades[n.id]?.itens ?? [],
      criadaEm: n.criada.toISOString(), mudouEm: n.mudou.toISOString(), ...(frase ? { frase } : {})
    };
  }
  const entrada = entidades.entrada;
  const soltas = [...plano.entrada, ...(convertidasPor.get('entrada') ?? [])];
  if (entrada) entidades.entrada = { ...entrada, filhos: [...new Set([...entrada.filhos, ...soltas])], mudouEm: agora };
  return {
    base: {
      ...atual, entidades,
      raizFrentes: [...new Set([...atual.raizFrentes, ...plano.raizFrentes])],
      raizProjetos: [...new Set([...atual.raizProjetos, ...plano.raizProjetos])]
    },
    notas: plano.relatorio.notas, pastas: plano.relatorio.pastas, ignorados: plano.relatorio.fora.length
  };
}

const nomeSeguro = (t: string): string => t.replace(/[<>:"/\\|?*]/g, '-').replace(/[. ]+$/, '').trim().slice(0, 120) || 'sem-nome';

// Escreve as notas e as pastas. Atalhos não viram cópia: cada entidade é escrita só na casa dela.
export async function exportar(b: Base, destino: string): Promise<{ pasta: string; notas: number }> {
  // Reexportar no mesmo dia não pode sobrescrever o que a pessoa editou na pasta anterior: a nova ganha um número.
  const nomePasta = 'bedrock-exportacao-' + new Date().toISOString().slice(0, 10);
  let raiz = join(destino, nomePasta);
  for (let n = 2; existsSync(raiz); n++) raiz = join(destino, comSufixo(nomePasta, n, false));
  let notas = 0;
  const feitos = new Set<string>();
  const usados = new Set<string>();
  async function escrever(id: string, dir: string, pai: string | null): Promise<void> {
    const e = b.entidades[id];
    if (!e || feitos.has(id)) return;
    if (pai && e.casa && e.casa !== pai && e.casa !== 'projetos') return;
    feitos.add(id);
    if (e.tipo === 'nota' || e.tipo === 'pessoa') {
      // Dois com o mesmo nome na mesma pasta (ou só na caixa) ganham um número, em vez de um apagar o outro.
      const nome = nomeSeguro(e.arquivo?.replace(/\.md$/i, '') ?? e.titulo);
      let alvo = join(dir, nome + '.md');
      for (let n = 2; usados.has(alvo.toLowerCase()); n++) alvo = join(dir, comSufixo(nome, n, true));
      usados.add(alvo.toLowerCase());
      await gravarAtomico(alvo, e.conteudo ?? '# ' + e.titulo + '\n');
      notas++;
    }
    const sub = e.tipo === 'nota' ? dir : join(dir, nomeSeguro(e.titulo));
    for (const f of e.filhos) await escrever(f, sub, id);
  }
  for (const id of b.raizFrentes) await escrever(id, raiz, null);
  for (const id of b.raizProjetos) await escrever(id, join(raiz, 'Projetos'), null);
  await escrever('entrada', raiz, null);
  await mkdir(raiz, { recursive: true });
  return { pasta: raiz, notas };
}
