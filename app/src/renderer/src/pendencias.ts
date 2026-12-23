// As frases da tela Pendências: quando vence, há quanto tempo espera, quem registrou. Puras: o dia de hoje vem de quem chama (o do principal).
import type { Base } from '@contrato/base';
import type { Pendencia } from '@contrato/pendencias';
import { f, plural, tt } from '@/i18n';

const DIA_MS = 86_400_000;
const emDias = (iso: string): number => Date.parse(iso + 'T00:00:00Z') / DIA_MS;
// Quantos dias de `de` até `ate` (negativo quando `ate` é antes).
export const diasEntre = (de: string, ate: string): number => Math.round(emDias(ate) - emDias(de));
const diaDaSemana = (iso: string): number => new Date(emDias(iso) * DIA_MS).getUTCDay();
const ddmm = (iso: string): string => f(tt().dominio.quando.dataCurta, { d: iso.slice(8, 10), m: iso.slice(5, 7) });

export const chaveDe = (p: Pendencia): string => p.projeto + ':' + p.id;

// Há quanto tempo foi registrada: "hoje", "ontem", "há 5 dias", "há 2 semanas", "há 5 meses".
export function idade(data: string, hoje: string): string {
  const t = tt().telas.pend, d = diasEntre(data, hoje);
  if (d <= 0) return t.hoje;
  if (d === 1) return t.ontem;
  if (d < 14) return f(t.dias, { n: d });
  if (d < 60) return f(t.semanas, { n: Math.floor(d / 7) });
  if (d < 365) return f(t.meses, { n: Math.floor(d / 30) });
  return plural(Math.floor(d / 365), t.anos);
}

// O prazo na coluna da lista: "há 5 dias" (atrasada), "hoje", "amanhã", "seg, 14".
export function quandoPrazo(prazo: string, hoje: string): string {
  const t = tt().telas.pend, d = diasEntre(hoje, prazo);
  if (d < 0) return d === -1 ? t.ontem : f(t.dias, { n: -d });
  if (d === 0) return t.hoje;
  if (d === 1) return t.amanha;
  return f(t.prazoDia, { dia: t.semana.split(' ')[diaDaSemana(prazo)] ?? '', n: Number(prazo.slice(8, 10)) });
}

// O prazo no painel, por extenso: "Atrasada há 5 dias · 05/12", "Amanhã · sexta-feira, 11/12", "Terça-feira, 15/12 · em 5 dias".
export function prazoExtenso(prazo: string, hoje: string): string {
  const t = tt().telas.pend, d = diasEntre(hoje, prazo), data = ddmm(prazo), dia = t.semanaLonga.split(' ')[diaDaSemana(prazo)] ?? '';
  if (d < 0) return d === -1 ? f(t.atrasadaOntem, { data }) : f(t.atrasadaDias, { n: -d, data });
  if (d === 0) return f(t.prazoHoje, { data });
  if (d === 1) return f(t.prazoAmanha, { dia, data });
  return f(t.prazoDepois, { dia: dia.charAt(0).toUpperCase() + dia.slice(1), data, n: d });
}

// "Júlia Souza" vira "Júlia"; "Prof. Ana Lima" vira "Ana".
export const primeiroNome = (titulo: string): string =>
  titulo.replace(/\([^)]*\)/g, '').trim().split(/\s+/).find(p => !/^(prof\.?|dr\.?|dra\.?|eng\.?)$/i.test(p)) ?? titulo;

// A coluna da direita de cada linha: o prazo (esta semana), de quem se espera e há quanto tempo (aguardando) ou só há quanto tempo (sem prazo).
export function quandoLinha(p: Pendencia, hoje: string): string {
  if (p.grupo === 'semana') return p.prazo ? quandoPrazo(p.prazo, hoje) : tt().telas.pend.estaSemanaMin;
  if (p.grupo === 'aguardando' && p.com[0]) return primeiroNome(p.com[0].titulo) + (p.com.length > 1 ? ' +' + (p.com.length - 1) : '') + ' · ' + idade(p.data, hoje);
  return idade(p.data, hoje);
}

// Quem usa o Bedrock: o nome do perfil e o dono da base (o papel pessoal "Dono ...") com os apelidos.
export const meusNomes = (b: Base, perfil: string): string[] =>
  [perfil.trim().split(/\s+/)[0] ?? '', ...Object.values(b.entidades).filter(x => x.tipo === 'pessoa' && /^dono\b/i.test(x.papeis?.pessoal ?? '')).flatMap(x => [primeiroNome(x.titulo), ...(x.apelidos ?? [])])];

// Quem registrou, como a pessoa lê: "você" quando é um dos nomes de quem usa o Bedrock (o nome do perfil, o do dono e os apelidos dele), "o agente" quando foi ele.
// "Mari (agente)" é palavra da Mari que o agente anotou (mcp/dono.mjs): vale o nome dela.
export function quemRegistrou(quemDisse: string, meusNomes: string[]): string {
  const q = quemDisse.trim().replace(/ \(agente\)$/, ''), sem = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
  if (sem(q) === 'dono' || meusNomes.some(n => n && sem(n) === sem(q))) return tt().telas.pend.voce;
  return sem(q) === 'agente' ? tt().telas.pend.oAgente : q;
}

// O que o painel mostra abaixo do título: o resto do texto quando o título é só a primeira frase, o texto inteiro quando o título foi cortado.
export function restoDoTexto(texto: string, titulo: string): string {
  const t = texto.replace(/\s+/g, ' ').trim();
  if (t === titulo) return '';
  if (titulo.endsWith('...')) return t;
  const i = t.indexOf(titulo);
  return i >= 0 ? t.slice(i + titulo.length).replace(/^[\s,;:.]+/, '').trim() : t;
}
