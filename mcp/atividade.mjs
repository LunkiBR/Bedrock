// O registro de atividade: cada escrita das ferramentas do MCP acrescenta uma linha em .bedrock/atividade.jsonl.
// O app vigia esse arquivo para saber o que o agente mudou, quando e em qual entidade. O MCP só acrescenta; o app só lê.
// Uma falha aqui nunca desfaz nem derruba a escrita, que já aconteceu.
import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// Rota do despacho -> nome da ferramenta.
export const ESCRITAS = { '/anotar': 'anotar', '/escrever': 'escrever', '/editar': 'editar', '/organizar': 'organizar', '/aplicar-revisao': 'aplicar_revisao' };

// ISO com o fuso local (2026-12-09T22:58:01-03:00): quem lê o arquivo vê a hora da pessoa.
export function horaLocal(d = new Date()) {
  const p = n => String(n).padStart(2, '0'), o = -d.getTimezoneOffset(), a = Math.abs(o);
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}${o < 0 ? '-' : '+'}${p(Math.floor(a / 60))}:${p(a % 60)}`;
}

const umaLinha = (t, max = 160) => {
  const s = String(t ?? '').replace(/\s+/g, ' ').trim();
  return s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s;
};
const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const ESTADO = /^\.bedrock\/estado\/(.+)\.json$/;

function registro(pasta) {
  try { return JSON.parse(readFileSync(join(pasta, '.bedrock', 'entidades.json'), 'utf8')).entidades || {}; } catch { return {}; }
}

// As entidades do registro que a escrita tocou, na ordem de confiança: o estado gravado (anotar, revisão), depois o id
// ou o caminho da nota (escrever, editar, organizar) e, por último, o nome. O espelho Registro-Decisoes.md do anotar não conta.
function tocadas(ents, args, dados) {
  const existe = ids => [...new Set(ids)].filter(id => id && ents[id]);
  const estado = existe([dados.estadoArquivo, ...(dados.arquivosTocados || [])].map(a => ESTADO.exec(String(a ?? ''))?.[1]).concat((args.decisoes || []).map(d => d?.entidadeId)));
  if (estado.length) return estado;
  const nota = existe([dados.id, ...Object.values(ents).filter(e => dados.arquivo && e.caminho === dados.arquivo).map(e => e.id)]);
  if (nota.length) return nota;
  const nome = norm(dados.titulo || args.novoTitulo || dados.entidade || args.alvo || args.entidade);
  const e = nome && Object.values(ents).find(x => norm(x.titulo) === nome || (x.apelidos || []).some(a => norm(a) === nome));
  return e ? [e.id] : [];
}

const ORGANIZAR = {
  criar: a => `Criou ${a.tipo ? a.tipo + ' ' : ''}${a.novoTitulo}`,
  mover: a => `Moveu ${a.alvo} para ${a.destino}`,
  renomear: a => `Renomeou ${a.alvo} para ${a.novoTitulo}`,
  arquivar: a => `Arquivou ${a.alvo}`,
  lixeira: a => `Mandou ${a.alvo} para a lixeira`,
  atalho: a => a.remover ? `Tirou o atalho de ${a.alvo} em ${a.destino}` : `Atalho de ${a.alvo} em ${a.destino}`,
  atualizar_meta: a => `Atualizou ${a.alvo}`
};

// O tipo (para o ícone no app), o resumo de uma linha e, numa decisão que troca outra, o texto substituído.
function descrever(ferramenta, args, r) {
  const d = r.dados || {};
  if (ferramenta === 'anotar') return { tipo: args.tipo || 'decisao', resumo: umaLinha(d.titulo || args.texto), substituiu: d.substituido?.texto ? umaLinha(d.substituido.texto) : undefined };
  if (ferramenta === 'escrever') return { tipo: 'nota', resumo: umaLinha((/, criada\)/.test(r.texto ?? '') ? 'Nota nova: ' : 'Nota atualizada: ') + (d.titulo || args.titulo)) };
  if (ferramenta === 'editar') return { tipo: 'nota', resumo: umaLinha('Nota editada: ' + (d.titulo || args.nota)) };
  if (ferramenta === 'organizar') return { tipo: 'estrutura', resumo: umaLinha((ORGANIZAR[args.acao] ?? (a => `${a.acao} ${a.alvo ?? ''}`))(args)) };
  const n = d.totalAplicadas ?? (args.decisoes || []).length;
  return { tipo: 'revisao', resumo: `Revisão: ${n} ${n === 1 ? 'alteração' : 'alterações'}` };
}

// Uma linha por entidade tocada (uma só, com entidade nula, se nenhuma foi achada).
export function registrarAtividade(pasta, rota, args, r, origem) {
  const ferramenta = ESCRITAS[rota];
  if (!ferramenta || !r) return;
  try {
    const a = args ?? {}, d = r.dados || {}, ents = registro(pasta), ids = tocadas(ents, a, d), quando = horaLocal();
    const { tipo, resumo, substituiu } = descrever(ferramenta, a, r);
    // JSON.stringify deixa de fora o substituiu indefinido.
    const linhas = (ids.length ? ids : [null]).map(id => JSON.stringify({
      quando, ferramenta, entidade: id, titulo: id ? ents[id].titulo : (a.alvo || d.entidade || a.entidade || null), tipo, resumo, substituiu, origem: origem || 'mcp'
    }));
    appendFileSync(join(pasta, '.bedrock', 'atividade.jsonl'), linhas.join('\n') + '\n', 'utf8');
  } catch (e) {
    console.error('[bedrock] atividade.jsonl não gravou:', e?.message || e);
  }
}
