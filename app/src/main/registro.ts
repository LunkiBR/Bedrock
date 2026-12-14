// O histórico por entidade (lido do historico.jsonl do armazém) e a lista de avisos, guardada num JSON ao lado da base.
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { z } from 'zod';
import { Notificacao, type NovaNotificacao, type PassoHistorico } from '@contrato/registro';
import { linhasDe, rotuloDoAgente } from './atividade';

const MAX_PASSOS = 300;
const MAX_AVISOS = 200;
// mudouEm muda em toda edição e não diz nada sozinho.
const IGNORAR = new Set(['mudouEm']);

type Objeto = Record<string, unknown>;
const ehObjeto = (x: unknown): x is Objeto => typeof x === 'object' && x !== null && !Array.isArray(x);

// O estado da entidade numa ponta da linha: o objeto dela, null (não existia ou foi apagada) ou undefined (a linha não fala dela).
function lado(x: unknown, id: string): Objeto | null | undefined {
  if (!ehObjeto(x) || !(id in x)) return undefined;
  const v = x[id];
  if (v === null) return null;
  return ehObjeto(v) && v.id === id ? v : undefined;
}

// O passo que o antes e depois de uma linha dão à entidade, ou null se a linha não muda nada nela.
function passoDa(r: Objeto, id: string, quando: string, rotulo: string): PassoHistorico | null {
  const antes = lado(r.antes, id), depois = lado(r.depois, id);
  if (!antes && !depois) return null;
  if (!antes) return { quando, rotulo, acao: 'criou', campos: [] };
  if (!depois) return { quando, rotulo, acao: 'apagou', campos: [] };
  const chaves = new Set([...Object.keys(antes), ...Object.keys(depois)]);
  const campos = [...chaves].filter(k => !IGNORAR.has(k) && JSON.stringify(antes[k]) !== JSON.stringify(depois[k]));
  return campos.length ? { quando, rotulo, acao: 'mudou', campos } : null;
}

// Lê as linhas do histórico e devolve os passos que tocam a entidade, do mais novo ao mais velho.
// Numa linha do agente, a escrita que fala da entidade dá o rótulo; a que não mudou nada na pasta (só o estado) vira um passo sem campos.
export function passosDe(texto: string, id: string): PassoHistorico[] {
  const passos: PassoHistorico[] = [];
  for (const l of texto.split('\n')) {
    if (!l.trim()) continue;
    let r: unknown;
    try { r = JSON.parse(l); } catch { continue; }
    if (!ehObjeto(r) || typeof r.quando !== 'string' || typeof r.rotulo !== 'string') continue;
    if (r.entidade === id) { passos.push({ quando: r.quando, rotulo: r.rotulo, acao: 'fonte', campos: [] }); continue; }
    const doAgente = Array.isArray(r.atividade) ? linhasDe(r.atividade).filter(a => a.entidade === id) : [];
    const [so] = doAgente;
    const passo = passoDa(r, id, r.quando, doAgente.length === 1 && so ? rotuloDoAgente(so) : r.rotulo);
    if (passo) passos.push(passo);
    else for (const a of doAgente) passos.push({ quando: new Date(a.quando).toISOString(), rotulo: rotuloDoAgente(a), acao: 'mudou', campos: [] });
  }
  return passos.reverse().slice(0, MAX_PASSOS);
}

// shortcut: lê o arquivo inteiro a cada pedido; quando o histórico passar de alguns MB, indexar por entidade.
export async function historicoDe(arquivo: string, id: string): Promise<PassoHistorico[]> {
  try { return passosDe(await readFile(arquivo, 'utf8'), id); } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw e;
  }
}

export class Avisos {
  private lista: Notificacao[] = [];
  private fila: Promise<void> = Promise.resolve();
  constructor(readonly arquivo: string) {}

  async abrir(): Promise<Notificacao[]> {
    try { this.lista = z.array(Notificacao).parse(JSON.parse(await readFile(this.arquivo, 'utf8'))); } catch { this.lista = []; }
    return this.lista;
  }

  todos(): Notificacao[] { return this.lista; }

  async adicionar(n: NovaNotificacao): Promise<Notificacao[]> {
    const nova = Notificacao.parse({ ...n, id: randomUUID(), quando: new Date().toISOString(), lida: false });
    this.lista = [nova, ...this.lista].slice(0, MAX_AVISOS);
    await this.gravar();
    return this.lista;
  }

  // null marca todos.
  async marcarLidos(ids: string[] | null): Promise<Notificacao[]> {
    const alvo = ids && new Set(ids);
    this.lista = this.lista.map(n => (!alvo || alvo.has(n.id)) && !n.lida ? { ...n, lida: true } : n);
    await this.gravar();
    return this.lista;
  }

  private gravar(): Promise<void> {
    const texto = JSON.stringify(this.lista);
    this.fila = this.fila.then(async () => {
      await mkdir(dirname(this.arquivo), { recursive: true });
      await writeFile(this.arquivo + '.tmp', texto, 'utf8');
      await rename(this.arquivo + '.tmp', this.arquivo);
    });
    return this.fila;
  }
}
