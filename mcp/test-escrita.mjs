// escreverAtomico: rename que falha e passa, rename que falha sempre e o que fica no disco.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { escreverAtomico } from './escrita-atomica.mjs';
import { renameSync } from 'node:fs';

const dir = mkdtempSync(join(tmpdir(), 'bedrock-escrita-'));
const erro = code => Object.assign(new Error(`${code}: travado`), { code });
const esperas = [];
const esperar = ms => esperas.push(ms);
try {
  const alvo = join(dir, 'sub', 'a.json');
  escreverAtomico(alvo, 'um');
  assert.equal(readFileSync(alvo, 'utf8'), 'um');

  let n = 0;
  escreverAtomico(alvo, 'dois', { esperar, renomear: (de, para) => { if (++n <= 3) throw erro('EBUSY'); renameSync(de, para); } });
  assert.equal(readFileSync(alvo, 'utf8'), 'dois');
  assert.equal(n, 4);
  assert.equal(esperas.length, 3);

  // Falha sempre: lança em português, o destino segue intacto e não sobra .tmp.
  n = 0;
  assert.throws(() => escreverAtomico(alvo, 'tres', { esperar, renomear: () => { n++; throw erro('EPERM'); } }), /Não consegui gravar .*EPERM.*arquivo anterior foi mantido/);
  assert.equal(n, 6);
  assert.equal(readFileSync(alvo, 'utf8'), 'dois');
  assert.deepEqual(readdirSync(join(dir, 'sub')), ['a.json']);

  // Erro que não é trava não tenta de novo.
  n = 0;
  assert.throws(() => escreverAtomico(alvo, 'x', { esperar, renomear: () => { n++; throw erro('ENOSPC'); } }), /ENOSPC/);
  assert.equal(n, 1);
  assert.deepEqual(readdirSync(join(dir, 'sub')), ['a.json']);
  console.log('escreverAtomico ok');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
