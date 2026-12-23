// Autenticacao do painel administrativo de feedbacks: hash scrypt por senha, tokens de sessao HMAC-SHA256 e leitura de cookies.
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const PARAMETROS = { N: 16384, r: 8, p: 1 };

export function hashSenha(senha) {
  if (typeof senha !== 'string' || senha.length < 8) {
    throw new Error('A senha precisa ter ao menos 8 caracteres.');
  }
  const salt = randomBytes(16).toString('hex');
  const chave = scryptSync(senha, salt, 64, PARAMETROS);
  return `scrypt$${salt}$${chave.toString('hex')}`;
}

export function verificarSenha(senha, hash) {
  if (typeof senha !== 'string' || typeof hash !== 'string' || !senha) return false;
  const partes = hash.split('$');
  if (partes.length !== 3 || partes[0] !== 'scrypt') return false;
  const [, salt, hex] = partes;
  if (!salt || !hex || !/^[0-9a-f]+$/i.test(hex) || hex.length !== 128) return false;
  try {
    const esperada = Buffer.from(hex, 'hex');
    const derivada = scryptSync(senha, salt, 64, PARAMETROS);
    return derivada.length === esperada.length && timingSafeEqual(derivada, esperada);
  } catch {
    return false;
  }
}

export function assinarSessao(secret, ttlSeg) {
  const agora = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(JSON.stringify({ v: 1, exp: agora + ttlSeg }), 'utf8').toString('base64url');
  const sig = createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verificarSessao(token, secret) {
  if (typeof token !== 'string' || typeof secret !== 'string' || !secret) return false;
  const i = token.indexOf('.');
  if (i <= 0 || token.indexOf('.', i + 1) !== -1) return false;
  const payload = token.slice(0, i);
  const sig = token.slice(i + 1);
  if (!payload || !sig) return false;
  try {
    const sigBuf = Buffer.from(sig, 'base64url');
    const esperada = createHmac('sha256', secret).update(payload).digest();
    if (sigBuf.length !== esperada.length || !timingSafeEqual(sigBuf, esperada)) return false;
    const dados = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!dados || typeof dados !== 'object' || dados.v !== 1 || typeof dados.exp !== 'number') return false;
    return dados.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

export function lerCookie(req, nome) {
  const bruto = req?.headers?.cookie;
  if (typeof bruto !== 'string' || !bruto) return null;
  for (const par of bruto.split(';')) {
    const idx = par.indexOf('=');
    if (idx <= 0) continue;
    if (par.slice(0, idx).trim() !== nome) continue;
    try {
      return decodeURIComponent(par.slice(idx + 1).trim());
    } catch {
      return null;
    }
  }
  return null;
}
