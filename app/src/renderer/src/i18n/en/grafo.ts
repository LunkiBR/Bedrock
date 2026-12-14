// Textos de grafo em inglês: o mesmo formato do português (../pt/grafo.ts).
import type { grafo as ptTextos } from '../pt/grafo';

export const grafo: typeof ptTextos = {
  vazio: 'No fronts yet. Create a front and its projects appear here, linked together.',
  titulo: 'How your context connects',
  projetosSoltos: 'Projects',
  projetos: { um: '{n} project', outros: '{n} projects' },
  notas: { um: '{n} note', outros: '{n} notes' },
  links: { um: '{n} link', outros: '{n} links' },
  mencoes: { um: '{n} mention', outros: '{n} mentions' },
  e: ' and ',
  deTotal: '{n} of {total}',
  nenhumProjeto: 'no projects',
  statusTecnica: 'appears in {projetos}. Click the filter again, or press Esc, to clear.',
  statusFrente: ': {projetos} and {notas}. Click a project to open it; Esc goes back to all fronts.',
  statusPadrao: 'Each column is a front, with its projects. Hover to see what each one connects to; click a front or a project to open it.',
  filtrarTecnica: 'Filter by technique',
  arvore: 'Your fronts and the projects in each',
  voce: 'You',
  fechar: 'Close {nome}',
  abrir: 'Open {nome}',
  semProjetos: 'No projects in this front yet.',
  semLigacao: 'No links to another project yet.',
  liga: '{de} links to {para}',
  ligaMais: '{de} links to {para}, plus {mais}',
  cita: '{de} mentions {para} without a link',
  citaMais: '{de} mentions {para} without a link, plus {mais}'
};
