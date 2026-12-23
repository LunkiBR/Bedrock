// O diário do site: cada gravação guarda quem fez, o quê e o conteúdo de antes e de depois de cada arquivo tocado.
// Desfazer é a mudança inversa, por item nos JSON e por trecho nas notas: o que outros gravaram depois fica.
// Se alguém mexeu depois no mesmo lugar, nada é escrito e a resposta diz qual gravação vem antes na fila.
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmdirSync, statSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { escreverAtomico } from '../mcp/escrita-atomica.mjs';
import { registroMarkdown } from '../mcp/registro.mjs';
import { parsearNota } from '../mcp/stemmer-pt.mjs';

// O índice é refeito sozinho; os outros são avisos para o app, que só crescem e não fazem parte do conteúdo.
// As entregas são o material bruto de onde as gravações saem: nenhuma gravação as muda.
const FORA = /^\.bedrock\/(indice|entregas|atividade\.jsonl|historico\.jsonl|avisos\.json)/;
const TEXTO = /\.(md|json|jsonl)$/i;
const ESTADO = /^\.bedrock\/estado\/.+\.json$/;
const LISTAS = ['agora', 'decisoes', 'emAberto'];
const CARIMBOS = ['mudouEm', 'atualizado'];

export class Conflito extends Error {
  constructor(arquivos) { super('mudou depois'); this.arquivos = arquivos; }
}

// Arquivo -> { marca, texto }; pasta -> chave terminada em "/". Só relê o que mudou de data ou tamanho.
export function criarFotografo(pasta) {
  let ultima = new Map();
  return () => {
    const foto = new Map();
    (function andar(rel) {
      for (const d of readdirSync(join(pasta, rel), { withFileTypes: true })) {
        const r = rel ? `${rel}/${d.name}` : d.name;
        if (FORA.test(r)) continue;
        if (d.isDirectory()) { foto.set(`${r}/`, { marca: 'pasta', texto: '' }); andar(r); continue; }
        const s = statSync(join(pasta, r)), marca = `${s.mtimeMs}:${s.size}`, velha = ultima.get(r);
        foto.set(r, velha?.marca === marca ? velha : { marca, texto: TEXTO.test(r) ? readFileSync(join(pasta, r), 'utf8') : null });
      }
    })('');
    return (ultima = foto);
  };
}

// O que mudou entre duas fotografias. Um arquivo que não é texto só pode ter sido movido junto com a pasta dele.
export function comparar(antes, depois) {
  const mudancas = [];
  for (const arquivo of new Set([...antes.keys(), ...depois.keys()])) {
    const a = antes.get(arquivo), d = depois.get(arquivo);
    if (a?.marca === d?.marca || (a && d && a.texto !== null && a.texto === d.texto)) continue;
    if ((a ?? d).texto !== null) mudancas.push({ arquivo, antes: a?.texto ?? null, depois: d?.texto ?? null });
    else if (a && !d) {
      const nome = arquivo.split('/').pop();
      const para = [...depois].find(([r, x]) => !antes.has(r) && x.marca === a.marca && r.split('/').pop() === nome)?.[0];
      if (para) mudancas.push({ arquivo, movidoPara: para });
    }
  }
  return mudancas;
}

const semCarimbo = x => JSON.stringify(x, (k, v) => (CARIMBOS.includes(k) ? undefined : v));
const igual = (a, b) => semCarimbo(a) === semCarimbo(b);
const chaveDe = x => (typeof x === 'string' ? x : x?.id ?? JSON.stringify(x));
const ehObjeto = x => x !== null && typeof x === 'object' && !Array.isArray(x);

// Tira de `atual` só o que levou de `antes` para `depois`. undefined é "não existe". `manter` são chaves que ficam como estão.
export function voltar(atual, depois, antes, manter = new Set(), chave = '') {
  if (manter.has(chave) || igual(antes, depois)) return atual;
  if (igual(atual, depois)) return antes;
  if (igual(atual, antes) || CARIMBOS.includes(chave)) return atual;
  if ([atual, depois, antes].every(Array.isArray)) {
    const [a, d, v] = [atual, depois, antes].map(l => new Map(l.map(x => [chaveDe(x), x])));
    const saida = [...a].map(([k, x]) => voltar(x, d.get(k), v.get(k), manter, k)).filter(x => x !== undefined);
    antes.forEach((x, i) => { const k = chaveDe(x); if (!a.has(k) && !d.has(k)) saida.splice(i, 0, x); });
    return saida;
  }
  if ([atual, depois, antes].every(ehObjeto)) {
    const saida = {};
    for (const k of new Set([...Object.keys(atual), ...Object.keys(antes)])) {
      const x = voltar(atual[k], depois[k], antes[k], manter, k);
      if (x !== undefined) saida[k] = x;
    }
    return saida;
  }
  throw new Conflito([chave]);
}

// A nota mudou depois em outro ponto: volta só o pedaço que esta gravação mexeu, se ele ainda está lá, uma vez só. null: não dá para saber.
export function voltarNota(atual, depois, antes) {
  const partir = t => { const i = t.startsWith('---\n') ? t.indexOf('\n---\n') + 5 : 0; return [t.slice(0, i), t.slice(i).split('\n')]; };
  const [topo, hoje] = partir(atual), d = partir(depois)[1], a = partir(antes)[1], curto = Math.min(a.length, d.length);
  let ini = 0, fim = 0;
  while (ini < curto && a[ini] === d[ini]) ini++;
  while (fim < curto - ini && a.at(-1 - fim) === d.at(-1 - fim)) fim++;
  // Primeiro com uma linha vizinha de cada lado, que diz o lugar certo; sem elas, só se o pedaço tiver texto próprio.
  for (const v of [1, 0]) {
    const de = Math.max(0, ini - v), ate = Math.max(0, fim - v), pedaco = d.slice(de, d.length - ate);
    if (!v && !pedaco.join('').trim()) return null;
    const lugares = hoje.map((_, i) => i).filter(i => pedaco.length && pedaco.every((l, k) => hoje[i + k] === l));
    if (lugares.length === 1) return topo + hoje.toSpliced(lugares[0], pedaco.length, ...a.slice(de, a.length - ate)).join('\n');
  }
  return null;
}

const linhas = t => (t ?? '').split('\n').filter(Boolean);

// O plano inteiro sai antes de qualquer escrita: arquivo -> texto novo, ou null para tirar.
export function planejarVolta(pasta, mudancas, hoje) {
  const ler = r => { try { return readFileSync(join(pasta, r), 'utf8'); } catch { return null; } };
  const plano = new Map(), conflitos = [], manter = new Set();
  const json = (m, atual, antes) => {
    try { plano.set(m.arquivo, JSON.stringify(voltar(JSON.parse(atual), JSON.parse(m.depois), antes, manter), null, 2)); } catch (e) {
      if (!(e instanceof Conflito)) throw e;
      conflitos.push(m.arquivo);
    }
  };
  // O estado vem primeiro: dele depende o Registro gerado, e deste depende o que fica no entidades.json.
  const vez = m => (ESTADO.test(m.arquivo) ? 0 : m.arquivo === '.bedrock/entidades.json' ? 2 : 1);
  for (const m of mudancas.filter(x => !x.movidoPara && !x.arquivo.endsWith('/')).sort((a, b) => vez(a) - vez(b))) {
    const atual = ler(m.arquivo);
    if (atual === m.antes) continue;
    if (atual === m.depois) { plano.set(m.arquivo, m.antes); continue; }
    const ambos = atual !== null && m.depois !== null;
    if (m.arquivo.endsWith('.jsonl')) {
      const a = new Set(linhas(m.antes)), d = new Set(linhas(m.depois));
      const ficam = linhas(atual).filter(l => a.has(l) || !d.has(l));
      plano.set(m.arquivo, [...ficam, ...[...a].filter(l => !d.has(l) && !ficam.includes(l))].map(l => `${l}\n`).join(''));
    } else if (ambos && ESTADO.test(m.arquivo) && m.antes === null) {
      // A gravação criou o estado e outros já escreveram nele: sai só o que ela pôs.
      json(m, atual, { ...JSON.parse(m.depois), ...Object.fromEntries(LISTAS.map(c => [c, []])) });
    } else if (ambos && m.antes !== null && m.arquivo.endsWith('.json')) {
      json(m, atual, JSON.parse(m.antes));
    } else if (ambos && parsearNota(atual).fm.gerado === 'true') {
      const { fm } = parsearNota(atual), arqEstado = `.bedrock/estado/${fm.entidade}.json`;
      const estado = plano.has(arqEstado) ? plano.get(arqEstado) : ler(arqEstado);
      if (estado === null) { plano.set(m.arquivo, null); continue; }
      const rotulo = atual.match(/^# Registro de Decisões - (.+?)\s*$/m)?.[1] ?? fm.entidade;
      plano.set(m.arquivo, registroMarkdown(JSON.parse(estado), { id: fm.id, entidade: fm.entidade, rotulo, hoje }));
      manter.add(fm.id);
    } else {
      const volta = ambos && m.antes !== null && m.arquivo.endsWith('.md') ? voltarNota(atual, m.depois, m.antes) : null;
      if (volta === null) conflitos.push(m.arquivo); else plano.set(m.arquivo, volta);
    }
  }
  for (const m of mudancas) if (m.movidoPara && !existsSync(join(pasta, m.movidoPara))) conflitos.push(m.movidoPara);
  if (conflitos.length) throw new Conflito(conflitos);
  return plano;
}

export function aplicarVolta(pasta, mudancas, plano) {
  const abs = r => join(pasta, r);
  for (const m of mudancas) if (m.arquivo.endsWith('/') && m.antes !== null) mkdirSync(abs(m.arquivo), { recursive: true });
  for (const m of mudancas) if (m.movidoPara) { mkdirSync(dirname(abs(m.arquivo)), { recursive: true }); renameSync(abs(m.movidoPara), abs(m.arquivo)); }
  for (const [r, texto] of plano) if (texto !== null) escreverAtomico(abs(r), texto);
  for (const [r, texto] of plano) if (texto === null && existsSync(abs(r))) unlinkSync(abs(r));
  // As pastas que a gravação criou saem de dentro para fora, e só se ficaram vazias.
  for (const { arquivo } of mudancas.filter(m => m.arquivo.endsWith('/') && m.antes === null).sort((a, b) => b.arquivo.length - a.arquivo.length)) {
    if (existsSync(abs(arquivo)) && !readdirSync(abs(arquivo)).length) rmdirSync(abs(arquivo));
  }
}

// Um arquivo por gravação, numerado: 000001.json, 000002.json...
export function abrirDiario(dir) {
  mkdirSync(dir, { recursive: true });
  const arq = n => join(dir, `${String(n).padStart(6, '0')}.json`);
  const lista = readdirSync(dir).filter(f => /^\d{6}\.json$/.test(f)).sort().map(f => {
    const { mudancas, ...g } = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    return { ...g, arquivos: mudancas.map(m => m.arquivo) };
  });
  const mudancasDe = n => JSON.parse(readFileSync(arq(n), 'utf8')).mudancas;
  return {
    lista,
    mudancasDe,
    ver: n => lista.find(g => g.n === n) ?? null,
    guardar(g, mudancas) {
      const nova = { n: (lista.at(-1)?.n ?? 0) + 1, quando: new Date().toISOString(), desfeitaPor: null, ...g };
      escreverAtomico(arq(nova.n), JSON.stringify({ ...nova, mudancas }));
      lista.push({ ...nova, arquivos: mudancas.map(m => m.arquivo) });
      return nova.n;
    },
    marcar(n, desfeitaPor) {
      const g = lista.find(x => x.n === n);
      g.desfeitaPor = desfeitaPor;
      escreverAtomico(arq(n), JSON.stringify({ ...JSON.parse(readFileSync(arq(n), 'utf8')), desfeitaPor }));
    },
  };
}
