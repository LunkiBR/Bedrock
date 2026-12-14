// O idioma da interface: o que a pessoa escolheu (ou "sistema") e o que de fato vale. Compartilhado pelo principal e pela interface.
export type Idioma = 'pt' | 'en';
export type EscolhaIdioma = 'sistema' | Idioma;

// "sistema" é português se a língua do sistema começa por pt (pt-BR, pt-PT), senão inglês.
export function resolverIdioma(escolha: EscolhaIdioma, lingua: string | undefined): Idioma {
  if (escolha !== 'sistema') return escolha;
  return (lingua ?? '').toLowerCase().startsWith('pt') ? 'pt' : 'en';
}

// A região usada para datas, números e ordenação.
export const localeDe = (i: Idioma): 'pt-BR' | 'en-US' => (i === 'pt' ? 'pt-BR' : 'en-US');
