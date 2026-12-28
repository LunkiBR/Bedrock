// O custo de abrir a base e de gravar cresce com o número de notas, e não com notas x links.
// Conta os textos normalizados em vez de medir o tempo: numa máquina lenta, o resultado é o mesmo.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { criarMotor } from './motor.mjs';

const pasta = mkdtempSync(join(tmpdir(), 'bedrock-velocidade-')), QUANTAS = 200, LINKS = 5;
const caminho = i => `Projetos/Entregas/Relatório da entrega ${i}.md`;
const gravar = (i, texto) => writeFileSync(join(pasta, caminho(i)), `# Relatório da entrega ${i}\n\n${texto}\n`);
mkdirSync(join(pasta, '.bedrock'));
mkdirSync(join(pasta, 'Projetos', 'Entregas'), { recursive: true });
writeFileSync(join(pasta, '.bedrock', 'entidades.json'), JSON.stringify({ versao: 1, raizFrentes: ['p'], raizProjetos: [], entidades: { p: { id: 'p', tipo: 'frente', titulo: 'Projetos', cor: 'azul', filhos: [], itens: [], caminho: 'Projetos' } } }));
// Metade dos links aponta para nota que existe e metade para nota que não existe, que é a que obriga a olhar todas.
for (let i = 0; i < QUANTAS; i++) gravar(i, Array.from({ length: LINKS }, (_, k) => (k % 2 ? `[[Entrega perdida ${i}-${k}]]` : `[[Relatório da entrega ${(i * 7 + k) % QUANTAS}]]`)).join(' e '));

const original = String.prototype.normalize;
let contagem = 0;
String.prototype.normalize = function (...a) { contagem++; return original.apply(this, a); };
const contar = async f => { contagem = 0; await f(); return contagem; };
let motor;
try {
  // O laço antigo normalizava o caminho de cada nota para cada link: 200 x 200 x 5 = 200 mil, no mínimo, por passada.
  const teto = QUANTAS * QUANTAS * LINKS / 4;
  const abrir = await contar(async () => { motor = await criarMotor(pasta, { usarVetores: false, vigiar: false, dirCache: join(pasta, '.cache') }); });
  assert.equal(motor.info().notas, QUANTAS);
  assert.ok(abrir < teto, `abrir a base normalizou ${abrir} textos (o teto é ${teto})`);
  gravar(3, 'O guindaste amarelo chegou. [[Relatório da entrega 9]]');
  const reler = await contar(() => motor.reler([caminho(3)]));
  assert.ok(reler < teto, `reler uma nota normalizou ${reler} textos (o teto é ${teto})`);

  // Reler troca as linhas da nota na busca: o texto novo é achado, uma vez só, e o anterior some.
  gravar(3, 'O trator vermelho partiu. [[Relatório da entrega 9]]');
  await motor.reler([caminho(3)]);
  const achados = async q => (await motor.buscar(q, { modo: 'fts' })).dados.resultados.filter(r => /guindaste|trator/.test(r.trecho));
  assert.equal((await achados('trator vermelho')).length, 1);
  assert.equal((await achados('guindaste amarelo')).length, 0);

  // Os caminhos guardados acompanham as notas que entram e saem, sem acento, com outra caixa e só pelo fim do nome.
  assert.match(motor.ler('relatorio DA entrega 42').texto, /Relatório da entrega 42/);
  assert.match(motor.ler('entregas/relatorio da entrega 42').texto, /Relatório da entrega 42/);
  rmSync(join(pasta, caminho(42)));
  gravar(900, 'Entrou depois.');
  await motor.reler([caminho(42), caminho(900)]);
  assert.match(motor.ler('relatorio da entrega 900').texto, /Entrou depois/);
  assert.equal(motor.info().notas, QUANTAS);
  assert.doesNotMatch((() => { try { return motor.ler('relatorio da entrega 42').texto; } catch (e) { return e.message.replace(/"[^"]*"/g, ''); } })(), /# Relatório da entrega 42\b/);
  console.log(`velocidade: ok (abrir ${abrir}, reler ${reler}, teto ${teto})`);
} finally {
  String.prototype.normalize = original;
  motor?.fechar();
  rmSync(pasta, { recursive: true, force: true, maxRetries: 5 });
}
