// Textos de dominio em inglês: o mesmo formato do português (../pt/dominio.ts).
import type { dominio as ptTextos } from '../pt/dominio';

export const dominio: typeof ptTextos = {
  estado: { firme: 'Confirmed', incerto: 'Uncertain', conflito: 'Disputed', entregue: 'Delivered' },
  projetos: 'Projects',
  entrada: 'Inbox',
  entradaFrase: 'What arrived with no place yet. The agent suggests where each thing lives, and you confirm.',
  quando: {
    agora: 'now', min: '{n} min ago', h: '{n} h ago', ontem: 'yesterday', dias: '{n} days ago', semana: '1 week ago',
    dataCurta: '{m}/{d}',
    meses: 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'
  },
  mud: { decisao: 'Decision: ', substituida: 'Replaced: ', fato: 'Fact: ', em_aberto: 'Open item: ' }
};
