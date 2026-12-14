// Filtro determinístico de segredos: roda no texto extraído antes de qualquer gravação ou envio ao agente.
const PADROES: RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}/g,
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{35}\b/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/g,
  /(?<=\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/)[^:\s/]+:[^@\s/]{6,}(?=@)/g,
  /\bBearer\s+[A-Za-z0-9._-]{28,}/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
  // chave = valor, com o nome dizendo que é segredo; o nome fica, o valor sai.
  /\b((?:api[_-]?key|secret|token|senha|password|passwd)\s*[:=]\s*)["']?[^\s"']{8,}["']?/gi
];

export const MARCA = '[segredo removido]';

export function tirarSegredos(texto: string): { texto: string; removidos: number } {
  let removidos = 0;
  let t = texto;
  for (const p of PADROES) {
    t = t.replace(p, (_m, nome?: string) => {
      removidos++;
      return typeof nome === 'string' && p.flags.includes('i') ? nome + MARCA : MARCA;
    });
  }
  return { texto: t, removidos };
}
