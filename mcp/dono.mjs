// O dono da base: quem a escreve e a quem o Porteiro nunca contradiz. Nenhum nome vive no código;
// ~/.config/bedrock/dono.json (BEDROCK_CONFIG troca a pasta, nos testes) diz como ele se chama.
// Formato: { "nome": "Fulano", "nomes": ["Fulano", "Fulano de Tal"] }. Sem arquivo, ou inválido: { nome: 'dono', nomes: [] }.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const DONO_PADRAO = Object.freeze({ nome: 'dono', nomes: Object.freeze([]) });
export const dirConfig = () => process.env.BEDROCK_CONFIG || join(homedir(), '.config', 'bedrock');
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const texto = v => typeof v === 'string' && v.trim() !== '';

export function lerDono(dir = dirConfig()) {
  try {
    const j = JSON.parse(readFileSync(join(dir, 'dono.json'), 'utf8'));
    const nomes = j?.nomes ?? [];
    if (!texto(j?.nome) || !Array.isArray(nomes) || nomes.length > 10 || !nomes.every(texto)) return DONO_PADRAO;
    return { nome: j.nome.trim(), nomes: nomes.map(n => n.trim()) };
  } catch { return DONO_PADRAO; }
}

// Quem disse, na mão do agente: "Rita (agente)" é palavra da Rita que o agente anotou. Sem nome, a afirmação é do próprio agente.
// O parêntese que vier no nome cai fora: só a tela e o deck assinam como "(Porteiro)" ou "(revisão da migração)".
const MARCA = ' (agente)';
export const peloAgente = quem => String(quem || '').endsWith(MARCA);
export function assinar(quem) {
  const nome = String(quem || '').replace(/\(.*$/s, '').replace(/\s+/g, ' ').trim().slice(0, 100);
  if (!nome || norm(nome) === 'agente') return 'agente';
  return (ehDono(nome) ? lerDono().nome : nome) + MARCA;
}

// "dono" vale sempre; os nomes configurados valem inteiros, com ou sem um qualificador entre parênteses ("Rita (Porteiro)" é da Rita, "Rita Souza" só se estiver na lista).
export function ehDono(quem, dono = lerDono()) {
  const q = norm(quem);
  return ['dono', dono.nome, ...dono.nomes].some(n => {
    const m = norm(n);
    return m !== '' && q.startsWith(m) && (q.length === m.length || q.startsWith(' (', m.length));
  });
}
