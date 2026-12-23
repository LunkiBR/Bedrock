// Mudar uma linha de uma nota: trocar no lugar, passar para outra seção, acrescentar ou tirar. Só texto, sem arquivo.
import { norm } from '../mcp/stemmer-pt.mjs';
import { Falha } from './falha.mjs';

const MAX_TROCA = 600, INICIO = 'início';

// As seções da nota, pelos títulos; o que vem antes do primeiro título é o início.
function secoesDe(linhas) {
  const s = [{ titulo: INICIO, ini: -1 }];
  let codigo = false;
  linhas.forEach((l, i) => {
    if (/^\s*```/.test(l)) codigo = !codigo;
    const t = !codigo && l.match(/^#{1,6}\s+(.+?)\s*$/);
    if (t) s.push({ titulo: t[1], ini: i });
  });
  return s.map((x, k) => ({ ...x, fim: s[k + 1]?.ini ?? linhas.length })).filter(x => x.ini >= 0 || linhas.slice(0, x.fim).some(l => l.trim()));
}

// Devolve de e para prontos para o motor (o pedaço de agora aparece uma vez só), o que saiu, o que entrou e em que seção.
export function mudarLinha(corpo, { de = '', para = '', secao = '' }) {
  if (de.length > MAX_TROCA) throw new Falha(`O trecho tem ${de.length} caracteres, e uma troca vai até ${MAX_TROCA}.`, 'troque só a linha que muda; se forem várias, uma por vez.');
  if (!de && !para) throw new Falha('Falta o que muda.', 'mande em "de" a linha de agora e em "para" como ela fica.');
  const linhas = corpo.split('\n'), secoes = secoesDe(linhas), nomes = secoes.map(s => `"${s.titulo}"`).join(', '), varias = secoes.length > 1;
  const texto = para ? para.split('\n') : [];
  let onde = null, veioDe = null, novas;

  const lugar = de ? corpo.indexOf(de) : -1, primeira = de ? corpo.slice(0, lugar).split('\n').length - 1 : -1, quantas = de ? de.split('\n').length : 0;
  if (de) {
    const vezes = corpo.split(de).length - 1, inteira = linhas.slice(primeira, primeira + quantas).join('\n');
    if (vezes !== 1) throw new Falha(vezes ? `O trecho aparece ${vezes} vezes na nota.` : 'O trecho não está na nota com essas palavras.', vezes ? 'copie a linha inteira, que aparece uma vez só.' : 'abra a nota com ler e copie a linha como está, com as marcas.');
    // Meia linha faz a IA repetir no texto novo o que já estava antes dela. Só um parágrafo comprido pode mudar em parte.
    if (inteira.trim() !== de.trim()) {
      if (inteira.length <= MAX_TROCA) throw new Falha('O trecho é só um pedaço da linha.', `mande em "de" a linha inteira, "${inteira}", e em "para" a linha inteira como fica.`);
      novas = `${corpo.slice(0, lugar)}${para}${corpo.slice(lugar + de.length)}`.split('\n');
    }
    veioDe = secoes.find(s => primeira > s.ini && primeira < s.fim);
  }
  if (!novas) {
    const tirando = de && !para;
    if (varias && !secao && !tirando) throw new Falha(`A nota tem as seções ${nomes}.${veioDe ? ` A linha de agora está em "${veioDe.titulo}".` : ''}`, 'repita com secao: a seção em que a linha fica depois da mudança.');
    const iguais = secoes.filter(s => norm(s.titulo) === norm(secao.replace(/^#+\s*/, '')));
    onde = !varias || tirando ? veioDe ?? secoes[0] : iguais.includes(veioDe) ? veioDe : iguais.length === 1 ? iguais[0] : null;
    if (varias && !onde) throw new Falha(iguais.length ? `Há ${iguais.length} seções com esse nome.` : `A nota não tem a seção "${secao}".`, `as seções são ${nomes}.`);
    if (varias && de && texto.filter(l => l.trim()).length > de.split('\n').filter(l => l.trim()).length) throw new Falha('O texto novo tem linhas a mais.', 'mude uma linha por vez, e acrescente cada linha nova com "de" vazio e a seção dela.');
    novas = [...linhas];
    // O recuo de um item dentro de outro continua.
    if (de && onde === veioDe) novas.splice(primeira, quantas, ...texto.map((l, i) => i ? l : linhas[primeira].match(/^\s*/)[0] + l));
    else {
      // No fim da seção, antes da linha vazia que a separa da próxima.
      let fim = onde?.fim ?? linhas.length;
      while (fim - 1 > (onde?.ini ?? -1) && !linhas[fim - 1].trim()) fim--;
      if (de) novas.fill(null, primeira, primeira + quantas);
      novas.splice(fim, 0, ...texto);
      novas = novas.filter(l => l !== null);
    }
  }
  if (novas.join('\n') === corpo) throw new Falha('O trecho novo é igual ao de agora.', 'use ignorar com ja_consta.');

  // O menor pedaço que muda, com vizinhas até ele aparecer uma vez só e não ficar vazio de nenhum lado.
  let ini = 0, fim = 0;
  const curto = Math.min(linhas.length, novas.length);
  while (ini < curto && linhas[ini] === novas[ini]) ini++;
  while (fim < curto - ini && linhas.at(-1 - fim) === novas.at(-1 - fim)) fim++;
  const pedaco = l => l.slice(ini, l.length - fim);
  while (!pedaco(linhas).join('\n').trim() || !pedaco(novas).length || corpo.split(pedaco(linhas).join('\n')).length !== 2) {
    if (!ini && !fim) break;
    if (ini) ini--; else fim--;
  }
  return { de: pedaco(linhas).join('\n'), para: pedaco(novas).join('\n'), antes: de, depois: para, secao: varias && onde ? onde.titulo : null, veioDe: varias && veioDe && onde && veioDe !== onde ? veioDe.titulo : null };
}
