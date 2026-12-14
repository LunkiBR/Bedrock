// Pendências da base inteira: a regra que agrupa os "em aberto" vigentes em esta semana, aguardando alguém e sem prazo.
// Pura e determinística (sem relógio nem disco): o motor passa a data de hoje e o índice de pessoas, e o teste passa os dois.
import { norm } from './stemmer-pt.mjs';

const DIA_MS = 86_400_000;
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const SEMANA = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
export const JANELA_DIAS = 7;

const emDias = iso => Date.parse(`${iso}T00:00:00Z`) / DIA_MS;
const deDias = n => new Date(n * DIA_MS).toISOString().slice(0, 10);

// Só vale data que existe no calendário (31/02 não vira 03/03).
function dataReal(a, m, d) {
  const iso = `${String(a).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return m >= 1 && m <= 12 && d >= 1 && d <= 31 && deDias(emDias(iso)) === iso ? iso : '';
}

// Sem ano, vale o ano que deixa a data mais perto de hoje: "20/12" em 5 de janeiro é dezembro passado, em 10 de dezembro é daqui a dez dias.
function comAnoMaisPerto(m, d, hoje) {
  const ano = Number(hoje.slice(0, 4));
  return [ano - 1, ano, ano + 1]
    .map(a => dataReal(a, m, d))
    .filter(Boolean)
    .sort((x, y) => Math.abs(emDias(x) - emDias(hoje)) - Math.abs(emDias(y) - emDias(hoje)))[0] || '';
}

// Antes da data há uma palavra de prazo? Sem ela, uma data no passado é só o dia em que a coisa foi escrita ("pedidos (10/12) ainda não feitos").
const ANTES_DE_DATA_PASSADA = /\b(ate|prazo|venc\w*|entreg\w*|antes d[eo]|deadline|limite|no dia|para)\b[^.;()]{0,12}$/;

// Os prazos do texto: { iso, marcado }. `marcado` quando uma palavra de prazo vem antes.
export function prazosDoTexto(texto, hoje) {
  const t = norm(texto);
  const achados = [];
  const add = (pos, iso) => {
    if (iso) achados.push({ iso, marcado: ANTES_DE_DATA_PASSADA.test(t.slice(Math.max(0, pos - 30), pos)), pos });
  };
  for (const m of t.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) add(m.index, dataReal(+m[1], +m[2], +m[3]));
  for (const m of t.matchAll(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?(?![\d/])/g)) {
    const ano = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : 0;
    add(m.index, ano ? dataReal(ano, +m[2], +m[1]) : comAnoMaisPerto(+m[2], +m[1], hoje));
  }
  for (const m of t.matchAll(/\b(\d{1,2}) de (jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*(?: de (\d{4}))?/g)) {
    const mes = MESES.indexOf(m[2]) + 1;
    add(m.index, m[3] ? dataReal(+m[3], mes, +m[1]) : comAnoMaisPerto(mes, +m[1], hoje));
  }
  // "até sexta", "na sexta-feira": o próximo dia da semana a partir de hoje (hoje, se for ele).
  const dow = new Date(emDias(hoje) * DIA_MS).getUTCDay();
  for (const m of t.matchAll(/\b(ate|na|no|nesta|neste|esta|este|proxima|proximo|toda|todo)\s+(?:a\s+|o\s+)?(segunda|terca|quarta|quinta|sexta|sabado|domingo)(?:-feira)?\b/g)) {
    const alvo = SEMANA.indexOf(m[2]);
    achados.push({ iso: deDias(emDias(hoje) + ((alvo - dow + 7) % 7)), marcado: true, pos: m.index });
  }
  if (/\bamanha\b/.test(t)) achados.push({ iso: deDias(emDias(hoje) + 1), marcado: true, pos: 0 });
  if (/\b(ate|para|ainda) hoje\b/.test(t)) achados.push({ iso: hoje, marcado: true, pos: 0 });
  return achados;
}

// Um prazo conta quando é marcado, ou quando está no futuro (data solta no futuro é agenda; no passado é registro).
const contaComoPrazo = (p, hoje) => p.marcado || emDias(p.iso) > emDias(hoje);

// O dono da base (quem se descreve como "Dono ..." no papel pessoal): citá-lo na base dele não é esperar outra pessoa.
export const idsDoDono = entidades => entidades.filter(e => e.tipo === 'pessoa' && /^dono\b/i.test(e.papeis?.pessoal || '')).map(e => e.id);

// A ordem dentro de cada grupo: esta semana pelo prazo, aguardando por quem espera há mais tempo, sem prazo pelo mais novo.
export const ORDEM_GRUPO = {
  semana: (a, b) => a.prazo.localeCompare(b.prazo) || a.projeto.localeCompare(b.projeto),
  aguardando: (a, b) => a.data.localeCompare(b.data) || a.projeto.localeCompare(b.projeto),
  'sem-prazo': (a, b) => b.data.localeCompare(a.data) || a.projeto.localeCompare(b.projeto),
};

// Índice de pessoas: termo normalizado (nome, primeiro nome, apelido) -> pessoa. Termo de duas pessoas fica de fora: citar "Ana" não diz qual.
// `exceto`: ids de quem não conta como "outra pessoa" (o dono da base: citar "Mari" na base da Mari não é esperar alguém).
export function indicePessoas(entidades, exceto = []) {
  const porTermo = new Map();
  const add = (bruto, e, min) => {
    const k = norm(String(bruto || '').replace(/\([^)]*\)/g, '').trim());
    if (k.length < min) return;
    if (!porTermo.has(k)) porTermo.set(k, new Map());
    porTermo.get(k).set(e.id, { id: e.id, titulo: e.titulo });
  };
  for (const e of entidades) {
    if (e.tipo !== 'pessoa' || exceto.includes(e.id)) continue;
    add(e.titulo, e, 3);
    add(String(e.titulo || '').replace(/\([^)]*\)/g, '').trim().split(/\s+/).find(p => !/^(prof\.?|dr\.?|dra\.?|eng\.?)$/i.test(p)), e, 3);
    for (const ap of e.apelidos || []) add(ap, e, 2);
  }
  const indice = new Map();
  for (const [k, pessoas] of porTermo) if (pessoas.size === 1) indice.set(k, [...pessoas.values()][0]);
  return indice;
}

const ESPERA = /\b(aguard\w+|depende(?:ndo)? d[eo]s?|esperand[oa]|espera d[eo]|a espera d[eo]|no aguardo|retorno d[eo]|resposta d[eo])\b/;
const escapar = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// { grupo: 'semana'|'aguardando'|'sem-prazo', prazo, atrasada, aguardando: { pessoas, frase } }
// `grupo` é o mais urgente que vale para o texto; `aguardando` vem junto mesmo quando o prazo manda o item para "esta semana".
export function classificarPendencia(texto, { hoje, pessoas = new Map() }) {
  const prazos = prazosDoTexto(texto, hoje).filter(p => contaComoPrazo(p, hoje)).sort((a, b) => a.iso.localeCompare(b.iso));
  const prazo = prazos[0]?.iso || '';
  const folga = prazo ? emDias(prazo) - emDias(hoje) : null;
  // O que está entre aspas é citação ("uma tela com 'esta semana'"), não prazo.
  const t = norm(texto).replace(/"[^"]*"|“[^”]*”/g, ' ');
  const semana = /\b(nesta|esta|essa) semana\b/.test(t);
  const citadas = new Map();
  for (const [termo, p] of pessoas) if (new RegExp(`(?<![a-z0-9])${escapar(termo)}(?![a-z0-9])`).test(t)) citadas.set(p.id, p);
  const frase = ESPERA.test(t);
  const aguardando = citadas.size || frase ? { pessoas: [...citadas.values()], frase } : null;
  const atrasada = folga !== null && folga < 0;
  const grupo = atrasada || (folga !== null && folga <= JANELA_DIAS) || semana ? 'semana' : aguardando ? 'aguardando' : 'sem-prazo';
  return { grupo, prazo, atrasada, aguardando };
}
