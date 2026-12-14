// Criar na árvore: uma linha com o nome nasce no lugar, Tab troca o tipo, Enter cria e abre, Esc desiste.
// comecarCriacao serve a quem está fora da sidebar (a tela, a busca): abre o galho certo e a linha pega o foco.
import { abrir, lerEstado, mudar } from '@/loja';
import { chaveDeLugar, ehRaiz, planoCriar, prefixos, tiposEm, type TipoNovo } from './arvore';
import { abrirChaves, definirCriando, lerLado } from './estadoLado';

export type { TipoNovo } from './arvore';

// onde: id do lugar onde nasce, 'raiz:frentes', 'raiz:projetos' ou 'entrada'. titulo: já preenchido (vindo da busca).
export function comecarCriacao(tipo: TipoNovo, onde: string, titulo?: string): void {
  const b = lerEstado().base;
  if (!b) return;
  const chave = chaveDeLugar(b, onde), tipos = tiposEm(b, chave), primeiro = tipos[0];
  if (!primeiro) return;
  definirCriando({ chave, tipos, tipo: tipos.includes(tipo) ? tipo : primeiro, titulo: titulo ?? '' });
  if (!ehRaiz(chave)) abrirChaves(prefixos(chave));
}

export function cancelarCriacao(): void {
  if (lerLado().criando) definirCriando(null);
}

// Tab troca o tipo (Shift+Tab volta), o chip também.
export function trocarTipo(passo: 1 | -1 = 1): void {
  const c = lerLado().criando;
  if (!c) return;
  const n = c.tipos.length, k = c.tipos.indexOf(c.tipo);
  const tipo = c.tipos[(k + (passo === 1 ? 1 : n - 1)) % n];
  if (tipo) definirCriando({ ...c, tipo });
}

// Sem nome, desiste; com nome, cria no lugar, abre e mostra o aviso com Desfazer.
export async function criarAgora(nome: string): Promise<void> {
  const c = lerLado().criando, b = lerEstado().base;
  if (!c || !b) return;
  const limpo = nome.trim();
  if (!limpo) return cancelarCriacao();
  const plano = planoCriar(b, c.chave, c.tipo, limpo);
  definirCriando(null);
  if (!plano) return;
  if (await mudar(plano.mudanca, { titulo: plano.titulo, ...(plano.detalhe ? { detalhe: plano.detalhe } : {}) })) abrir(plano.id, plano.caminho);
}
