// As contas do site (uma por agente) e as sessões abertas, em dois JSON fora da pasta do Bedrock.
// A senha é um hash scrypt e a sessão guarda só o hash do cookie: quem lê os arquivos não entra. Revogar vale no pedido seguinte.
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { escreverAtomico } from '../mcp/escrita-atomica.mjs';
import { ehDono } from '../mcp/dono.mjs';
import { norm } from '../mcp/stemmer-pt.mjs';
import { hashSenha, verificarSenha } from '../servicos/feedback/auth.mjs';

export const DIAS_SESSAO = 30;
// As mesmas regras de app/src/main/perfis.ts: 5 tentativas livres, depois 30 s entre elas.
const LIVRES = 5, ESPERA_MS = 30_000, MAX_NOME = 40, MAX_ERROS = 1000;
const sha = t => createHash('sha256').update(t).digest('hex');

export function abrirContas(dir, agora = Date.now) {
  const arqContas = join(dir, 'contas.json'), arqSessoes = join(dir, 'sessoes.json');
  const ler = (arq, vazio) => { try { return JSON.parse(readFileSync(arq, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return vazio; throw e; } };
  const contas = () => ler(arqContas, []);
  let sessoes = ler(arqSessoes, {});
  const erros = new Map();
  // Conta que não existe gasta o mesmo tempo da que existe.
  const isca = hashSenha(randomBytes(16).toString('hex'));
  const achar = nome => contas().find(c => norm(c.nome) === norm(nome) && !c.revogada);

  return {
    daNome: achar,
    // Sem a senha: é o que a tela do app mostra.
    lista: () => contas().map(({ senha: _s, ...c }) => c),
    // `dono` mexe na entrega de qualquer um; um agente, só na dele. Agente com o nome do dono assinaria como ele.
    criar({ nome, senha, dono = false }) {
      if (!/^[\p{L}\p{N}][\p{L}\p{N} _-]{1,39}$/u.test(nome)) throw new Error('O nome da conta tem de 2 a 40 letras, números, espaços, - ou _.');
      if (achar(nome)) throw new Error(`A conta ${nome} já existe.`);
      if (!dono && ehDono(nome)) throw new Error(`${nome} é o nome da pessoa dona da base; dê outro nome ao agente.`);
      escreverAtomico(arqContas, JSON.stringify([...contas(), { id: randomBytes(8).toString('hex'), nome, senha: hashSenha(senha), dono, revogada: null }], null, 2));
    },
    revogar(nome) {
      const c = achar(nome);
      if (!c) throw new Error(`Não há conta ativa com o nome ${nome}.`);
      escreverAtomico(arqContas, JSON.stringify(contas().map(x => (x.id === c.id ? { ...x, revogada: new Date(agora()).toISOString() } : x)), null, 2));
    },
    // Devolve { cookie, conta }, ou { espera } em segundos, ou null se nome ou senha não conferem.
    entrar(nome, senha) {
      // Nome que nenhuma conta pode ter não gasta memória nem conta de senha.
      if (typeof nome !== 'string' || nome.length > MAX_NOME || String(senha).length > 1000) return null;
      const k = norm(nome), e = erros.get(k), falta = e?.n >= LIVRES ? Math.ceil((e.ate - agora()) / 1000) : 0;
      if (falta > 0) return { espera: falta };
      const c = achar(nome);
      if (!verificarSenha(senha, c?.senha ?? isca) || !c) {
        if (erros.size >= MAX_ERROS) for (const [x, v] of erros) if (v.ate <= agora() || erros.size >= MAX_ERROS * 2) erros.delete(x);
        erros.set(k, { n: (e?.n ?? 0) + 1, ate: agora() + ESPERA_MS });
        return null;
      }
      erros.delete(k);
      const cookie = randomBytes(32).toString('base64url');
      sessoes = { ...sessoes, [sha(cookie)]: { conta: c.id, ate: agora() + DIAS_SESSAO * 86_400_000 } };
      escreverAtomico(arqSessoes, JSON.stringify(sessoes, null, 2));
      return { cookie, conta: c };
    },
    daSessao(cookie) {
      const s = cookie && sessoes[sha(cookie)];
      return s && s.ate > agora() ? contas().find(c => c.id === s.conta && !c.revogada) ?? null : null;
    },
    sair(cookie) {
      const { [sha(cookie)]: _fora, ...resto } = sessoes;
      sessoes = resto;
      escreverAtomico(arqSessoes, JSON.stringify(sessoes, null, 2));
    },
  };
}
