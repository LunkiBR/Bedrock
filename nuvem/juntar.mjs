// A junção da sincronia, em três vias: base (a última versão igual nos dois lados), aqui (o PC) e la (a nuvem). Não lê disco nem rede.
// A regra: o que só um lado mudou entra; o que os dois mudaram se junta por registro, campo ou linha; e, no mesmo lugar, fica o do PC
// e a outra versão volta em `conflitos`, inteira. Apagar nunca vence uma mudança do outro lado.
import { createHash } from 'node:crypto';
import { posix } from 'node:path';
import { registroMarkdown } from '../mcp/registro.mjs';
import { parsearNota } from '../mcp/stemmer-pt.mjs';
import { semCaixa } from './arquivos.mjs';

const CARIMBOS = ['mudouEm', 'atualizado'];
const ENTIDADES = '.bedrock/entidades.json';
const ehObjeto = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const texto = x => JSON.stringify(x);
const semCarimbo = x => JSON.stringify(x, (k, v) => (CARIMBOS.includes(k) ? undefined : v));
const chaveDe = x => (typeof x === 'string' ? x : x?.id ?? JSON.stringify(x));
const maior = (a, b) => (String(a ?? '') >= String(b ?? '') ? a : b);

// ---------- JSON, por id e por campo ----------

// undefined é "não existe". `anotar(onde, ficou, outro)` recebe cada choque.
export function juntarValor(base, aqui, la, anotar, onde = '') {
  if (texto(aqui) === texto(la) || texto(la) === texto(base)) return aqui;
  if (texto(aqui) === texto(base)) return la;
  if (aqui === undefined || la === undefined) {
    const ficou = aqui ?? la;
    // Só a data mudou deste lado: isso não segura o que o outro apagou.
    if (semCarimbo(ficou) === semCarimbo(base)) return undefined;
    anotar(onde, ficou, null);
    return ficou;
  }
  const emLista = [aqui, la].every(Array.isArray) && [...aqui, ...la].every(x => typeof x !== 'number');
  if (emLista) {
    const [b, a, l] = [Array.isArray(base) ? base : [], aqui, la].map(x => new Map(x.map(i => [chaveDe(i), i])));
    const junta = k => juntarValor(b.get(k), a.get(k), l.get(k), anotar, `${onde}/${k}`);
    const saida = [...a.keys()].map(k => [k, junta(k)]).filter(([, v]) => v !== undefined);
    // O que só existe lá entra depois do vizinho que tem lá: uma lista em ordem de data continua em ordem.
    let anterior = null;
    for (const k of l.keys()) {
      if (!a.has(k)) {
        const v = junta(k);
        if (v === undefined) continue;
        saida.splice(anterior === null ? 0 : saida.findIndex(([x]) => x === anterior) + 1, 0, [k, v]);
      }
      if (saida.some(([x]) => x === k)) anterior = k;
    }
    return saida.map(([, v]) => v);
  }
  if ([aqui, la].every(ehObjeto)) {
    const b = ehObjeto(base) ? base : {}, saida = {};
    for (const k of new Set([...Object.keys(aqui), ...Object.keys(la)])) {
      const v = CARIMBOS.includes(k) ? maior(aqui[k], la[k]) : juntarValor(b[k], aqui[k], la[k], anotar, onde ? `${onde}/${k}` : k);
      if (v !== undefined) saida[k] = v;
    }
    return saida;
  }
  anotar(onde, aqui, la);
  return aqui;
}

// Um lado tirou uma entidade e o outro pôs algo dentro dela (ou mexeu na nota dela): a entidade volta. Nenhum filho aponta para o vazio.
function religar(doc, lados, notasVivas) {
  const ents = doc.entidades, achar = id => lados.map(d => d?.entidades?.[id]).find(Boolean);
  const trazer = id => {
    const e = achar(id);
    if (!e || ents[id]) return;
    ents[id] = structuredClone(e);
    if (e.casa) { trazer(e.casa); if (ents[e.casa] && !ents[e.casa].filhos.includes(id)) ents[e.casa].filhos.push(id); } else if (!doc.raizFrentes.includes(id) && !doc.raizProjetos.includes(id) && id !== 'entrada') doc.raizFrentes.push(id);
  };
  for (const id of notasVivas) trazer(id);
  for (const e of Object.values(ents)) if (e.casa) trazer(e.casa);
  for (const e of Object.values(ents)) {
    if (Array.isArray(e.filhos)) e.filhos = e.filhos.filter(f => ents[f]);
    if (e.casa && !ents[e.casa]) { if (ents.entrada) { e.casa = 'entrada'; ents.entrada.filhos.push(e.id); } else delete e.casa; }
  }
  for (const r of ['raizFrentes', 'raizProjetos']) doc[r] = (doc[r] ?? []).filter(id => ents[id]);
}

// ---------- Texto, por linha ----------

// Para cada linha de `a`, a linha igual em `b` (ou -1), pela maior sequência comum.
function pares(a, b) {
  const par = new Array(a.length).fill(-1);
  let ini = 0, fa = a.length, fb = b.length;
  while (ini < fa && ini < fb && a[ini] === b[ini]) { par[ini] = ini; ini++; }
  while (fa > ini && fb > ini && a[fa - 1] === b[fb - 1]) par[--fa] = --fb;
  const n = fa - ini, m = fb - ini, larg = m + 1;
  if (!n || !m) return par;
  // shortcut: tabela inteira na memória, até 40 milhões de células (6 mil por 6 mil linhas mudadas); acima disso o miolo conta como todo mudado.
  if (n * m > 40e6) return par;
  const t = new Uint16Array((n + 1) * larg);
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i * larg + j] = a[ini + i] === b[ini + j] ? t[(i + 1) * larg + j + 1] + 1 : Math.max(t[(i + 1) * larg + j], t[i * larg + j + 1]);
  for (let i = 0, j = 0; i < n && j < m;) {
    if (a[ini + i] === b[ini + j]) par[ini + i++] = ini + j++;
    else if (t[(i + 1) * larg + j] >= t[i * larg + j + 1]) i++; else j++;
  }
  return par;
}

const fimDoTopo = l => (l[0] === '---' ? l.indexOf('---', 1) : -1);

// Os dois acrescentaram no mesmo ponto. Ficam as duas partes, com o que têm em comum uma vez só: numa rodada repetida, a nuvem já tem o
// que o PC mandou. Linha em branco sozinha não conta como em comum, e não some entre um parágrafo e outro.
function somar(ta, tl) {
  const par = pares(ta, tl);
  if (!ta.some((x, i) => par[i] >= 0 && x.trim())) return [...ta, ...tl];
  const saida = [];
  let k = 0;
  const pedaco = (daqui, dela) => { saida.push(...daqui); if (daqui.length && dela.length && daqui.at(-1) !== '' && dela[0] !== '' && saida[saida.length - daqui.length - 1] === '') saida.push(''); saida.push(...dela); };
  let daqui = [];
  for (let i = 0; i < ta.length; i++) {
    if (par[i] < 0) { daqui.push(ta[i]); continue; }
    pedaco(daqui, tl.slice(k, par[i]));
    saida.push(ta[i]);
    daqui = []; k = par[i] + 1;
  }
  pedaco(daqui, tl.slice(k));
  return saida;
}

// Devolve { texto, choque }: com choque, o pedaço que os dois mudaram ficou como está aqui.
export function juntarTexto(base, aqui, la) {
  const quebra = aqui.includes('\r\n') ? '\r\n' : '\n';
  const [b, a, l] = [base, aqui, la].map(t => t.replace(/\r\n/g, '\n').split('\n'));
  // A data de mudança do topo é a maior das duas e não conta como choque.
  for (const c of CARIMBOS) {
    const [ib, ia, il] = [b, a, l].map(x => x.findIndex((s, i) => i < fimDoTopo(x) && s.startsWith(`${c}: `)));
    if (ia > 0 && il > 0) { const v = maior(a[ia], l[il]); a[ia] = l[il] = v; if (ib > 0) b[ib] = v; }
  }
  const pa = pares(b, a), pl = pares(b, l), topo = fimDoTopo(a), saida = [];
  const igual = (x, y) => x.length === y.length && x.every((s, i) => s === y[i]);
  let i = 0, j = 0, k = 0, choque = false;
  while (i <= b.length) {
    let f = i;
    while (f < b.length && (pa[f] < 0 || pl[f] < 0)) f++;
    const ja = f < b.length ? pa[f] : a.length, kl = f < b.length ? pl[f] : l.length;
    const [tb, ta, tl] = [b.slice(i, f), a.slice(j, ja), l.slice(k, kl)];
    if (igual(ta, tl) || igual(tl, tb)) saida.push(...ta);
    else if (igual(ta, tb)) saida.push(...tl);
    // Os dois só acrescentaram no mesmo ponto do corpo: ficam as duas partes.
    else if (!tb.length && j > topo) saida.push(...somar(ta, tl));
    else { saida.push(...ta); choque = true; }
    if (f < b.length) saida.push(b[f]);
    i = f + 1; j = ja + 1; k = kl + 1;
  }
  return { texto: saida.join(quebra), choque };
}

// Um .jsonl só cresce no fim: fica o daqui, sem as linhas que lá saíram, e no fim entram as que só existem lá.
// O fim importa: o app guarda até onde leu o atividade.jsonl, e o que veio da nuvem aparece para ele como novidade.
export function juntarLinhas(base, aqui, la) {
  const linhas = t => t.split(/\r?\n/).filter(Boolean), conta = l => { const m = new Map(); for (const x of l) m.set(x, (m.get(x) ?? 0) + 1); return m; };
  const b = conta(linhas(base)), l = conta(linhas(la)), a = linhas(aqui), ca = conta(a);
  const saida = a.filter(x => !(b.has(x) && !l.has(x)));
  for (const x of linhas(la)) if (!b.has(x) && !ca.has(x)) saida.push(x);
  return saida.map(x => `${x}\n`).join('');
}

// ---------- A pasta ----------

const recuo = t => t.match(/^[[{]\r?\n( +)/)?.[1].length ?? 0;
export const idDaNota = (caminho, corpo) => (/\.md$/i.test(caminho) && !caminho.startsWith('.') ? parsearNota(corpo.toString('utf8')).fm.id ?? null : null);

// base, aqui e la: Map de caminho -> Buffer, com os arquivos em que os três não são iguais. Devolve o Map final e os choques.
// Uma nota é achada pelo id, e não pelo caminho: mudar de pasta aqui e de texto lá é uma nota só, no lugar novo e com o texto novo.
// ocupados: os caminhos dos arquivos que não entraram na conta porque não mudaram.
export function juntar({ base, aqui, la, ocupados = [] }) {
  const lados = [base, aqui, la].map(mapa => {
    const m = new Map();
    for (const [caminho, corpo] of mapa) { const id = idDaNota(caminho, corpo), k = id && !m.has(`nota:${id}`) ? `nota:${id}` : `arquivo:${caminho}`; m.set(k, { caminho, corpo, id }); }
    return m;
  });
  const final = new Map(), nomes = new Set([...ocupados].map(semCaixa)), conflitos = [], notas = new Map(), refazer = [];
  const ler = x => x.corpo.toString('utf8'), choque = (caminho, onde, ficou, outro) => conflitos.push({ caminho, onde, ficou, outro });
  for (const k of new Set(lados.flatMap(m => [...m.keys()]))) {
    const [b, a, l] = lados.map(m => m.get(k));
    const caminho = juntarValor(b?.caminho, a?.caminho, l?.caminho, () => {}) ?? (a ?? l)?.caminho;
    if (!a && !l) continue;
    let corpo;
    const mesmo = (x, y) => (x && y ? x.corpo.equals(y.corpo) : x === y);
    if (a && l) {
      if (mesmo(a, l) || mesmo(b, l)) corpo = a.corpo;
      else if (mesmo(b, a)) corpo = l.corpo;
      else corpo = juntarCorpo(caminho, b, a, l);
    } else {
      const vivo = a ?? l;
      // Apagado de um lado e intacto do outro sai; novo de um lado só entra; apagado de um lado e mudado do outro fica.
      if (b && mesmo(b, vivo)) continue;
      corpo = vivo.corpo;
      if (b) { choque(vivo.caminho, '', ler(vivo), null); if (vivo.id) notas.set(vivo.id, null); }
    }
    let onde = caminho;
    // Duas notas diferentes no mesmo caminho, uma criada de cada lado: a de lá ganha um nome próprio.
    for (let n = 1; nomes.has(semCaixa(onde)); n++) onde = caminho.replace(/(\.[^./]+)?$/, ` (nuvem${n > 1 ? ` ${n}` : ''})$1`);
    if (onde !== caminho) { const id = (a ?? l).id; if (id) notas.set(id, onde); }
    final.set(onde, corpo); nomes.add(semCaixa(onde));
  }
  // As entidades por último: dependem de quais notas ficaram, mesmo quando só um lado mexeu no registro.
  const registros = [final, aqui, la].map(m => { try { return JSON.parse(m.get(ENTIDADES).toString('utf8')); } catch { return null; } }), [doc] = registros;
  if (doc?.entidades) {
    for (const [id, novo] of notas) if (novo && doc.entidades[id]) Object.assign(doc.entidades[id], { caminho: novo, arquivo: posix.basename(novo) });
    const antes = JSON.stringify(doc);
    religar(doc, registros.slice(1), [...notas.keys()]);
    if (JSON.stringify(doc) !== antes || notas.size) { const t = final.get(ENTIDADES).toString('utf8'); final.set(ENTIDADES, Buffer.from(JSON.stringify(doc, null, recuo(t)))); }
  }
  for (const { caminho, fm, rotulo } of refazer) {
    const estado = final.get(`.bedrock/estado/${fm.entidade}.json`);
    if (estado) final.set(caminho, Buffer.from(registroMarkdown(JSON.parse(estado.toString('utf8')), { id: fm.id, entidade: fm.entidade, rotulo, hoje: fm.atualizado })));
  }
  return { final, conflitos };

  function juntarCorpo(caminho, b, a, l) {
    const [tb, ta, tl] = [b ? ler(b) : '', ler(a), ler(l)];
    if (caminho.endsWith('.jsonl')) return Buffer.from(juntarLinhas(tb, ta, tl));
    if (caminho.endsWith('.json')) {
      let docs;
      try { docs = [b ? JSON.parse(tb) : undefined, JSON.parse(ta), JSON.parse(tl)]; } catch { choque(caminho, '', ta, tl); return a.corpo; }
      const doc = juntarValor(...docs, (onde, ficou, outro) => choque(caminho, onde, ficou, outro));
      return Buffer.from(JSON.stringify(doc, null, recuo(ta) || recuo(tl)) + (/\n$/.test(ta) ? '\n' : ''));
    }
    if (caminho.endsWith('.md')) {
      const { fm } = parsearNota(ta);
      // A lista de decisões é uma cópia do estado: não se junta, se refaz dele.
      if (fm.gerado === 'true') { refazer.push({ caminho, fm: { ...fm, atualizado: maior(fm.atualizado, parsearNota(tl).fm.atualizado) }, rotulo: ta.match(/^# Registro de Decisões - (.+?)\s*$/m)?.[1] ?? fm.entidade }); return a.corpo; }
      const r = juntarTexto(tb, ta, tl);
      if (r.choque) choque(caminho, '', null, tl);
      return Buffer.from(r.texto);
    }
    choque(caminho, '', null, l.corpo);
    return a.corpo;
  }
}

// O choque vira um arquivo em .bedrock/conflitos/, que também sincroniza: a versão que não ficou está inteira ali, e o app mostra.
export function arquivoDoConflito({ caminho, onde, ficou, outro }, quando = new Date().toISOString()) {
  const binario = Buffer.isBuffer(outro), versao = binario ? outro.toString('base64') : outro;
  const id = createHash('sha256').update(JSON.stringify([caminho, onde, versao])).digest('hex').slice(0, 12);
  return [`.bedrock/conflitos/${id}.json`, Buffer.from(JSON.stringify({ id, quando, situacao: 'aberto', caminho, onde, motivo: outro === null ? 'apagado_de_um_lado' : 'mudou_dos_dois_lados', ficou, outro: versao, ...(binario && { binario }) }, null, 1))];
}
