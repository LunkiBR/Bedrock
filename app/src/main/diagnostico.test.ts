import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { criarRegistro, ligarRegistro, montarDiagnostico } from './diagnostico';

let dir = '';
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'bedrock-log-')); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

test('passou do limite, o registro vira bedrock.old.log e recomeça', async () => {
  const r = criarRegistro(dir, 200);
  for (let i = 0; i < 10; i++) r.gravar('linha ' + i + ' ' + 'x'.repeat(40));
  expect((await readdir(dir)).sort()).toEqual(['bedrock.log', 'bedrock.old.log']);
  expect((await readFile(join(dir, 'bedrock.log'), 'utf8')).length).toBeLessThan(400);
  expect(r.ultimas()).toContain('linha 9');
});

test('ultimas devolve só o fim', () => {
  const r = criarRegistro(dir);
  for (let i = 0; i < 5; i++) r.gravar('l' + i);
  expect(r.ultimas(2).split('\n').map(l => l.split(' ')[1])).toEqual(['l3', 'l4']);
});

test('o segredo sai antes de gravar e do texto do diagnóstico', () => {
  const token = 'ghp_' + 'a'.repeat(30);
  const r = criarRegistro(dir);
  r.gravar('falhou com token=' + token + ' e ' + token);
  expect(r.ultimas()).not.toContain(token);
  const d = montarDiagnostico({ app: '1', electron: '2', node: '3', sistema: 'win32', canal: 'beta', atualizador: 'erro ' + token }, 'linha com ' + token);
  expect(d).not.toContain(token);
  expect(d).toContain('Bedrock 1');
});

test('ligarRegistro grava os erros do processo e das janelas sem assumir o uncaughtException', () => {
  const ouvintes = (n: string) => process.listeners(n as 'exit');
  const antes = { monitor: ouvintes('uncaughtExceptionMonitor'), erro: ouvintes('uncaughtException'), rejeicao: ouvintes('unhandledRejection') };
  const consoleOriginal = console.error;
  const eventos: Record<string, (...a: any[]) => void> = {};
  const gravado: string[] = [];
  vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    ligarRegistro({ gravar: t => gravado.push(t), ultimas: () => '' }, { on: ((n: string, f: (...a: any[]) => void) => { eventos[n] = f; }) as never });
    // Quem decide se o processo cai continua sendo o Electron: nenhum ouvinte novo de uncaughtException.
    expect(ouvintes('uncaughtException')).toEqual(antes.erro);
    process.emit('uncaughtExceptionMonitor', new Error('falhou'), 'uncaughtException');
    process.emit('unhandledRejection', new Error('recusada'), Promise.resolve());
    eventos['render-process-gone']!({}, {}, { reason: 'crashed', exitCode: 9 });
    eventos['child-process-gone']!({}, { type: 'GPU', reason: 'killed', exitCode: 1 });
    console.error('do console');
    expect(gravado.map(t => t.split('\n')[0])).toEqual([
      'uncaughtException Error: falhou', 'unhandledRejection Error: recusada',
      'render-process-gone crashed (9)', 'child-process-gone GPU killed (1)', 'error do console'
    ]);
  } finally {
    for (const [n, base] of [['uncaughtExceptionMonitor', antes.monitor], ['unhandledRejection', antes.rejeicao]] as const)
      for (const f of ouvintes(n)) if (!base.includes(f)) process.removeListener(n as 'exit', f);
    vi.restoreAllMocks();
    console.error = consoleOriginal;
  }
});
