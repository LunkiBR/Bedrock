import { expect, test } from 'vitest';
import { MARCA, tirarSegredos } from './segredos';

test('tira chaves conhecidas e o valor de chave = valor, mantendo o resto', () => {
  // A chave de mentira é montada em partes, para nenhuma varredura de segredos a confundir com uma de verdade.
  const r = tirarSegredos('Use ' + 'sk-' + 'ant-abcdefghijklmnopqrstuvwxyz0123 no .env\nAPI_KEY=supersecreto123 e senha: hunter22hunter\nTexto comum de 2026.');
  expect(r.texto).toBe(`Use ${MARCA} no .env\nAPI_KEY=${MARCA} e senha: ${MARCA}\nTexto comum de 2026.`);
  expect(r.removidos).toBe(3);
});

test('não mexe em texto sem segredo', () => {
  const t = 'O token de acesso fica no cofre. Página 3 de 10.';
  expect(tirarSegredos(t)).toEqual({ texto: t, removidos: 0 });
});

test('tira a senha de URL de banco e o token Bearer, os mesmos que o MCP bloqueia', () => {
  const r = tirarSegredos('DATABASE_URL postgres://app:s3nhaForte@db.local:5432/x\nAuthorization: Bearer abcdefghijklmnopqrstuvwxyz0123456789');
  expect(r.texto).toBe(`DATABASE_URL postgres://${MARCA}@db.local:5432/x\nAuthorization: ${MARCA}`);
});
