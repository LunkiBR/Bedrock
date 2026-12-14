// Migração guiada do Obsidian (design/taxonomia-e-migracao-universal.md, Marcha 2).
// O Bedrock faz a parte mecânica sem IA (raio-X e cópia, a origem nunca é escrita);
// o julgamento (frentes, consolidação, o que fica) é do agente da própria pessoa, pelo ROTEIRO, com as ferramentas de escrita do MCP.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { homedir, platform } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectarSegredo } from './motor.mjs';

const __dir = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(__dir, '..', 'app', 'scripts', 'migrar-obsidian.mjs');
const MAX_ARQUIVOS = 20_000;
const MAX_BYTES = 2_000_000;
const DIA = 86_400_000;
const ESTRUTURAIS = /^(index|indice|moc|home|readme|agents|claude|estado atual|capturas|registro decisoes)$/;

const dentro = (filho, pai) => { const r = relative(pai, filho); return r === '' || (!r.startsWith('..') && !/^[a-z]:/i.test(r)); };

export async function validarOrigem(origem, base) {
  const o = resolve(String(origem || '').replace(/^~(?=$|[\\/])/, homedir()));
  const info = await stat(o).catch(() => null);
  if (!info?.isDirectory()) throw new Error(`Pasta não encontrada: ${o}. Passe o caminho completo do vault do Obsidian.`);
  if (dentro(o, base) || dentro(base, o)) throw new Error('A pasta do vault e a base do Bedrock não podem estar uma dentro da outra.');
  return o;
}

// Os vaults que o próprio Obsidian conhece (o registro dele, o mesmo da tela "Abrir outro vault"), mais recentes primeiro.
export function vaultsDoObsidian() {
  const cfg = platform() === 'win32' ? join(process.env.APPDATA || join(homedir(), 'AppData', 'Roaming'), 'obsidian', 'obsidian.json')
    : platform() === 'darwin' ? join(homedir(), 'Library', 'Application Support', 'obsidian', 'obsidian.json')
      : join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'obsidian', 'obsidian.json');
  try {
    const v = Object.values(JSON.parse(readFileSync(cfg, 'utf8')).vaults ?? {});
    return v.filter(x => x?.path && existsSync(x.path)).sort((a, b) => (b.ts ?? 0) - (a.ts ?? 0)).map(x => x.path);
  } catch { return []; }
}

// Vaults dentro de uma pasta (até 2 níveis), para quem aponta "Documentos" em vez do vault.
export async function vaultsDentro(pasta) {
  if (existsSync(join(pasta, '.obsidian'))) return [];
  const achados = [];
  for (const a of await readdir(pasta, { withFileTypes: true }).catch(() => [])) {
    if (!a.isDirectory() || a.name.startsWith('.')) continue;
    const p1 = join(pasta, a.name);
    if (existsSync(join(p1, '.obsidian'))) { achados.push(p1); continue; }
    for (const b of await readdir(p1, { withFileTypes: true }).catch(() => []))
      if (b.isDirectory() && !b.name.startsWith('.') && existsSync(join(p1, b.name, '.obsidian'))) achados.push(join(p1, b.name));
  }
  return achados;
}

const slugNome = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const lerJson = f => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };

// A pasta de cada vault na base: o nome do vault, sem tomar o lugar de uma frente que já existe nem de outro vault.
// O mesmo vault volta sempre para a mesma pasta (o manifesto guarda a origem).
export function prefixoDoVault(origem, base) {
  const dirMan = join(base, '.bedrock', 'migracao');
  const doMan = readdirSyncSeguro(dirMan).map(f => lerJson(join(dirMan, f))).find(m => m?.origem && resolve(m.origem).toLowerCase() === resolve(origem).toLowerCase() && m.prefixo);
  if (doMan) return doMan.prefixo;
  const ids = Object.keys(lerJson(join(base, '.bedrock', 'entidades.json'))?.entidades ?? {});
  const livre = nome => {
    const sl = slugNome(nome);
    return sl && !/^(projetos?|entrada|inbox|\+inbox)$/i.test(nome) && !existsSync(join(base, nome)) && !ids.some(i => i === sl || i.startsWith(sl + '/'));
  };
  const nome = basename(origem).replace(/[<>:"/\\|?*]/g, '').trim() || 'Vault';
  for (const c of [nome, `${nome} (Obsidian)`, ...Array.from({ length: 50 }, (_, i) => `${nome} (Obsidian ${i + 2})`)]) if (livre(c)) return c;
  throw new Error('Não achei um nome livre para a pasta deste vault na base.');
}

function readdirSyncSeguro(d) { try { return readdirSync(d).filter(f => f.endsWith('.json')); } catch { return []; } }

// Título comparável: sem acentos, números, datas, "cópia" e afins, para achar notas repetidas.
export function chaveTitulo(nome) {
  return nome.replace(/\.md$/i, '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/\b(copia|copy|untitled|sem titulo|novo|nova|rascunho|draft|final|v\d+)\b/g, ' ')
    .replace(/[\d_\-().[\]]+/g, ' ').replace(/\s+/g, ' ').trim();
}

// Etapa 0: o retrato do vault sem LLM, para a entrevista e o plano de lotes.
export async function raioX(origem) {
  const agora = Date.now();
  const notas = [], anexos = new Map(), ocultos = [];
  let pastas = 0, prof = 0, cortado = false;
  async function andar(abs, rel, nivel) {
    for (const it of await readdir(abs, { withFileTypes: true }).catch(() => [])) {
      const r = rel ? `${rel}/${it.name}` : it.name;
      if (it.name.startsWith('.') || it.name === 'node_modules') { if (!rel) ocultos.push(it.name); continue; }
      if (it.isDirectory()) { pastas++; prof = Math.max(prof, nivel + 1); await andar(join(abs, it.name), r, nivel + 1); continue; }
      if (!it.isFile()) continue;
      if (!/\.md$/i.test(it.name)) { const ext = (/\.([^.]+)$/.exec(it.name)?.[1] ?? 'sem extensão').toLowerCase(); anexos.set(ext, (anexos.get(ext) ?? 0) + 1); continue; }
      if (notas.length >= MAX_ARQUIVOS) { cortado = true; continue; }
      const info = await stat(join(abs, it.name));
      const texto = info.size <= MAX_BYTES ? await readFile(join(abs, it.name), 'utf8') : '';
      notas.push({
        rel: r, bytes: info.size, dias: Math.floor((agora - info.mtimeMs) / DIA),
        fm: /^---\r?\n[\s\S]*?\r?\n---/.test(texto), links: (texto.match(/\[\[[^\]]+\]\]/g) ?? []).length,
        segredo: detectarSegredo(texto), vazia: texto.replace(/^---[\s\S]*?---/, '').replace(/[#\s]/g, '').length < 40,
      });
    }
  }
  await andar(origem, '', 0);

  const porPasta = new Map();
  for (const n of notas) {
    const p = n.rel.includes('/') ? n.rel.split('/')[0] : '(raiz)';
    const g = porPasta.get(p) ?? { pasta: p, notas: 0, ativas: 0, paradas: 0, ultimaHa: Infinity, subpastas: new Set() };
    g.notas++; if (n.dias <= 90) g.ativas++; if (n.dias > 180) g.paradas++;
    g.ultimaHa = Math.min(g.ultimaHa, n.dias);
    const partes = n.rel.split('/'); if (partes.length > 2) g.subpastas.add(partes[1]);
    porPasta.set(p, g);
  }
  // Arquivos de controle (INDEX, ESTADO-ATUAL, capturas, README) se repetem por desenho: contam como índices, não como duplicatas.
  const grupos = new Map();
  for (const n of notas) {
    const k = chaveTitulo(n.rel.split('/').at(-1));
    if (k.length >= 3 && !ESTRUTURAIS.test(k)) grupos.set(k, [...(grupos.get(k) ?? []), n.rel]);
  }
  const repetidas = [...grupos.entries()].filter(([, v]) => v.length > 1).sort((a, b) => b[1].length - a[1].length);
  const pct = x => notas.length ? Math.round((100 * x) / notas.length) : 0;
  return {
    origem, notas: notas.length, pastas, profundidade: prof, cortado, ocultos,
    anexos: Object.fromEntries([...anexos].sort((a, b) => b[1] - a[1])),
    ativas90d: notas.filter(n => n.dias <= 90).length, paradas180d: notas.filter(n => n.dias > 180).length,
    comFrontmatter: pct(notas.filter(n => n.fm).length), semLinks: pct(notas.filter(n => !n.links).length),
    vazias: notas.filter(n => n.vazia).map(n => n.rel),
    indices: notas.filter(n => ESTRUTURAIS.test(chaveTitulo(n.rel.split('/').at(-1)))).map(n => n.rel),
    porPasta: [...porPasta.values()].sort((a, b) => b.notas - a.notas).map(g => ({ ...g, subpastas: g.subpastas.size })),
    repetidas: repetidas.map(([chave, arquivos]) => ({ chave, arquivos })),
    segredos: notas.filter(n => n.segredo).map(n => ({ arquivo: n.rel, tipo: n.segredo })),
  };
}

const lista = (xs, max, fmt = x => x) => xs.slice(0, max).map(fmt).join('\n') + (xs.length > max ? `\n  ... e mais ${xs.length - max}` : '');

export function textoRaioX(r) {
  const anexos = Object.entries(r.anexos);
  return [
    `Raio-X de ${r.origem} (nada foi lido por IA nem alterado)`,
    `${r.notas} notas em ${r.pastas} pastas, até ${r.profundidade} níveis${r.cortado ? `; passou do limite de ${MAX_ARQUIVOS}, o resto ficou fora da conta` : ''}.`,
    `Atividade: ${r.ativas90d} mexidas nos últimos 90 dias, ${r.paradas180d} paradas há mais de 6 meses.`,
    `Estrutura: ${r.comFrontmatter}% com frontmatter, ${r.semLinks}% sem nenhum [[link]], ${r.vazias.length} vazias ou quase, ${r.indices.length} arquivos de controle (INDEX, MOC, ESTADO-ATUAL, capturas, README).`,
    anexos.length ? `Anexos (não viram nota; ficam no vault): ${anexos.map(([e, n]) => `${n} .${e}`).join(', ')}.` : 'Sem anexos.',
    '',
    'Pastas do primeiro nível (notas | ativas 90d | paradas 6m+ | última mudança):',
    lista(r.porPasta, 15, g => `  ${g.pasta}: ${g.notas} | ${g.ativas} | ${g.paradas} | há ${g.ultimaHa} dias${g.subpastas ? ` | ${g.subpastas} subpastas` : ''}`),
    '',
    r.repetidas.length ? `Títulos repetidos (candidatos a consolidar), ${r.repetidas.length} grupos:\n${lista(r.repetidas, 10, g => `  "${g.chave}" (${g.arquivos.length}): ${g.arquivos.slice(0, 4).join(', ')}${g.arquivos.length > 4 ? ', ...' : ''}`)}` : 'Nenhum título repetido.',
    r.vazias.length ? `Vazias ou quase (candidatas a ficar fora):\n${lista(r.vazias, 8, v => `  ${v}`)}` : '',
    r.segredos.length ? `ATENÇÃO, possíveis segredos (a importação troca por [segredo removido]; avise a pessoa para trocar a senha/chave):\n${lista(r.segredos, 10, s => `  ${s.arquivo}: ${s.tipo}`)}` : 'Nenhum segredo detectado.',
  ].filter(l => l !== '').join('\n');
}

// Etapa 2: a cópia determinística (app/src/migracao), em ensaio ou de verdade. Idempotente e sem escrever na origem.
// Depois que o agente começou a mover notas, importar de novo recriaria tudo nos caminhos antigos: a trava olha o manifesto da última importação.
// Cada vault entra numa pasta própria da base (prefixo), com o seu manifesto em .bedrock/migracao/<slug>.json.
export function importar(origem, base, ensaio) {
  // A cópia rápida sem --prefixo pôs o vault na raiz da base: importar de novo numa frente própria duplicaria tudo.
  const raiz = lerJson(join(base, '.bedrock', 'migracao.json'));
  if (raiz?.origem && resolve(raiz.origem).toLowerCase() === resolve(origem).toLowerCase()) {
    throw new Error(`Este vault já foi importado na raiz da base em ${String(raiz.quando || '').slice(0, 10)} (cópia rápida sem --prefixo), então importar de novo duplicaria as notas. Reorganize o que já está na base a partir de orientar() e escopo().`);
  }
  const prefixo = prefixoDoVault(origem, base);
  const man = join(base, '.bedrock', 'migracao', `${slugNome(prefixo)}.json`);
  if (!ensaio && existsSync(man)) {
    const sumidas = Object.keys(lerJson(man)?.arquivos ?? {}).filter(c => c.endsWith('.md') && !existsSync(join(base, ...c.split('/'))));
    if (sumidas.length) throw new Error(`A reorganização deste vault já começou (${sumidas.length} notas importadas mudaram de lugar ou foram para a lixeira), então importar de novo duplicaria notas. Continue a reorganização pelo roteiro; nota nova no vault entra lendo o arquivo e usando escrever(). Outros vaults podem ser importados normalmente.`);
  }
  const r = spawnSync(process.execPath, [SCRIPT, '--origem', origem, '--destino', base, '--prefixo', prefixo, ...(ensaio ? ['--ensaio'] : [])], { encoding: 'utf8', timeout: 600_000 });
  if (r.status !== 0) throw new Error(`A importação falhou: ${(r.stderr || r.stdout || r.error?.message || '').trim().slice(0, 800)}`);
  return { texto: r.stdout.trim(), prefixo };
}

export const ROTEIRO = `Roteiro da migração guiada (você conduz; a pessoa decide).
Regras fixas: o vault nunca é alterado. Não invente fatos. Nunca copie senhas ou chaves para notas ou para o chat. Trechos sensíveis sobre pessoas (avaliações, desabafos) só entram com o OK da pessoa. Pergunte só o que você não deve decidir sozinho, numa lista numerada curta.

1. Raio-X: chame migrar_obsidian(acao="raio_x", pasta=...) e leia o retrato acima antes de qualquer pergunta.
   Vários vaults: faça o raio-X de cada um antes da entrevista (sem pasta, a ferramenta lista os vaults que o Obsidian conhece). Uma entrevista só, com um mapa de frentes para todos.
2. Entrevista (3 a 5 perguntas, numa mensagem só):
   - Proponha de 3 a 7 frentes que espelhem a vida da pessoa (arquétipos: Trabalho, Projetos, Acadêmico, Comunidade/Organizações, Referência), além dos espaços fixos Entrada, Pessoal e Como eu trabalho. Diga de qual pasta do vault vem cada uma.
   - O que está ativo, em pausa ou encerrado. Encerrado entra arquivado (padrão seguro) ou fica só no vault.
   - Os grupos repetidos do raio-X: consolidar em 1 nota ou em poucas notas por tema.
   - Grupos que devem sair de onde estavam (ex.: um coletivo que vivia dentro da faculdade).
   Espere a pessoa aprovar o mapa de frentes antes de seguir.
3. Importe: migrar_obsidian(acao="ensaio"), mostre o resumo em 2 linhas, e com o OK rode migrar_obsidian(acao="importar"), um vault por vez. Cada vault entra numa frente própria com o nome dele (ex.: "Faculdade (Obsidian)" se já houver "Faculdade"), com a estrutura antiga dentro; a partir daqui tudo é reversível (organizar lixeira guarda em .bedrock/lixeira).
4. Revise o que a fonte tem e o estado não. O ensaio e a importação dizem em "A revisar" quantas datas, horários, condições e pendências das notas do vault ficaram fora das afirmações do estado gerado. Se for mais que zero, chame revisar(foco="migracao", escopo=<a frente do vault>, limite=20) e deixe a pessoa escolher no deck o que entra: aceitar grava a afirmação no projeto certo, com a nota e a seção de onde veio; recusar descarta sem gravar. Repita até o deck esvaziar, e faça isto antes de reorganizar: depois que as notas mudam de lugar o candidato perde a casa.
5. Monte o esqueleto: organizar(acao="criar") para cada frente e projeto aprovados, com frase e apelidos. Pessoas recorrentes viram organizar(acao="criar", tipo="pessoa").
6. Reorganize em lotes, uma pasta da frente importada por vez, começando pelas mais ativas. Se o seu ambiente tem subagentes, use um modelo barato por lote e só revise o resultado. Para cada lote: escopo(pasta) para ver as notas, ler() só o necessário, e para cada nota um destino:
   - viva: organizar(acao="mover") para a casa nova; editar(modo="frontmatter") com resumo (1 frase) e apelidos (3 a 6 termos).
   - consolidar: escrever() uma nota canônica (## Hoje com o que vale agora, seções curtas, ## Histórico datado) com substitui= da principal, e organizar(acao="lixeira") nas fragmentadas.
   - decisão, fato ou pendência solta: anotar(entidade, texto, tipo) no projeto certo.
   - arquivada: organizar(acao="arquivar") em fase encerrada; pastas inteiras paradas há muito tempo podem ser arquivadas em bloco, sem ler nota por nota.
   - fora (vazia, lixo técnico do Obsidian): organizar(acao="lixeira") com motivo.
   Ao fim de cada lote, diga à pessoa em 2 ou 3 linhas o que mudou e siga.
Retomar em outra sessão: chame orientar() e escopo() das pastas importadas que ainda existem; o que já está nas frentes novas está feito. Não rode importar de novo depois de começar a mover notas (a ferramenta recusa).
7. Feche: as frentes importadas (e as pastas delas) que ficaram vazias vão para a lixeira; chame orientar() e entregue um relatório curto: a árvore final, o que foi consolidado (quais notas viraram uma), o que foi arquivado ou ficou fora, alertas de segredos e as dúvidas que sobraram.
Economia de tokens: o raio-X e a importação não gastam IA. Não leia notas paradas uma a uma; decida por pasta. Prefira escopo() e buscar() a ler() inteiro.`;
