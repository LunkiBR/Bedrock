// Textos de busca em inglês: o mesmo formato do português (../pt/busca.ts).
import type { busca as ptTextos } from '../pt/busca';

export const busca: typeof ptTextos = {
  buscar: 'Search',
  placeholder: 'Search notes, decisions, people, fronts, projects and sources',
  grupo: {
    decisoes: 'Decisions and open items', notas: 'Inside notes', fontes: 'In source text',
    recentes: 'Recently opened', frentesProjetos: 'Fronts and projects',
    frente: 'Fronts', projeto: 'Projects', nota: 'Notes', pessoa: 'People'
  },
  filtrarAria: 'Filter the search',
  filtro: { tudo: 'All', decisoes: 'Decisions and open items', notas: 'Notes' },
  soEm: 'Only what is in {nome}',
  em: 'In {nome}',
  semana: 'Changed this week',
  resultados: 'Results',
  selo: { decisao: 'current', em_aberto: 'open', fato: 'fact' },
  substituida: 'replaced',
  trocadaPor: ' · replaced by “{por}”',
  tambemChamado: 'Also called',
  nadaCom: 'Nothing for “{q}”',
  nessesFiltros: ' in these filters',
  tirarFiltros: 'Clear the filters to search everything, or create the note now.',
  semResultado: 'No title, alias, decision, note text or source text has these words. Check the spelling, or create the note now.',
  buscarTudo: 'Search everything',
  criarNota: 'Create the note “{q}” in Inbox',
  pe: { escolhe: 'select', abre: 'open', filtros: 'filters', fecha: 'close' }
};
