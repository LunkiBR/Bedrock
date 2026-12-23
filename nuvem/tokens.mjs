// Os tokens da nuvem, um por aparelho ou cliente: leitura (só consulta), escrita (consulta e grava, pelo MCP) e dono (sincroniza a pasta e administra).
// O arquivo guarda só o hash: quem o lê não entra. Revogar vale no pedido seguinte.
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ehDono } from '../mcp/dono.mjs';
import { escreverAtomico } from '../mcp/escrita-atomica.mjs';
import { norm } from '../mcp/stemmer-pt.mjs';
import { sha } from './arquivos.mjs';

export const ESCOPOS = ['leitura', 'escrita', 'dono'];
const USO_MS = 10 * 60_000;

export function abrirTokens(dir, agora = Date.now) {
  const arq = join(dir, 'tokens.json');
  const lista = () => { try { return JSON.parse(readFileSync(arq, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return []; throw e; } };
  const salvar = l => escreverAtomico(arq, JSON.stringify(l, null, 2));
  const quando = () => new Date(agora()).toISOString();
  return {
    // Sem o hash: é o que a tela do app mostra.
    lista: () => lista().map(({ hash: _h, ...t }) => t),
    criar(nome, escopo) {
      if (!ESCOPOS.includes(escopo)) throw new Error(`O escopo é um destes: ${ESCOPOS.join(', ')}.`);
      if (!/^[\p{L}\p{N}][\p{L}\p{N} _.-]{1,39}$/u.test(nome ?? '')) throw new Error('O nome do token tem de 2 a 40 letras, números, espaços, ponto, - ou _.');
      // O nome assina o que o cliente grava: com o nome do dono, a palavra do agente passaria pela dele.
      if (ehDono(nome)) throw new Error(`${nome} é o nome da pessoa dona da base; dê ao token o nome do aparelho.`);
      if (lista().some(t => norm(t.nome) === norm(nome) && !t.revogado)) throw new Error(`O token ${nome} já existe; revogue antes de criar outro.`);
      const token = `bdk_${randomBytes(32).toString('base64url')}`;
      salvar([...lista(), { id: randomBytes(6).toString('hex'), nome, escopo, criado: quando(), usado: null, revogado: null, hash: sha(token) }]);
      return token;
    },
    revogar(nome) {
      const l = lista(), t = l.find(x => (norm(x.nome) === norm(nome) || x.id === nome) && !x.revogado);
      if (!t) throw new Error(`Não há token ativo com o nome ${nome}.`);
      t.revogado = quando();
      salvar(l);
    },
    // Do cabeçalho Authorization, ou null.
    achar(cabecalho) {
      const token = /^Bearer (bdk_[\w-]{43})$/.exec(cabecalho ?? '')?.[1];
      if (!token) return null;
      const l = lista(), t = l.find(x => x.hash === sha(token) && !x.revogado);
      if (!t) return null;
      if (!t.usado || agora() - Date.parse(t.usado) > USO_MS) { t.usado = quando(); salvar(l); }
      return { id: t.id, nome: t.nome, escopo: t.escopo };
    },
  };
}
