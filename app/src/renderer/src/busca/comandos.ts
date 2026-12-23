// Os comandos da busca (Ctrl K): ir a uma tela, criar, trocar o tema, desfazer. A lista é montada na hora e a escolha por texto é pura.
import type { TipoNovo } from '@/shell/criar';
import { comecarCriacao } from '@/shell/criar';
import { dobrar } from './ranking';
import { tt } from '@/i18n';
import { abrir, abrirAjustes, abrirFeedback, alternarLado, desfazerUltima, irChegou, irGrafo, irInicio, irPendencias, lerEstado, salvarAjustes, temaEfetivo } from '@/loja';
import { AJUSTES, BANDEJA, CASA, DESFAZER, FEEDBACK, GRAFO, LUA, NUVEM, PAINEL, PENDENCIAS, SOL, SOMA, TECLADO } from '@/ui/icones-svg';

export interface Comando { id: string; titulo: string; outras: string; icone: string; teclas?: string; rodar: () => void }

export function comandos(): Comando[] {
  const t = tt().busca.comandos, e = lerEstado();
  const rasa = temaEfetivo(e.ajustes?.tema ?? 'sistema', e.claroNoSistema) === 'rasa';
  const criar = (tipo: TipoNovo, onde: string): Pick<Comando, 'icone' | 'rodar'> => ({ icone: SOMA, rodar: () => comecarCriacao(tipo, onde) });
  return [
    { id: 'nota', ...t.nota, teclas: 'Alt N', ...criar('nota', 'entrada') },
    { id: 'projeto', ...t.projeto, ...criar('projeto', 'raiz:projetos') },
    { id: 'frente', ...t.frente, ...criar('frente', 'raiz:frentes') },
    { id: 'inicio', ...t.inicio, icone: CASA, rodar: irInicio },
    { id: 'pendencias', ...t.pendencias, icone: PENDENCIAS, rodar: irPendencias },
    { id: 'grafo', ...t.grafo, icone: GRAFO, rodar: irGrafo },
    ...(e.nuvem?.ligada || e.nuvem?.conflitos ? [{ id: 'chegou', ...t.chegou, icone: NUVEM, rodar: irChegou }] : []),
    { id: 'entrada', ...t.entrada, icone: BANDEJA, rodar: () => abrir('entrada') },
    { id: 'tema', ...(rasa ? t.escuro : t.claro), icone: rasa ? LUA : SOL, rodar: () => void salvarAjustes({ tema: rasa ? 'abissal' : 'rasa' }) },
    { id: 'desfazer', ...t.desfazer, teclas: 'Ctrl Z', icone: DESFAZER, rodar: () => void desfazerUltima() },
    { id: 'lateral', ...t.lateral, teclas: 'Ctrl B', icone: PAINEL, rodar: alternarLado },
    { id: 'ajustes', ...t.ajustes, teclas: 'Ctrl ,', icone: AJUSTES, rodar: () => abrirAjustes() },
    { id: 'nuvem', ...t.nuvem, icone: NUVEM, rodar: () => abrirAjustes('nuvem') },
    { id: 'atalhos', ...t.atalhos, teclas: 'Ctrl /', icone: TECLADO, rodar: () => abrirAjustes('atalhos') },
    { id: 'feedback', ...t.feedback, icone: FEEDBACK, rodar: abrirFeedback }
  ];
}

// Cada palavra digitada precisa começar alguma palavra do comando (o título ou as outras formas de pedir). Sem texto, os primeiros.
export function comandosPara(q: string, todos: Comando[]): Comando[] {
  const ps = dobrar(q).split(/\s+/).filter(Boolean);
  if (!ps.length) return todos.slice(0, 6);
  const palavras = (s: string): string[] => dobrar(s).split(/[^\p{L}\p{N}]+/u);
  return todos.filter(c => { const alvo = [...palavras(c.titulo), ...palavras(c.outras)]; return ps.every(p => alvo.some(a => a.startsWith(p))); });
}
