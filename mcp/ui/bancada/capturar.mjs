// Gera ui/bancada/exemplos.json: roda o motor de verdade sobre a base sintética e guarda o que cada ferramenta devolve.
// Uso (em mcp/): node ui/bancada/capturar.mjs
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { criarMotor } from '../../motor.mjs';
import { montarBase } from './base.mjs';

const raiz = mkdtempSync(join(tmpdir(), 'bedrock-bancada-'));
const pasta = join(raiz, 'Bedrock');
montarBase(pasta);
const motor = await criarMotor(pasta, { usarVetores: false, vigiar: false });

const exemplos = [];
// Mesmo formato do servidor: texto em content, dados em structuredContent, erro como isError (o McpServer converte a exceção).
async function caso(widget, estado, nome, ferramenta, args, rodar) {
  let resultado;
  try {
    const r = await rodar();
    resultado = { content: [{ type: 'text', text: r.texto }], structuredContent: r.dados ?? undefined };
  } catch (e) {
    resultado = { content: [{ type: 'text', text: e.message }], isError: true };
  }
  exemplos.push({ widget, estado, nome, ferramenta, args, resultado });
}

const orientar = () => ({ texto: motor.mapaRaiz(), dados: { ...motor.mapaRaizEstruturado(), stats: { ...motor.info(), modo: 'fts' } } });
const buscar = a => motor.buscar(a.pergunta, { escopo: a.escopo || null, modo: 'fts' });

try {
  // Leituras primeiro, com a base intacta.
  await caso('mapa', 'concluido', 'Mapa da base', 'orientar', {}, orientar);
  await caso('busca', 'concluido', 'Pergunta com resposta', 'buscar', { pergunta: 'Qual é a base do TO BE do layout?' }, () => buscar({ pergunta: 'Qual é a base do TO BE do layout?' }));
  await caso('busca', 'concluido', 'Com escopo', 'buscar', { pergunta: 'Qual fila local o Atlas usa?', escopo: 'Atlas' }, () => buscar({ pergunta: 'Qual fila local o Atlas usa?', escopo: 'Atlas' }));
  await caso('busca', 'vazio', 'Nada encontrado', 'buscar', { pergunta: 'receita de bolo de cenoura' }, () => buscar({ pergunta: 'receita de bolo de cenoura' }));
  await caso('escopo', 'concluido', 'Projeto', 'escopo', { nome: 'Layout da Fábrica' }, () => motor.escopo('Layout da Fábrica'));
  await caso('escopo', 'concluido', 'Frente com projetos', 'escopo', { nome: 'Produtos & Experimentos' }, () => motor.escopo('Produtos & Experimentos'));
  await caso('escopo', 'vazio', 'Projeto sem notas', 'escopo', { nome: 'Farol' }, () => motor.escopo('Farol'));
  await caso('escopo', 'vazio', 'Não encontrado', 'escopo', { nome: 'Marte' }, () => motor.escopo('Marte'));
  await caso('nota', 'concluido', 'Nota com seções', 'ler', { nota: 'Memorial descritivo' }, () => motor.ler('Memorial descritivo'));
  await caso('nota', 'concluido', 'Nota substituída', 'ler', { nota: 'Memorial v1' }, () => motor.ler('Memorial v1'));
  await caso('nota', 'vazio', 'Não encontrada', 'ler', { nota: 'Ata de 3 de março' }, () => motor.ler('Ata de 3 de março'));
  await caso('revisar', 'concluido', 'Deck', 'revisar', { limite: 8 }, () => motor.revisar({ limite: 8 }));
  await caso('revisar', 'concluido', 'Identidade', 'revisar', { foco: 'identidade', limite: 5 }, () => motor.revisar({ foco: 'identidade', limite: 5 }));
  await caso('revisar', 'vazio', 'Nada para revisar', 'revisar', { escopo: 'Clínica Sol' }, () => motor.revisar({ escopo: 'Clínica Sol' }));

  // Escritas.
  const longa = {
    entidade: 'Layout da Fábrica',
    tipo: 'decisao',
    titulo: 'TO BE usa as Estações de aprendizagem (v32), não a Fábrica Reconfigurável',
    substitui: 'Fábrica Reconfigurável',
    texto: 'Correção em 2026-12-09: o TO BE do pacote novo (AS IS = planta revisada de 2025) NÃO usa a Fábrica Reconfigurável (v33, que segue como base de estrutura do memorial do grupo): usa as Estações de aprendizagem por competência (v32), nota 8,90, 24 lugares, 10 setores, 6 manter, 13 retirar e 7 comprar. As folhas saem sem o carimbo da universidade porque o modelo da disciplina ainda não foi publicado; quando sair, o carimbo entra na folha 1 e as demais herdam a legenda. A sala 05 precisa ser medida de novo antes de fechar a planta, e a circulação principal passa a 1,5 m como pede a norma de acessibilidade. O quadro de ferramentas fica por setor, e a inspeção continua com 2 bancadas.',
  };
  await caso('memoria', 'concluido', 'Decisão longa que substitui', 'anotar', longa, () => motor.anotar(longa));
  const sem = { entidade: 'Layout da Fábrica', tipo: 'fato', texto: 'A professora confirmou o memorial em A4, com as folhas em A3 no anexo. O PDF vai num arquivo só.' };
  await caso('memoria', 'concluido', 'Fato sem título', 'anotar', sem, () => motor.anotar(sem));
  const ab = { entidade: 'Atlas', tipo: 'em_aberto', texto: 'Medir o custo do servidor com 4 workers antes de decidir o orçamento.' };
  await caso('memoria', 'concluido', 'Pendência', 'anotar', ab, () => motor.anotar(ab));
  const nova = { entidade: 'Atlas', titulo: 'Plano de lançamento', conteudo: '# Plano de lançamento\n\n## Hoje\nBeta fechado com 20 pessoas em janeiro.\n', resumo: 'Beta fechado em janeiro e lançamento aberto em março.' };
  await caso('memoria', 'concluido', 'Nota nova', 'escrever', nova, () => motor.escrever(nova));
  const ed = { nota: 'Arquitetura', modo: 'substituir_trecho', de: 'com 2 workers', para: 'com 4 workers' };
  await caso('memoria', 'concluido', 'Edição', 'editar', ed, () => motor.editar(ed));
  const mov = { acao: 'mover', alvo: 'Proposta comercial', destino: 'Entrada' };
  await caso('memoria', 'concluido', 'Mover', 'organizar', mov, () => motor.organizar(mov));
  const lix = { acao: 'lixeira', alvo: 'Proposta comercial', motivo: 'cliente desistiu' };
  await caso('memoria', 'concluido', 'Lixeira', 'organizar', lix, () => motor.organizar(lix));
  const segredo = { entidade: 'Atlas', tipo: 'fato', texto: `token do servidor ${['ghp', '1234567890abcdefghij123456'].join('_')}` };
  await caso('memoria', 'erro', 'Segredo bloqueado', 'anotar', segredo, () => motor.anotar(segredo));

  // O Porteiro aplica parte do deck capturado acima.
  const deck = exemplos.find(e => e.ferramenta === 'revisar' && e.nome === 'Deck').resultado.structuredContent.cards;
  const acoes = ['confirmar', 'descartar', 'atualizar'];
  const decisoes = deck.slice(0, 3).map((c, i) => ({
    uid: c.uid, origemTipo: c.origemTipo, entidadeId: c.entidadeId, entidadeTitulo: c.entidadeTitulo, campoEstado: c.campoEstado,
    itemId: c.itemId, textoOriginal: c.texto, fonteCaminho: c.fonteCaminho, acao: acoes[i],
    contexto: acoes[i] === 'atualizar' ? 'Decidido: vale a planta revisada de 2025.' : undefined,
  }));
  await caso('revisar', 'concluido', 'Porteiro aplicou', 'aplicar_revisao', { decisoes }, () => motor.aplicarRevisao({ decisoes }));
} finally {
  motor.fechar();
}

// Base vazia: o mapa de quem acabou de instalar.
const vazia = join(raiz, 'Vazia');
montarBase(vazia);
rmSync(join(vazia, '.bedrock'), { recursive: true, force: true });
for (const d of ['Acadêmico', 'Produtos & Experimentos', 'Negócios & Clientes', 'Pessoas', 'Entrada']) rmSync(join(vazia, d), { recursive: true, force: true });
const motorVazio = await criarMotor(vazia, { usarVetores: false, vigiar: false });
try {
  await caso('mapa', 'vazio', 'Base vazia', 'orientar', {}, () => ({ texto: motorVazio.mapaRaiz(), dados: { ...motorVazio.mapaRaizEstruturado(), stats: { ...motorVazio.info(), modo: 'fts' } } }));
} finally {
  motorVazio.fechar();
}

// Erro de rede igual ao que o servidor devolve quando o daemon cai no meio da chamada.
for (const [widget, ferramenta, args] of [['mapa', 'orientar', {}], ['busca', 'buscar', { pergunta: 'Qual é a base do TO BE do layout?' }], ['escopo', 'escopo', { nome: 'Atlas' }], ['nota', 'ler', { nota: 'Arquitetura' }], ['revisar', 'revisar', {}]]) {
  exemplos.push({ widget, estado: 'erro', nome: 'Bedrock fora do ar', ferramenta, args, resultado: { content: [{ type: 'text', text: 'fetch failed: connect ECONNREFUSED 127.0.0.1:4391' }], isError: true } });
}

// Caminhos da máquina que capturou não entram no arquivo.
const json = JSON.stringify(exemplos, null, 1).replaceAll(JSON.stringify(raiz).slice(1, -1), '~');
writeFileSync(join(import.meta.dirname, 'exemplos.json'), `${json}\n`, 'utf8');
rmSync(raiz, { recursive: true, force: true });
console.log(`exemplos.json: ${exemplos.length} casos`);
