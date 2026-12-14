// O armazém local: a pasta do Bedrock (design/armazenamento.md, "A pasta").
// Notas e pessoas são .md com id no frontmatter, frentes e projetos são pastas; o resto mora em .bedrock/:
// entidades.json (o registro), historico.jsonl (antes e depois de cada mudança), avisos.json e fontes/.
// O app vigia a pasta: o que muda pelo Explorador entra na base como uma mudança, com histórico.
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { watch, type FSWatcher } from 'node:fs';
import { appendFile, copyFile, mkdir, open, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Base, Fonte, Mudanca, Registro, type Entidade, type MudancaEntrada } from '@contrato/base';
import type { Chegada, LinhaAtividade } from '@contrato/registro';
import { lerLinhas, rotuloDasLinhas, rotuloPasta } from './atividade';
import { f as fmt, tm } from './i18n';
import { comId, ehArquivo, layout, nomeDe, pai, PROJETOS, reconciliar, separarId, slug, comSufixo, type ArquivoVisto, type Caminhos, type Varredura } from './pasta';

// A Entrada (o +Inbox) existe sempre, fora das raízes: o que nasce sem lugar cai nela.
export function comEntrada(b: Base): Base {
  if (b.entidades.entrada) return b;
  const agora = new Date().toISOString();
  const entrada: Entidade = {
    id: 'entrada', tipo: 'frente', icone: 'entrada', cor: 'azul', titulo: 'Entrada',
    frase: 'O que chegou sem lugar. O agente propõe onde cada coisa mora, e você confirma.',
    filhos: [], itens: [], criadaEm: agora, mudouEm: agora
  };
  return { ...b, entidades: { ...b.entidades, entrada } };
}

export const baseVazia = (): Base => comEntrada({ versao: 1, raizFrentes: [], raizProjetos: [], entidades: {}, fontes: {} });

// Integridade depois de aplicar: filhos, raízes, casa e chefe apontam para o que existe; ninguém é filho de si mesmo por um ciclo.
export function conferir(b: Base): string | null {
  const ids = new Set(Object.keys(b.entidades));
  for (const [k, e] of Object.entries(b.entidades)) {
    if (k !== e.id) return fmt(tm().armazem.idForaDoLugar, { id: k });
    for (const f of e.filhos) if (!ids.has(f)) return fmt(tm().armazem.filhoInexistente, { titulo: e.titulo, id: f });
    if (e.chefe && !ids.has(e.chefe)) return fmt(tm().armazem.chefeInexistente, { titulo: e.titulo, id: e.chefe });
  }
  for (const r of [...b.raizFrentes, ...b.raizProjetos]) if (!ids.has(r)) return fmt(tm().armazem.raizInexistente, { id: r });
  // Ciclo na árvore: uma entidade não pode ser descendente de si mesma.
  const estado = new Map<string, 1 | 2>();
  const visitar = (id: string): boolean => {
    const s = estado.get(id);
    if (s === 1) return true;
    if (s === 2) return false;
    estado.set(id, 1);
    for (const f of b.entidades[id]?.filhos ?? []) if (visitar(f)) return true;
    estado.set(id, 2);
    return false;
  };
  for (const id of ids) if (visitar(id)) return fmt(tm().armazem.ciclo, { id });
  return null;
}

// Aplica uma mudança e devolve a base nova e o inverso (que, aplicado, volta ao antes).
export function aplicar(b: Base, m: Mudanca): { base: Base; inverso: Mudanca } {
  const entidades = { ...b.entidades };
  const inv: Record<string, Entidade | null> = {};
  for (const [id, e] of Object.entries(m.entidades)) {
    inv[id] = b.entidades[id] ?? null;
    if (e === null) delete entidades[id];
    else {
      if (e.id !== id) throw new Error(fmt(tm().armazem.chaveErrada, { id: e.id, chave: id }));
      entidades[id] = e;
    }
  }
  const base: Base = {
    ...b,
    entidades,
    raizFrentes: m.raizFrentes ?? b.raizFrentes,
    raizProjetos: m.raizProjetos ?? b.raizProjetos
  };
  const inverso: Mudanca = {
    entidades: inv,
    rotulo: fmt(tm().armazem.desfazer, { rotulo: m.rotulo }),
    ...(m.raizFrentes ? { raizFrentes: b.raizFrentes } : {}),
    ...(m.raizProjetos ? { raizProjetos: b.raizProjetos } : {})
  };
  return { base, inverso };
}

const MAX_ARQUIVOS = 20_000;
// O limite do conteúdo no contrato; nota maior fica no disco, fora da base.
const MAX_BYTES_NOTA = 2_000_000;
const IGNORAR = new Set(['node_modules']);
const ESPERA_VIGIA_MS = 120;
const INTERVALO_CONFERENCIA_MS = 2_500;
// O MCP grava os arquivos e só depois a linha de atividade (com reindexação no meio): o que mudou na pasta espera
// esse tanto pela linha antes de ficar no histórico como "da pasta".
const PRAZO_AGENTE_MS = 2_500;
const TMP = '.bedrock-tmp';

type Lado = Record<string, Entidade | null>;
// O que uma leitura da pasta trocou: as entidades antes e depois (null: não existia ou saiu).
interface Troca { antes: Lado; depois: Lado }
// O que chegou por fora, para a interface (ids e origem) e para o aviso do agente (as linhas).
export interface Chegou extends Chegada { linhas: LinhaAtividade[] }

const ehFaltando = (e: unknown): boolean => (e as NodeJS.ErrnoException).code === 'ENOENT';
const ehTrava = (e: unknown): boolean => {
  const c = (e as NodeJS.ErrnoException).code;
  return c === 'EPERM' || c === 'EBUSY' || c === 'EACCES';
};
const existe = (c: string): Promise<boolean> => stat(c).then(() => true, () => false);
const igualSemCaixa = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();
const profundidade = (c: string): number => c.split('/').length;

// Renomear no Windows falha por um instante quando o antivírus ou um editor seguram o arquivo.
async function renomear(de: string, para: string): Promise<void> {
  for (let i = 0; ; i++) {
    try { await rename(de, para); return; } catch (e) {
      if (i >= 5 || !ehTrava(e)) throw e;
      await new Promise(r => setTimeout(r, 40 * (i + 1)));
    }
  }
}

// Ler no Windows também pode trombar com outro editor/agente salvando o arquivo naquele instante.
async function lerTextoSeguro(arquivo: string): Promise<string> {
  for (let i = 0; ; i++) {
    try { return await readFile(arquivo, 'utf8'); } catch (e) {
      if (i >= 4 || !ehTrava(e)) throw e;
      await new Promise(r => setTimeout(r, 40 * (i + 1)));
    }
  }
}

// Escreve ao lado (arquivo escondido) e renomeia por cima: quem lê vê o arquivo velho ou o novo, nunca a metade.
export async function gravarAtomico(arquivo: string, texto: string): Promise<void> {
  await mkdir(dirname(arquivo), { recursive: true });
  const tmp = join(dirname(arquivo), '.' + nomeDe(arquivo.replace(/\\/g, '/')) + TMP);
  await writeFile(tmp, texto, 'utf8');
  await renomear(tmp, arquivo);
}

export class Armazem {
  private base: Base = baseVazia();
  // Onde cada entidade está na pasta (relativo, com /).
  private caminhos: Caminhos = {};
  // O que a última leitura viu de cada .md: se o tamanho e a data não mudaram, não lê de novo.
  private vistos = new Map<string, { mtimeMs: number; size: number; id?: string | undefined }>();
  // O último estado de .bedrock/entidades.json lido ou gravado pelo app (detecta troca por fora).
  private registroVisto: { mtimeMs: number; size: number } | null = null;
  // Identidade da pasta raiz quando o vigia foi ligado (detecta troca/recriação da pasta inteira no Windows).
  private raizVisto: { ino: number; birthtimeMs: number } | null = null;
  private desfazeres = new Map<string, Mudanca>();
  private fila: Promise<void> = Promise.resolve();
  private vigia: FSWatcher | null = null;
  private vigiando = false;
  private espera: ReturnType<typeof setTimeout> | undefined;
  private retentativa: ReturnType<typeof setTimeout> | undefined;
  private conferencia: ReturnType<typeof setInterval> | undefined;
  // A pasta mudou por fora e ainda não foi lida.
  private sujo = false;
  // Até onde atividade.jsonl foi lido (bytes); fica em atividade.lida para a próxima abertura saber o que o agente fez com o app fechado.
  private atividadeLida = 0;
  // O que mudou na pasta e ainda espera a linha do agente (ver PRAZO_AGENTE_MS).
  private pendente: (Troca & { quando: string }) | null = null;
  private prazo: ReturnType<typeof setTimeout> | undefined;
  readonly interna: string;
  readonly registro: string;
  readonly historico: string;
  readonly atividade: string;
  readonly pastaFontes: string;
  readonly lixeira: string;

  // aoMudar: a base mudou por fora (pelo Explorador, outro editor ou o agente); `chegou` diz o que e de quem, quando já se sabe.
  constructor(readonly raiz: string, private readonly aoMudar: (b: Base, chegou?: Chegou) => void = () => undefined) {
    this.interna = join(raiz, '.bedrock');
    this.registro = join(this.interna, 'entidades.json');
    this.historico = join(this.interna, 'historico.jsonl');
    this.atividade = join(this.interna, 'atividade.jsonl');
    this.pastaFontes = join(this.interna, 'fontes');
    this.lixeira = join(this.interna, 'lixeira');
  }

  private abs(rel: string): string { return join(this.raiz, ...rel.split('/')); }

  // Tudo que lê ou grava a pasta passa por aqui, um de cada vez.
  private emFila<T>(f: () => Promise<T>): Promise<T> {
    const p = this.fila.then(f);
    this.fila = p.then(() => undefined, () => undefined);
    return p;
  }

  // Abre a pasta. `legado`: a pasta de dados antiga (base.json no userData), convertida uma vez se a pasta ainda não tem registro.
  // `vigiar`: acompanha o que muda por fora (os testes chamam lerPasta() na mão).
  abrir(legado?: string, vigiar = true): Promise<Base> {
    return this.emFila(async () => {
      const nova = !(await existe(this.interna));
      await mkdir(this.interna, { recursive: true });
      // O Explorador só esconde a pasta com o atributo de oculto; o ponto no nome não basta no Windows.
      if (nova && process.platform === 'win32') execFile('attrib', ['+h', this.interna], () => undefined);
      let carregou = false;
      try {
        await this.carregarRegistro();
        carregou = true;
      } catch (e) {
        // Registro ilegível: guarda a cópia ao lado; as notas continuam no disco e voltam pela leitura da pasta.
        if (!ehFaltando(e)) await rename(this.registro, this.registro + '.ilegivel-' + Date.now()).catch(() => undefined);
        this.base = baseVazia();
        this.caminhos = {};
      }
      if (!carregou && legado) await this.converter(legado);
      await this.abrirAtividade();
      // O que mudou com o app fechado entra no histórico agora, do agente se ele escreveu nesse meio tempo.
      // shortcut: uma edição sua no Obsidian junto com escritas do agente, com o app fechado, fica toda como do agente; separar por arquivo quando o MCP disser quais tocou.
      await this.chegou(await this.lerPastaAgora(true), await this.lerAtividade(), true);
      // Cria o que ainda não tem lugar no disco (a Entrada, Projetos, entidades sem caminho no registro).
      await this.gravarPasta(this.base, this.base);
      await this.gravarRegistro();
      if (vigiar) await this.vigiar();
      return this.base;
    });
  }

  async fechar(): Promise<void> {
    this.vigiando = false;
    this.vigia?.close();
    this.vigia = null;
    clearTimeout(this.espera);
    clearTimeout(this.retentativa);
    clearInterval(this.conferencia);
    this.conferencia = undefined;
    // O que ainda esperava a linha do agente vai para o histórico antes de fechar.
    await this.emFila(async () => { await this.atribuir(await this.lerAtividade()); });
  }

  atual(): Base { return this.base; }
  caminhoDe(id: string): string | undefined { const c = this.caminhos[id]; return c === undefined ? undefined : this.abs(c); }
  // O id da entidade num caminho relativo à pasta, como o motor do MCP escreve (com /); maiúsculas não contam, como no Windows.
  idDoCaminho(rel: string): string | undefined {
    const n = (c: string): string => c.replaceAll('\\', '/').toLowerCase(), alvo = n(rel);
    return Object.keys(this.caminhos).find(id => n(this.caminhos[id] ?? '') === alvo);
  }

  // Lê a pasta e aplica o que mudou por fora. Devolve se a base mudou.
  lerPasta(): Promise<boolean> { return this.emFila(async () => (await this.sincronizarAgora()).mudou); }

  // Sincroniza mudanças externas (notas, pastas, .bedrock/entidades.json, a atividade do agente ou troca da pasta raiz) e avisa a interface.
  sincronizar(): Promise<boolean> {
    return this.emFila(async () => {
      const { mudou, chegou } = await this.sincronizarAgora();
      if (mudou || chegou) this.aoMudar(this.base, chegou ?? undefined);
      return mudou;
    });
  }

  // ---------- atividade do agente ----------

  private get lidaEm(): string { return join(this.interna, 'atividade.lida'); }

  // Na primeira abertura, o que já estava em atividade.jsonl é passado: começa do fim.
  private async abrirAtividade(): Promise<void> {
    const lida = (await readFile(this.lidaEm, 'utf8').catch(() => '')).trim();
    if (/^\d+$/.test(lida)) { this.atividadeLida = Number(lida); return; }
    this.atividadeLida = (await stat(this.atividade).catch(() => null))?.size ?? 0;
    await writeFile(this.lidaEm, String(this.atividadeLida), 'utf8');
  }

  // As linhas inteiras que o MCP acrescentou desde a última leitura.
  private async lerAtividade(): Promise<LinhaAtividade[]> {
    const info = await stat(this.atividade).catch(() => null);
    if (!info || info.size === this.atividadeLida) return [];
    // O arquivo encolheu (foi trocado ou apagado e recriado): lê de novo do começo.
    if (info.size < this.atividadeLida) this.atividadeLida = 0;
    const fh = await open(this.atividade, 'r');
    let bytes: Buffer;
    try {
      const { buffer, bytesRead } = await fh.read({ buffer: Buffer.alloc(info.size - this.atividadeLida), position: this.atividadeLida });
      bytes = buffer.subarray(0, bytesRead);
    } finally { await fh.close(); }
    // Uma linha pela metade (o MCP no meio da escrita) fica para a próxima leitura.
    const fim = bytes.lastIndexOf(0x0a) + 1;
    if (!fim) return [];
    this.atividadeLida += fim;
    await writeFile(this.lidaEm, String(this.atividadeLida), 'utf8');
    return lerLinhas(bytes.subarray(0, fim).toString('utf8'));
  }

  // Junta o que a pasta trocou ao que espera dono. Com linhas do agente na mesma leitura, é dele; sem elas, espera PRAZO_AGENTE_MS.
  // `agora` (e os testes, sem vigia) não esperam.
  // shortcut: uma edição sua no Obsidian dentro do prazo de uma escrita do agente fica como dele; separar quando o MCP disser quais arquivos tocou.
  private async chegou(troca: Troca | null, linhas: LinhaAtividade[], agora = false): Promise<Chegou | null> {
    if (troca && Object.keys(troca.depois).length) {
      const p = (this.pendente ??= { quando: new Date().toISOString(), antes: {}, depois: {} });
      for (const [id, e] of Object.entries(troca.antes)) if (!(id in p.antes)) p.antes[id] = e;
      Object.assign(p.depois, troca.depois);
    }
    if (linhas.length || agora || !this.vigiando) return this.atribuir(linhas);
    if (this.pendente && !this.prazo) {
      this.prazo = setTimeout(() => {
        this.prazo = undefined;
        this.emFila(async () => { const c = await this.atribuir(await this.lerAtividade()); if (c) this.aoMudar(this.base, c); })
          .catch((e: unknown) => console.error('Bedrock: não consegui guardar o que mudou na pasta', e));
      }, PRAZO_AGENTE_MS);
      this.prazo.unref?.();
    }
    return null;
  }

  // Grava no histórico o que esperava dono (e as linhas do agente, se vieram) e diz à interface o que chegou e de quem.
  private async atribuir(linhas: LinhaAtividade[]): Promise<Chegou | null> {
    clearTimeout(this.prazo);
    this.prazo = undefined;
    const p = this.pendente;
    this.pendente = null;
    if (!p && !linhas.length) return null;
    const origem = linhas.length ? 'agente' : 'pasta';
    await appendFile(this.historico, JSON.stringify({
      quando: p?.quando ?? new Date().toISOString(),
      rotulo: linhas.length ? rotuloDasLinhas(linhas) : rotuloPasta(),
      antes: p?.antes ?? {},
      depois: p?.depois ?? {},
      quem: origem,
      ...(linhas.length ? { atividade: linhas } : {})
    }) + '\n', 'utf8');
    const ids = new Set(Object.keys(p?.depois ?? {}));
    for (const l of linhas) if (l.entidade && this.base.entidades[l.entidade]) ids.add(l.entidade);
    return { ids: [...ids], origem, linhas };
  }

  // ---------- registro ----------

  private async marcarRegistroVisto(): Promise<void> {
    const info = await stat(this.registro).catch(() => null);
    this.registroVisto = info ? { mtimeMs: info.mtimeMs, size: info.size } : null;
  }

  private async registroMudouPorFora(): Promise<boolean> {
    const info = await stat(this.registro).catch(() => null);
    if (!info) return false;
    return !this.registroVisto || info.mtimeMs !== this.registroVisto.mtimeMs || info.size !== this.registroVisto.size;
  }

  private async carregarRegistro(): Promise<void> {
    const r = Registro.parse(JSON.parse(await lerTextoSeguro(this.registro)));
    const entidades: Record<string, Entidade> = {};
    const caminhos: Caminhos = {};
    for (const [id, g] of Object.entries(r.entidades)) {
      const { caminho, ...e } = g;
      entidades[id] = e;
      if (caminho !== undefined) caminhos[id] = caminho;
    }
    const fontes: Record<string, Fonte> = {};
    for (const nome of await readdir(this.pastaFontes).catch(() => [] as string[])) {
      if (!nome.endsWith('.json')) continue;
      try { const f = Fonte.parse(JSON.parse(await lerTextoSeguro(join(this.pastaFontes, nome)))); fontes[f.id] = f; } catch { /* fonte ilegível fica fora */ }
    }
    this.base = comEntrada({ versao: 1, raizFrentes: r.raizFrentes, raizProjetos: r.raizProjetos, entidades, fontes });
    this.caminhos = caminhos;
    await this.marcarRegistroVisto();
  }

  private async gravarRegistro(): Promise<void> {
    const entidades: Registro['entidades'] = {};
    for (const [id, e] of Object.entries(this.base.entidades)) {
      const { conteudo: _c, ...resto } = e;
      const caminho = this.caminhos[id];
      entidades[id] = caminho === undefined ? resto : { ...resto, caminho };
    }
    const r: Registro = { versao: 1, raizFrentes: this.base.raizFrentes, raizProjetos: this.base.raizProjetos, entidades };
    await gravarAtomico(this.registro, JSON.stringify(r, null, 1));
    await this.marcarRegistroVisto();
  }

  // O que você fez pela interface. `entidade` marca um passo que não muda a entidade (uma fonte lida, por exemplo) mas entra no histórico dela.
  private async registrar(rotulo: string, antes: unknown, depois: unknown, entidade?: string): Promise<void> {
    await appendFile(this.historico, JSON.stringify({ quando: new Date().toISOString(), rotulo, antes, depois, quem: 'voce', ...(entidade ? { entidade } : {}) }) + '\n', 'utf8');
  }

  // ---------- disco -> base ----------

  private async lerArquivo(rel: string, info: { mtimeMs: number; size: number }): Promise<{ id?: string | undefined; conteudo: string }> {
    const lido = separarId(await lerTextoSeguro(this.abs(rel)));
    this.vistos.set(rel, { mtimeMs: info.mtimeMs, size: info.size, id: lido.id });
    return lido;
  }

  private async varredura(): Promise<Varredura> {
    const pastas: string[] = [];
    const arquivos: (ArquivoVisto & { mtimeMs: number; size: number })[] = [];
    const andar = async (dir: string): Promise<void> => {
      let itens;
      try { itens = await readdir(dir ? this.abs(dir) : this.raiz, { withFileTypes: true }); } catch { return; }
      for (const it of itens) {
        if (it.name.startsWith('.') || IGNORAR.has(it.name)) continue;
        const rel = dir ? dir + '/' + it.name : it.name;
        if (it.isDirectory()) { pastas.push(rel); await andar(rel); continue; }
        if (!it.isFile() || !/\.md$/i.test(it.name) || arquivos.length >= MAX_ARQUIVOS) continue;
        const info = await stat(this.abs(rel)).catch(() => null);
        if (!info || info.size > MAX_BYTES_NOTA) continue;
        const visto = this.vistos.get(rel);
        const igual = visto && visto.mtimeMs === info.mtimeMs && visto.size === info.size;
        arquivos.push({
          caminho: rel, mtimeMs: info.mtimeMs, size: info.size,
          ...(igual ? { id: visto.id } : await this.lerArquivo(rel, info)),
          mudouEm: info.mtime.toISOString(), criadoEm: info.birthtime.toISOString()
        });
      }
    };
    await andar('');
    const vivos = new Set(arquivos.map(a => a.caminho));
    for (const k of this.vistos.keys()) if (!vivos.has(k)) this.vistos.delete(k);
    // Quem não foi lido mas pode virar nota nova (sem id, id repetido ou desconhecido) precisa do texto.
    const quantos = new Map<string, number>();
    for (const a of arquivos) if (a.id) quantos.set(a.id, (quantos.get(a.id) ?? 0) + 1);
    for (const a of arquivos) {
      if (a.conteudo !== undefined) continue;
      const e = a.id ? this.base.entidades[a.id] : undefined;
      if (!a.id || !e || !ehArquivo(e) || (quantos.get(a.id) ?? 0) > 1) Object.assign(a, await this.lerArquivo(a.caminho, a));
    }
    return { pastas, arquivos };
  }

  // Aplica o que a pasta tem de diferente da base e devolve a troca (null se nada mudou). Quem registra é chegou().
  private async lerPastaAgora(hidratar = false): Promise<Troca | null> {
    this.sujo = false;
    const v = await this.varredura();
    const r = reconciliar(this.base, this.caminhos, v, { hidratar });
    if (r.hidratada) this.base = r.hidratada;
    // Nota nova (ou cópia) ganha o id no frontmatter; o texto que está no disco é o que fica.
    for (const { caminho, id } of r.ids) {
      const abs = this.abs(caminho);
      const { conteudo } = separarId(await readFile(abs, 'utf8'));
      await gravarAtomico(abs, comId(conteudo, id));
      const info = await stat(abs);
      this.vistos.set(caminho, { mtimeMs: info.mtimeMs, size: info.size, id });
    }
    const caminhosMudaram = JSON.stringify(Object.entries(r.caminhos).sort()) !== JSON.stringify(Object.entries(this.caminhos).sort());
    this.caminhos = r.caminhos;
    if (!Object.keys(r.entidades).length && !r.raizFrentes && !r.raizProjetos) {
      if (caminhosMudaram) await this.gravarRegistro();
      return null;
    }
    let m: Mudanca;
    try {
      m = Mudanca.parse({ entidades: r.entidades, raizFrentes: r.raizFrentes, raizProjetos: r.raizProjetos, rotulo: rotuloPasta() });
    } catch (e) {
      console.error('Bedrock: a pasta mudou de um jeito que a base não aceita', e);
      return null;
    }
    const { base, inverso } = aplicar(this.base, m);
    const erro = conferir(base);
    if (erro) { console.error('Bedrock: a mudança da pasta quebraria a árvore: ' + erro); return null; }
    this.base = base;
    await this.gravarRegistro();
    return { antes: inverso.entidades, depois: m.entidades };
  }

  private async sincronizarAgora(): Promise<{ mudou: boolean; chegou: Chegou | null }> {
    const nada = { mudou: false, chegou: null };
    await this.garantirVigia();
    try {
      let troca: Troca | null = null, mudou = false;
      if (await this.registroMudouPorFora()) {
        try {
          await this.carregarRegistro();
          this.vistos.clear();
          troca = await this.lerPastaAgora(true);
          mudou = true;
        } catch (e) {
          // Outro processo pode estar no meio da gravação de entidades.json: tenta de novo em seguida.
          if (ehTrava(e) || e instanceof SyntaxError) {
            this.sujo = true;
            this.agendarRetentativa();
            return nada;
          }
          console.error('Bedrock: não consegui recarregar .bedrock/entidades.json', e);
        }
      }
      if (!mudou) { troca = await this.lerPastaAgora(); mudou = troca !== null; }
      return { mudou, chegou: await this.chegou(troca, await this.lerAtividade()) };
    } catch (e) {
      if (ehTrava(e) || ehFaltando(e)) {
        this.sujo = true;
        this.agendarRetentativa();
        return nada;
      }
      throw e;
    }
  }

  private agendarSincronizacao(atraso = ESPERA_VIGIA_MS): void {
    this.sujo = true;
    clearTimeout(this.espera);
    this.espera = setTimeout(() => {
      this.emFila(async () => {
        if (!this.sujo) return;
        const { mudou, chegou } = await this.sincronizarAgora();
        if (mudou || chegou) this.aoMudar(this.base, chegou ?? undefined);
      })
        .catch((e: unknown) => console.error('Bedrock: não consegui ler a pasta', e));
    }, atraso);
  }

  private agendarRetentativa(): void {
    if (!this.vigiando) return;
    clearTimeout(this.retentativa);
    this.retentativa = setTimeout(() => { this.agendarSincronizacao(0); }, 400);
  }

  private async ligarVigia(): Promise<void> {
    this.vigia?.close();
    this.vigia = null;
    const info = await stat(this.raiz).catch(() => null);
    if (!info) return;
    this.raizVisto = { ino: info.ino, birthtimeMs: info.birthtimeMs };
    try {
      this.vigia = watch(this.raiz, { recursive: true }, (_t, nome) => {
        // Ignora arquivos escondidos e temporários, exceto o que agentes e migrações gravam em .bedrock:
        // entidades.json, atividade.jsonl (uma linha por escrita do MCP) e estado/.
        if (typeof nome === 'string') {
          const [raiz, a, b, ...resto] = nome.split(/[\\/]/);
          const deFora = raiz === '.bedrock' && !resto.length && (b === undefined ? a === 'entidades.json' || a === 'atividade.jsonl' : a === 'estado' && !b.startsWith('.'));
          if (!deFora && [raiz, a, b, ...resto].some(p => p?.startsWith('.'))) return;
        }
        this.agendarSincronizacao();
      });
      this.vigia.on('error', e => {
        console.error('Bedrock: parei de vigiar a pasta, tentando religar', e);
        this.vigia?.close();
        this.vigia = null;
        this.agendarRetentativa();
      });
    } catch (e) { console.error('Bedrock: não consegui vigiar a pasta', e); }
  }

  // Se a pasta raiz foi substituída no disco ou o vigia caiu (comum no Windows em trocas de pasta), religa sozinho.
  private async garantirVigia(): Promise<void> {
    if (!this.vigiando) return;
    const info = await stat(this.raiz).catch(() => null);
    if (!info) return;
    const trocou = !this.raizVisto || info.ino !== this.raizVisto.ino || info.birthtimeMs !== this.raizVisto.birthtimeMs;
    if (!this.vigia || trocou) await this.ligarVigia();
  }

  private async vigiar(): Promise<void> {
    this.vigiando = true;
    await this.ligarVigia();
    // Rede de segurança leve: recupera eventos perdidos do ReadDirectoryChangesW ou troca da pasta inteira sem reiniciar o app.
    clearInterval(this.conferencia);
    this.conferencia = setInterval(() => {
      void this.sincronizar().catch((e: unknown) => console.error('Bedrock: erro na conferência da pasta', e));
    }, INTERVALO_CONFERENCIA_MS);
    this.conferencia.unref?.();
  }

  // ---------- base -> disco ----------

  // Um nome livre para `quer`; `tem` é onde a própria entidade está (renomear só de caixa não é colisão).
  // Sem `tem` (entidade nova), um .md com o mesmo id ou uma pasta que nenhuma entidade ocupa é dela: uma gravação que caiu no meio.
  // `donos`: o caminho (em minúsculas) de cada entidade, para não tomar o lugar de outra que ainda vai se mover.
  private async livre(quer: string, tem: string | undefined, id: string, arquivo: boolean, donos: Map<string, string>): Promise<string> {
    const ocupado = async (rel: string): Promise<boolean> => {
      if (tem !== undefined && igualSemCaixa(rel, tem)) return false;
      const dono = donos.get(rel.toLowerCase());
      if (dono !== undefined && dono !== id) return true;
      if (!(await existe(this.abs(rel)))) return false;
      if (tem !== undefined) return true;
      if (!arquivo) return !(await stat(this.abs(rel))).isDirectory();
      try { return separarId(await readFile(this.abs(rel), 'utf8')).id !== id; } catch { return true; }
    };
    let nome = quer;
    for (let n = 2; await ocupado(nome); n++) nome = (pai(quer) ? pai(quer) + '/' : '') + comSufixo(nomeDe(quer), n, arquivo);
    return nome;
  }

  private async escreverNota(rel: string, e: Entidade): Promise<void> {
    const abs = this.abs(rel);
    await gravarAtomico(abs, comId(e.conteudo ?? '', e.id));
    const info = await stat(abs);
    this.vistos.set(rel, { mtimeMs: info.mtimeMs, size: info.size, id: e.id });
  }

  // Uma pasta mudou de lugar: o que estava dentro mudou junto.
  private mudouDeLugar(c: Caminhos, de: string, para: string): void {
    for (const [id, v] of Object.entries(c)) if (v === de || v.startsWith(de + '/')) c[id] = para + v.slice(de.length);
    // Cópia: a volta acrescenta chaves ao mapa.
    for (const [k, v] of Array.from(this.vistos)) if (k === de || k.startsWith(de + '/')) { this.vistos.delete(k); this.vistos.set(para + k.slice(de.length), v); }
  }

  // Apagar pelo app não apaga do disco: vai para .bedrock/lixeira, de onde dá para tirar à mão.
  private async paraLixeira(rel: string): Promise<void> {
    const abs = this.abs(rel);
    if (!(await existe(abs))) return;
    await mkdir(this.lixeira, { recursive: true });
    const marca = new Date().toISOString().replace(/[:.]/g, '-');
    let destino = join(this.lixeira, marca + ' ' + nomeDe(rel));
    for (let n = 2; await existe(destino); n++) destino = join(this.lixeira, marca + ' ' + n + ' ' + nomeDe(rel));
    await renomear(abs, destino);
    for (const k of this.vistos.keys()) if (k === rel || k.startsWith(rel + '/')) this.vistos.delete(k);
  }

  // Leva a pasta de `antes` para `depois`: move e renomeia, cria, reescreve o texto que mudou e manda para a lixeira o que saiu.
  // O disco vem antes do registro: se o app cair no meio, a próxima leitura acha cada nota pelo id.
  private async gravarPasta(antes: Base, depois: Base): Promise<void> {
    const quer = layout(depois, this.caminhos);
    const c: Caminhos = { ...this.caminhos };
    const donos = new Map<string, string>();
    const refazerDonos = (): void => { donos.clear(); for (const [k, v] of Object.entries(c)) donos.set(v.toLowerCase(), k); };
    refazerDonos();
    const ordem = Object.keys(quer).sort((x, y) => profundidade(quer[x] as string) - profundidade(quer[y] as string) || Number(ehArquivo(depois.entidades[x] as Entidade)) - Number(ehArquivo(depois.entidades[y] as Entidade)));
    try {
      for (const id of ordem) {
        const e = depois.entidades[id] as Entidade, alvo = quer[id] as string, arquivo = ehArquivo(e);
        const textoMudou = arquivo && antes.entidades[id]?.conteudo !== e.conteudo;
        const tem = c[id];
        if (tem !== undefined && (await existe(this.abs(tem)))) {
          let fim = tem;
          if (tem !== alvo) {
            fim = await this.livre(alvo, tem, id, arquivo, donos);
            if (fim !== tem) {
              await mkdir(this.abs(pai(fim)), { recursive: true });
              await renomear(this.abs(tem), this.abs(fim));
              this.mudouDeLugar(c, tem, fim);
              refazerDonos();
            }
          }
          if (textoMudou) await this.escreverNota(fim, e);
        } else if (tem === undefined || !arquivo || textoMudou) {
          // Nova, ou sumiu do disco: pasta volta vazia; nota volta só se o texto mudou (apagar por fora ganha de uma gravação sem mudança).
          const fim = tem !== undefined && !arquivo && igualSemCaixa(tem, alvo) ? tem : await this.livre(alvo, undefined, id, arquivo, donos);
          if (arquivo) await this.escreverNota(fim, e); else await mkdir(this.abs(fim), { recursive: true });
          if (tem !== undefined) donos.delete(tem.toLowerCase());
          c[id] = fim;
          donos.set(fim.toLowerCase(), id);
        }
      }
      for (const id of Object.keys(antes.entidades)) {
        if (depois.entidades[id]) continue;
        const cam = c[id];
        delete c[id];
        if (cam !== undefined && id !== 'entrada') await this.paraLixeira(cam);
      }
      await mkdir(this.abs(PROJETOS), { recursive: true });
    } catch (e) {
      // O que já mudou no disco volta pela próxima leitura (as notas pelo id).
      this.sujo = true;
      throw e;
    } finally {
      this.caminhos = c;
    }
  }

  // Renomear uma nota pela interface renomeia o arquivo: o nome segue o título, menos quando a nota nunca teve nome próprio.
  private comNomes(m: Mudanca): Mudanca {
    const entidades: Mudanca['entidades'] = {};
    for (const [id, e] of Object.entries(m.entidades)) {
      const velha = this.base.entidades[id];
      entidades[id] = e && velha && ehArquivo(e) && e.arquivo && velha.titulo !== e.titulo && e.arquivo === velha.arquivo ? { ...e, arquivo: slug(e.titulo) + '.md' } : e;
    }
    return { ...m, entidades };
  }

  private async aplicarEGravar(m: Mudanca, rotulo: string): Promise<{ base: Base; inverso: Mudanca }> {
    if (this.sujo) await this.chegou(await this.lerPastaAgora(), []);
    const r = aplicar(this.base, m);
    const erro = conferir(r.base);
    if (erro) throw new Error(rotulo + erro);
    await this.gravarPasta(this.base, r.base);
    this.base = r.base;
    await this.gravarRegistro();
    await this.registrar(m.rotulo, r.inverso.entidades, m.entidades);
    return r;
  }

  mudar(entrada: MudancaEntrada): Promise<{ base: Base; desfazer: string }> {
    const m = Mudanca.parse(entrada);
    return this.emFila(async () => {
      const { base, inverso } = await this.aplicarEGravar(this.comNomes(m), '');
      const token = randomUUID();
      this.desfazeres.set(token, inverso);
      if (this.desfazeres.size > 100) this.desfazeres.delete(this.desfazeres.keys().next().value as string);
      return { base, desfazer: token };
    });
  }

  desfazer(token: string): Promise<Base> {
    return this.emFila(async () => {
      const inv = this.desfazeres.get(token);
      if (!inv) throw new Error(tm().armazem.naoDesfaz);
      this.desfazeres.delete(token);
      return (await this.aplicarEGravar(inv, tm().armazem.desfazerQuebra)).base;
    });
  }

  trocarTudo(b: Base, rotulo: string): Promise<Base> {
    return this.emFila(async () => {
      const nova = comEntrada(Base.parse(b));
      const erro = conferir(nova);
      if (erro) throw new Error(erro);
      await this.gravarPasta(this.base, nova);
      this.base = nova;
      this.desfazeres.clear();
      await this.gravarRegistro();
      await this.registrar(rotulo, null, { entidades: Object.keys(nova.entidades).length });
      return nova;
    });
  }

  // ---------- fontes ----------

  guardarFonte(f: Fonte): Promise<Base> {
    return this.emFila(async () => {
      const antes = this.base.fontes[f.id]?.estado;
      this.base = { ...this.base, fontes: { ...this.base.fontes, [f.id]: f } };
      // O andamento da leitura fica só na memória; o disco guarda o resultado.
      if (f.estado !== 'lendo') await gravarAtomico(join(this.pastaFontes, f.hash + '.json'), JSON.stringify(f));
      if (f.estado !== 'lendo' && f.estado !== antes && f.entidade) {
        await this.registrar(fmt(f.estado === 'pronta' ? tm().armazem.leuFonte : tm().armazem.naoLeuFonte, { nome: f.nome }), null, { fonte: f.id }, f.entidade);
      }
      return this.base;
    });
  }

  tirarFonte(id: string): Promise<Base> {
    return this.emFila(async () => {
      const { [id]: saiu, ...fontes } = this.base.fontes;
      if (!saiu) return this.base;
      this.base = { ...this.base, fontes };
      // O arquivo original (<hash>.gz) fica; sai só o registro da fonte.
      await rm(join(this.pastaFontes, saiu.hash + '.json'), { force: true });
      await this.registrar(fmt(tm().armazem.tirouFonte, { nome: saiu.nome }), { fonte: id }, null, saiu.entidade);
      return this.base;
    });
  }

  // ---------- a base antiga ----------

  // base.json (e historico, avisos e fontes) do userData viram a pasta. O original fica, renomeado, como cópia.
  private async converter(legado: string): Promise<void> {
    const arq = join(legado, 'base.json');
    let b: Base;
    try { b = comEntrada(Base.parse(JSON.parse(await readFile(arq, 'utf8')))); } catch { return; }
    const copiar = async (de: string, para: string): Promise<void> => {
      if (await existe(para)) return;
      await mkdir(dirname(para), { recursive: true });
      await copyFile(de, para).catch((e: unknown) => { if (!ehFaltando(e)) throw e; });
    };
    await copiar(join(legado, 'historico.jsonl'), this.historico);
    await copiar(join(legado, 'avisos.json'), join(this.interna, 'avisos.json'));
    for (const f of Object.values(b.fontes)) {
      await copiar(join(legado, 'fontes', f.hash + '.gz'), join(this.pastaFontes, f.hash + '.gz'));
      // Uma leitura que o app largou no meio não volta como "lendo" para sempre.
      const fonte: Fonte = f.estado === 'lendo' ? { ...f, estado: 'falhou', erro: tm().armazem.leituraParou } : f;
      await gravarAtomico(join(this.pastaFontes, f.hash + '.json'), JSON.stringify(fonte));
      b = { ...b, fontes: { ...b.fontes, [f.id]: fonte } };
    }
    this.caminhos = {};
    await this.gravarPasta(baseVazia(), b);
    this.base = b;
    await this.gravarRegistro();
    await this.registrar(fmt(tm().armazem.passouBase, { pasta: this.raiz }), null, { entidades: Object.keys(b.entidades).length });
    await rename(arq, join(legado, 'base.convertida-' + new Date().toISOString().slice(0, 10) + '.json'));
  }
}
