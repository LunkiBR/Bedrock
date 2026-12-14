// Os textos que o principal mostra à pessoa (avisos, caixas de diálogo, mensagens de erro). O português é a fonte; o inglês tem o mesmo formato.
// O idioma vem dos ajustes (idioma: sistema | pt | en): o index.ts chama configurarIdioma com um leitor. Sem leitor (nos testes), vale o português.
import { resolverIdioma, localeDe, type EscolhaIdioma, type Idioma } from '@contrato/idioma';
import { en } from './en';
import { pt } from './pt';

export type TextosMain = typeof pt;
const DICIONARIOS: Record<Idioma, TextosMain> = { pt, en };

let leitor: () => Idioma = () => 'pt';
// `escolha` devolve o que está nos ajustes; `lingua` é a do sistema (app.getLocale()).
export const configurarIdioma = (escolha: () => EscolhaIdioma, lingua: () => string): void => { leitor = () => resolverIdioma(escolha(), lingua()); };

// O dicionário de agora: chame a cada uso, não guarde (a pessoa pode trocar o idioma com o app aberto).
export const tm = (): TextosMain => DICIONARIOS[leitor()];
export const localeMain = (): 'pt-BR' | 'en-US' => localeDe(leitor());

// Troca {nome} pelo valor: f('Faltam {n} dias', { n: 3 }).
export const f = (texto: string, vars: Record<string, string | number> = {}): string => texto.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
export const plural = (n: number, par: { um: string; outros: string }, vars: Record<string, string | number> = {}): string => f(n === 1 ? par.um : par.outros, { n, ...vars });

// Uma mensagem de validação do contrato (escrita em português, a fonte) no idioma de agora; o que não está no dicionário segue como veio.
export const validacaoTraduzida = (msg: string): string => {
  const chave = (Object.keys(pt.validacao) as (keyof typeof pt.validacao)[]).find(k => pt.validacao[k] === msg);
  return chave ? tm().validacao[chave] : msg;
};
