// A pasta do Bedrock vista pela sincronia, igual no PC e na nuvem: o que entra, o resumo de cada arquivo e a gravação de um lote conferido.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmdirSync, statSync, unlinkSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { escreverAtomico } from '../mcp/escrita-atomica.mjs';

export const ENTIDADES = '.bedrock/entidades.json';
// Só deste aparelho: índice de busca, cópias locais, até onde o app leu, avisos, lista de conversas do Claude Code e o que o gancho dele guarda.
const LOCAIS = /^\.bedrock\/(indice|backups)(\/|$)|^\.bedrock\/(atividade\.lida|avisos\.json|sessoes\.json|fontes\/sessoes\.jsonl|fontes\/visto\.json)$/;
const LIXO = /(^|\/)(node_modules|Thumbs\.db|desktop\.ini)(\/|$)|\.tmp-[\d-]+$/i;
// Acima disto o arquivo não cabe num pedido da sincronia: fica só onde está, e quem chama avisa.
export const MAX_ARQUIVO = 40e6;
// No Windows e no Mac, nomes que só diferem na caixa são o mesmo arquivo; no servidor, dois.
export const semCaixa = c => c.normalize('NFC').toLowerCase();
export const sha = b => createHash('sha256').update(b).digest('hex');

// Um caminho que a sincronia aceita: relativo, dentro da pasta, sem nada escondido fora da .bedrock.
export function caminhoValido(c) {
  if (typeof c !== 'string' || !c || c.length > 400 || /[\\:*?"<>|\u0000-\u001f]/.test(c) || c !== posix.normalize(c) || c.startsWith('/') || c.endsWith('/')) return false;
  const partes = c.split('/');
  return !partes.some((p, i) => (p.startsWith('.') && !(i === 0 && p === '.bedrock')) || /[. ]$/.test(p)) && !LOCAIS.test(c) && !LIXO.test(c);
}

// Devolve uma função que lê a pasta e dá Map caminho -> sha256. Só relê o arquivo que mudou de data ou tamanho.
export function criarLeitor(pasta) {
  let ultimo = new Map();
  const fora = new Set(), atalhos = new Set();
  const ler = () => {
    const agora = new Map();
    fora.clear(); atalhos.clear();
    (function andar(rel) {
      for (const d of readdirSync(join(pasta, rel), { withFileTypes: true })) {
        const c = rel ? `${rel}/${d.name}` : d.name;
        if (d.isDirectory()) { if (c === '.bedrock' || (!d.name.startsWith('.') && !LOCAIS.test(c) && !LIXO.test(c))) andar(c); continue; }
        if (d.isSymbolicLink() && !d.name.startsWith('.')) atalhos.add(c);
        if (!d.isFile()) continue;
        if (!caminhoValido(c)) { if (!LOCAIS.test(c) && !LIXO.test(c) && !d.name.startsWith('.')) fora.add(c); continue; }
        let s;
        try { s = statSync(join(pasta, c)); } catch { continue; }
        const marca = `${s.mtimeMs}:${s.size}`, velho = ultimo.get(c);
        try { agora.set(c, velho?.marca === marca ? velho : { marca, hash: sha(readFileSync(join(pasta, c))) }); } catch (e) { if (e.code !== 'ENOENT') throw e; }
      }
    })('');
    ultimo = agora;
    return new Map([...agora].map(([c, x]) => [c, x.hash]));
  };
  // fora: os que não sobem por causa do nome (":" ou "?", que um dos sistemas não aceita). atalhos: pastas e arquivos que são só um link; não são lidos.
  return Object.assign(ler, { fora, atalhos });
}

export const lerArquivo = (pasta, c) => { try { return readFileSync(join(pasta, c)); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };

export const tamanho = (pasta, c) => { try { return statSync(join(pasta, c)).size; } catch { return 0; } };

export class Mudou extends Error {
  constructor(caminhos) { super(`mudou enquanto a sincronia rodava: ${caminhos.slice(0, 5).join(', ')}`); this.caminhos = caminhos; }
}

// "atlas/" e "Atlas/" são a mesma pasta no Windows e no Mac, e duas no servidor: acerta a caixa do que já existe.
function acertarCaixa(pasta, c) {
  let dir = pasta;
  for (const parte of c.split('/')) {
    const nomes = existsSync(dir) ? readdirSync(dir) : [];
    if (!nomes.includes(parte)) { const outro = nomes.find(n => semCaixa(n) === semCaixa(parte)); if (outro && existsSync(join(dir, parte))) renameSync(join(dir, outro), join(dir, parte)); }
    dir = join(dir, parte);
  }
}

// O caminho como está escrito no disco, que pode diferir do pedido na caixa.
function comoNoDisco(pasta, c) {
  let dir = pasta;
  return c.split('/').map(parte => { const nomes = existsSync(dir) ? readdirSync(dir) : [], real = nomes.includes(parte) ? parte : nomes.find(n => semCaixa(n) === semCaixa(parte)) ?? parte; dir = join(dir, real); return real; }).join('/');
}

// mudancas: [{ caminho, conteudo: Buffer | null (apagar), era: sha256 | null (não existia) }]. Se algum arquivo já não é o que era, nada é escrito.
// A ordem é a do motor: notas, estados e, no fim, o registro; só depois sai o que foi apagado.
export function gravarLote(pasta, mudancas) {
  const invalidos = mudancas.filter(m => !caminhoValido(m.caminho));
  if (invalidos.length) throw new Error(`Caminho que a sincronia não aceita: ${JSON.stringify(invalidos[0].caminho).slice(0, 200)}`);
  const saem = new Set(mudancas.filter(m => m.conteudo === null).map(m => m.caminho));
  const outros = mudancas.filter(m => {
    const b = lerArquivo(pasta, m.caminho);
    // "Ata.md" que entra no lugar de "ata.md", num disco que não distingue os dois: quem está lá é o que sai neste lote.
    if (b && m.era === null) { const real = comoNoDisco(pasta, m.caminho); if (real !== m.caminho && saem.has(real)) return false; }
    return (b && sha(b)) !== m.era;
  });
  if (outros.length) throw new Mudou(outros.map(m => m.caminho));
  const vez = c => (c === ENTIDADES ? 2 : c.startsWith('.bedrock/estado/') ? 1 : 0);
  const escrever = mudancas.filter(m => m.conteudo !== null).sort((x, y) => vez(x.caminho) - vez(y.caminho));
  for (const m of escrever) { acertarCaixa(pasta, m.caminho); escreverAtomico(join(pasta, m.caminho), m.conteudo); }
  const juntaCaixa = existsSync(join(pasta, '.BEDROCK')) && !readdirSync(pasta).includes('.BEDROCK');
  const escritos = new Set(escrever.map(m => semCaixa(m.caminho)));
  let pastas = new Set();
  try { pastas = new Set(Object.values(JSON.parse(readFileSync(join(pasta, ENTIDADES), 'utf8')).entidades).filter(e => !['nota', 'pessoa'].includes(e.tipo) && caminhoValido(e.caminho)).map(e => e.caminho)); } catch { /* a base ainda não tem registro */ }
  // Um projeto sem nota nenhuma é uma pasta vazia, e sem ela o app entende que o projeto saiu.
  for (const c of pastas) mkdirSync(join(pasta, c), { recursive: true });
  for (const { caminho } of mudancas.filter(m => m.conteudo === null)) {
    if (!(juntaCaixa && escritos.has(semCaixa(caminho))) && existsSync(join(pasta, caminho))) unlinkSync(join(pasta, caminho));
    for (let d = dirname(caminho); d !== '.' && !pastas.has(d) && existsSync(join(pasta, d)) && !readdirSync(join(pasta, d)).length; d = dirname(d)) rmdirSync(join(pasta, d));
  }
}
