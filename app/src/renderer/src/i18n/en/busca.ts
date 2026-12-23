// Textos de busca em inglês: o mesmo formato do português (../pt/busca.ts).
import type { busca as ptTextos } from '../pt/busca';

export const busca: typeof ptTextos = {
  buscar: 'Search',
  placeholder: 'Search, go or create',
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
  // Os comandos do Ctrl K: o título e outras palavras que levam a ele.
  grupoComandos: 'Commands',
  comandos: {
    nota: { titulo: 'New note', outras: 'create write' },
    projeto: { titulo: 'New project', outras: 'create' },
    frente: { titulo: 'New front', outras: 'create area' },
    inicio: { titulo: 'Go to Home', outras: 'open start' },
    pendencias: { titulo: 'Go to Open items', outras: 'tasks due week pending' },
    grafo: { titulo: 'Go to Graph', outras: 'open connections map oracle' },
    chegou: { titulo: 'Go to What arrived', outras: 'open cloud agents conflicts saved' },
    nuvem: { titulo: 'Open the cloud settings', outras: 'sync phone server access key connect' },
    entrada: { titulo: 'Go to Inbox', outras: 'open' },
    claro: { titulo: 'Use the light theme', outras: 'switch change appearance white' },
    escuro: { titulo: 'Use the dark theme', outras: 'switch change appearance black' },
    desfazer: { titulo: 'Undo the last change', outras: 'revert back' },
    lateral: { titulo: 'Show or hide the sidebar', outras: 'collapse open' },
    ajustes: { titulo: 'Open Settings', outras: 'preferences account' },
    atalhos: { titulo: 'See keyboard shortcuts', outras: 'keys help' },
    feedback: { titulo: 'Send feedback', outras: 'problem idea help' }
  },
  pe: { escolhe: 'select', abre: 'open', filtros: 'filters', fecha: 'close' }
};
