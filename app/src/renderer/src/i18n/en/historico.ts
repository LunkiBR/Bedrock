// Textos de historico em inglês: o mesmo formato do português (../pt/historico.ts).
import type { historico as ptTextos } from '../pt/historico';

export const historico: typeof ptTextos = {
  campos: {
    titulo: 'title', frase: 'summary line', conteudo: 'text', filhos: 'contents', itens: 'summary', icone: 'icon', cor: 'color',
    casa: 'location', chefe: 'reports to', repo: 'repository', hierarquia: 'hierarchy', conta: 'account', atividade: 'activity',
    arquivo: 'file', tipo: 'type'
  },
  titulo: 'History',
  passos: { um: '{n} step', outros: '{n} steps' },
  nada: 'nothing yet',
  menos: 'Show less',
  tudo: 'Show all',
  vazio: 'Whatever changes here, by you or by the agent, is recorded in this list.'
};
