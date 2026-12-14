// Estado de projeto pela linha de comando, sem o app aberto. O Node roda o .ts direto.
//   node src/estado/cli.ts estado <nome> [--orcamento N] [--pasta P] [--desde AAAA-MM-DD] [--json]
//   node src/estado/cli.ts listar [--pasta P] [--json]
import { parseArgs } from 'node:util';
import { ErroEstado, ORCAMENTO_PADRAO, estado, listar, pastaPadrao } from './index.ts';

const uso = 'uso: estado <nome> [--orcamento N] [--pasta P] [--desde AAAA-MM-DD] [--json] | listar [--pasta P] [--json]';

async function principal(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { orcamento: { type: 'string' }, pasta: { type: 'string' }, desde: { type: 'string' }, json: { type: 'boolean' } }
  });
  const pasta = values.pasta ?? pastaPadrao();
  const [comando, ...resto] = positionals;

  if (comando === 'listar' && resto.length === 0) {
    const itens = await listar(pasta);
    if (values.json) return void console.log(JSON.stringify(itens, null, 2));
    const largura = Math.max(2, ...itens.map(i => i.id.length));
    for (const i of itens) console.log(`${i.id.padEnd(largura)}  ${(i.etapa ?? '-').padEnd(16)}  ${i.atualizado ?? '-'.padEnd(10)}  ${i.erro ? 'ERRO: ' + i.erro.split('\n')[0] : i.titulo}`);
    return;
  }
  if (comando === 'estado' && resto.length > 0) {
    const orcamento = values.orcamento === undefined ? ORCAMENTO_PADRAO : Number(values.orcamento);
    if (!Number.isInteger(orcamento) || orcamento <= 0) throw new ErroEstado('--orcamento precisa ser um inteiro positivo');
    // Nome com espaço pode vir sem aspas: "coletivo de ia".
    if (values.desde !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(values.desde)) throw new ErroEstado('--desde precisa ser AAAA-MM-DD');
    const r = await estado(resto.join(' '), { orcamento, pasta, desde: values.desde });
    console.log(values.json ? JSON.stringify(r, null, 2) : r.texto);
    return;
  }
  throw new ErroEstado(uso);
}

principal().catch((e: unknown) => {
  console.error(e instanceof ErroEstado ? e.message : e);
  process.exitCode = 1;
});
