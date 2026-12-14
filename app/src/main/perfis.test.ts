import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { Perfis } from './perfis';

let raiz = '';
beforeEach(async () => { raiz = await mkdtemp(join(tmpdir(), 'bedrock-perfis-')); });
afterEach(async () => { await rm(raiz, { recursive: true, force: true }); });

test('o primeiro perfil herda os dados de antes; o segundo começa vazio', async () => {
  await mkdir(join(raiz, 'dados'));
  await writeFile(join(raiz, 'dados', 'base.json'), '{}');
  await writeFile(join(raiz, 'github.token'), 'x');
  const p = new Perfis(raiz);
  await p.abrir();
  const mari = await p.criar({ nome: 'Mari', email: 'mari@exemplo.com', senha: null });
  expect(existsSync(join(p.pastaDe(mari), 'dados', 'base.json'))).toBe(true);
  expect(existsSync(join(p.pastaDe(mari), 'github.token'))).toBe(true);
  expect(existsSync(join(raiz, 'dados'))).toBe(false);
  const outra = await p.criar({ nome: 'Ana', senha: 'segredo1' });
  expect(existsSync(join(p.pastaDe(outra), 'dados'))).toBe(false);
  expect(p.estado(mari)).toEqual({
    perfis: [{ id: mari, nome: 'Mari', email: 'mari@exemplo.com', foto: null, temSenha: false }, { id: outra, nome: 'Ana', email: '', foto: null, temSenha: true }],
    atual: { id: mari, nome: 'Mari', email: 'mari@exemplo.com', foto: null, temSenha: false }
  });
});

test('senha: confere, nunca fica em texto e espera depois de muitos erros', async () => {
  let agora = 0;
  const p = new Perfis(raiz, () => agora);
  await p.abrir();
  const id = await p.criar({ nome: 'Ana', senha: 'segredo1' });
  expect(await readFile(p.arquivo, 'utf8')).not.toContain('segredo1');
  await expect(p.entrar(id, null)).rejects.toThrow('Senha errada.');
  await p.entrar(id, 'segredo1');
  for (let i = 0; i < 5; i++) await expect(p.entrar(id, 'errada')).rejects.toThrow('Senha errada.');
  await expect(p.entrar(id, 'segredo1')).rejects.toThrow('Muitas tentativas. Tente de novo em 30 s.');
  agora += 30_001;
  await p.entrar(id, 'segredo1');
  // Com senha, entra direto enquanto a sessão está aberta; depois de Sair, pede a senha de novo.
  expect(p.entradaDireta()).toBe(id);
  const reaberto = new Perfis(raiz);
  await reaberto.abrir();
  expect(reaberto.entradaDireta()).toBe(id);
  await p.esquecer();
  const depoisDeSair = new Perfis(raiz);
  await depoisDeSair.abrir();
  expect(depoisDeSair.entradaDireta()).toBe(null);
  await p.entrar(id, 'segredo1');
  await expect(p.trocarSenha(id, 'errada', null)).rejects.toThrow('A senha atual não confere.');
  await p.trocarSenha(id, 'segredo1', null);
  const outra = new Perfis(raiz);
  await outra.abrir();
  expect(outra.entradaDireta()).toBe(id);
  expect(outra.estado(id).atual?.temSenha).toBe(false);
});

test('recusa nome vazio, e-mail torto e senha curta', async () => {
  const p = new Perfis(raiz);
  await p.abrir();
  await expect(p.criar({ nome: '  ', senha: null })).rejects.toThrow('Diga um nome.');
  await expect(p.criar({ nome: 'Mari', email: 'mari@', senha: null })).rejects.toThrow('Esse e-mail não parece certo.');
  await expect(p.criar({ nome: 'Mari', senha: '123' })).rejects.toThrow('ao menos 4');
});

test('pasta do Bedrock: a primeira é a base, as outras levam o nome, e nenhuma é de dois perfis', async () => {
  const p = new Perfis(raiz), base = join(raiz, 'Bedrock');
  await p.abrir();
  const mari = await p.criar({ nome: 'Mari', senha: null }), ana = await p.criar({ nome: 'Ana', senha: null }), ana2 = await p.criar({ nome: 'Ana', senha: null });
  expect(await p.pastaBedrock(mari, base)).toBe(base);
  expect(await p.pastaBedrock(ana, base)).toBe(base + ' Ana');
  expect(await p.pastaBedrock(ana2, base)).toBe(base + ' Ana 2');
  // Fica gravada: outra base depois não muda a pasta de quem já tem uma.
  const relido = new Perfis(raiz);
  await relido.abrir();
  expect(await relido.pastaBedrock(mari, join(raiz, 'Outra'))).toBe(base);
  await expect(relido.definirPasta(ana, base.toUpperCase())).rejects.toThrow('Essa pasta já é de outro perfil.');
  await relido.definirPasta(ana, join(raiz, 'Notas da Ana'));
  expect(await relido.pastaBedrock(ana, base)).toBe(join(raiz, 'Notas da Ana'));
});
