// Textos de dominio (português, a fonte). O inglês, em ../en/dominio.ts, tem o mesmo formato.
export const dominio = {
  // O estado de uma afirmação, como aparece na pessoa que lê (a chave é o valor interno).
  estado: { firme: 'seguro', incerto: 'incerto', conflito: 'contestado', entregue: 'entregue' },
  // O nome da raiz dos projetos, quando ela aparece como um dos lugares de uma entidade.
  projetos: 'Projetos',
  // O nome da Entrada (a entidade fixa da caixa de entrada).
  entrada: 'Entrada',
  entradaFrase: 'O que chegou sem lugar. O agente propõe onde cada coisa mora, e você confirma.',
  // "há 20 min", "ontem", "30/11", "set.": quando algo mudou.
  quando: {
    agora: 'agora', min: 'há {n} min', h: 'há {n} h', ontem: 'ontem', dias: 'há {n} dias', semana: 'há 1 semana',
    dataCurta: '{d}/{m}',
    // Os doze meses, separados por espaço.
    meses: 'jan. fev. mar. abr. mai. jun. jul. ago. set. out. nov. dez.'
  },
  // O rótulo de cada tipo de mudança (decisão, fato, pendência...).
  mud: { decisao: 'Decisão: ', substituida: 'Substituiu: ', fato: 'Fato: ', em_aberto: 'Pendência: ' }
};
