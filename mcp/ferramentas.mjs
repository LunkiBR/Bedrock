// As ferramentas do Bedrock para um cliente MCP, sem saber por onde ele chega: a ponte do PC (servidor.mjs, stdio) e o
// servidor da nuvem (nuvem/servidor.mjs, HTTP) montam o mesmo servidor daqui. `chamar(rota, dados)` é quem fala com o motor.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerAppResource, registerAppTool, RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps/server';
import { z } from 'zod';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const URI_MAPA = 'ui://bedrock/mapa.html';
const URI_MEMORIA = 'ui://bedrock/memoria.html';
const URI_REVISAR = 'ui://bedrock/revisar.html';

// O que o cliente precisa saber antes de chamar: leitura não pede confirmação; organizar e editar mudam o que já existe.
const LE = { readOnlyHint: true, openWorldHint: false }, ACRESCENTA = { readOnlyHint: false, destructiveHint: false, openWorldHint: false }, MUDA = { readOnlyHint: false, destructiveHint: true, openWorldHint: false };

// As rotas do daemon atendidas por um motor no próprio processo.
export async function noMotor(motor, rota, dados, modo) {
  const d = dados ?? {};
  switch (rota) {
    case '/saude': return { ok: true, modo, ...motor.info() };
    case '/orientar': return { texto: motor.mapaRaiz(), dados: { ...motor.mapaRaizEstruturado(), stats: { ...motor.info(), modo } } };
    case '/buscar': return motor.buscar(d.pergunta, { ...d, modo: d.modo || modo });
    case '/escopo': return motor.escopo(d.nome);
    case '/pendencias': return motor.pendencias({ limite: d.limite || 12 });
    case '/ler': return motor.ler(d.nota, d);
    case '/anotar': return motor.anotar(d);
    case '/escrever': return motor.escrever(d);
    case '/editar': return motor.editar(d);
    case '/organizar': return motor.organizar(d);
    case '/revisar': return motor.revisar(d);
    case '/aplicar-revisao': return motor.aplicarRevisao(d);
    default: throw new Error(`rota desconhecida: ${rota}`);
  }
}

// escreve: false deixa só as leituras (token de leitura). migrar: só onde o vault do Obsidian está no mesmo computador.
export async function criarServidorMcp({ chamar, pasta, modoPadrao, dirDistUi = join(import.meta.dirname, 'ui', 'dist'), cartoesEscrita = false, escreve = true, migrar = true }) {
  const mapaInicial = (await chamar('/orientar')).texto;
  const ok = (texto, dados = null) => {
    const res = { content: [{ type: 'text', text: texto }] };
    if (dados && typeof dados === 'object') res.structuredContent = dados;
    return res;
  };

  const servidor = new McpServer({ name: 'bedrock', version: '0.4.0' }, {
    instructions:
      `Base de conhecimento pessoal Bedrock (fonte de verdade viva).\n${mapaInicial}\n\n` +
      `Regras de uso:\n` +
      `1. Comece por buscar() com a pergunta natural em português (informe escopo se souber a frente, projeto ou núcleo pelo mapa acima).\n` +
      `2. "proximidade dos trechos" mede só o quão perto os trechos ficaram da pergunta, não que a resposta esteja neles. Responda direto quando o valor, caminho, data ou condição exatos estiverem escritos num registro ou trecho; se não estiverem, abra o que a busca listou (ler(id), ler(nota, secao) ou escopo()). O fim do texto diz o que foi mostrado: é uma amostra, não tudo.\n` +
      `3. Se "outras seções" indicar restrições, exceções, ressalvas ou mudanças relevantes, leia aquela seção com ler(nota, secao). Em decisões importantes de arquitetura/produto, passe completo=true.\n` +
      `4. "Não consta": só consulte escopo() quando uma frente ou projeto do Mapa Raiz puder conter o assunto. Se nenhum domínio do mapa cobrir o tema e a busca vier dispersa/fraca, conclua "não consta" direto.\n` +
      `5. Escrita e manutenção: use anotar() para decisões/fatos/pendências rápidas (com quem="dono" no que a pessoa disse; sem quem no que você leu ou deduziu), editar() para alterar trechos/seções/frontmatter sem reescrever a nota inteira, escrever() para notas novas/reescritas e organizar() para criar frentes/projetos/pessoas, mover, renomear, criar atalhos, arquivar ou enviar à lixeira reversível. Nunca grave senhas, tokens ou chaves de API.\n` +
      `6. Ao começar o dia ou retomar o trabalho, pendencias() mostra a base inteira por urgência (esta semana, aguardando alguém, sem prazo) e qual projeto olhar primeiro.`,
  });

  // Registra apenas os 3 recursos HTML de alto sinal (leituras de fundo buscar/escopo/ler ficam silenciosas no chat)
  const WIDGETS_UI = [
    { id: 'mapa', uri: URI_MAPA, nome: 'Bedrock - Mapa', desc: 'Mapa Raiz das frentes e projetos + painel lateral.' },
    { id: 'memoria', uri: URI_MEMORIA, nome: 'Bedrock - Memória', desc: 'Confirmação visual e diff determinístico de decisões, edições e organização.' },
    { id: 'revisar', uri: URI_REVISAR, nome: 'Bedrock - Revisão', desc: 'Deck interativo estilo Tinder + Porteiro para revisar afirmações e identidades.' },
  ];

  for (const w of WIDGETS_UI) {
    registerAppResource(
      servidor,
      w.nome,
      w.uri,
      { description: w.desc, _meta: { ui: { prefersBorder: false } } },
      async () => {
        const arq = join(dirDistUi, `${w.id}.html`);
        const html = existsSync(arq)
          ? readFileSync(arq, 'utf8')
          : `<!doctype html><html><body><p>Execute npm run build:ui em mcp/ para gerar ${w.id}.html.</p></body></html>`;
        return {
          contents: [{
            uri: w.uri,
            mimeType: RESOURCE_MIME_TYPE,
            text: html,
            _meta: { ui: { prefersBorder: false } },
          }],
        };
      },
    );
  }

  const META_PAINEL = {
    ui: { resourceUri: URI_MAPA },
    'com.google.antigravity/ui': {
      entrypoints: [
        { type: 'aux_pane', title: 'Bedrock' },
        { type: 'global', title: 'Bedrock' },
      ],
    },
  };

  registerAppTool(servidor, 'orientar', {
    annotations: LE,
    title: 'Mapa do Bedrock',
    description: 'Devolve o Mapa Raiz atualizado da base Bedrock (frentes, projetos, núcleos e contagem de notas) + status do índice. Também abre o painel interativo do Bedrock.',
    inputSchema: {},
    _meta: META_PAINEL,
  }, async () => {
    const [m, s] = await Promise.all([chamar('/orientar'), chamar('/saude')]);
    const dados = m.dados ? { ...m.dados, stats: { ...s, modo: s.modo || modoPadrao } } : null;
    return ok(`${m.texto}\n\nstatus: modo=${s.modo || modoPadrao} | notas=${s.notas} | blocos=${s.blocos} | ram=${s.rssMb} MB`, dados);
  });

  // Leituras silenciosas (sem _meta.ui para não poluir o chat com iframes em toda busca/leitura). O cliente entrega ao modelo só o
  // structuredContent quando existe, e ele é envelope de UI: o modelo recebe só o texto e os painéis pedem os dados pela ferramenta `ver`.
  servidor.registerTool('buscar', {
    annotations: LE,
    title: 'Buscar no Bedrock',
    description: 'Busca híbrida (FTS5 PT-BR + vetores semânticos int8) em blocos com visão periférica ("outras seções") e avisos de vigência preservados. Passe a pergunta natural e, se souber, o escopo. Devolve os registros vigentes do assunto (com id), os trechos mais próximos e, no fim, o que foi mostrado de quanto existe; a linha "proximidade dos trechos" mede a distância dos trechos, não que a resposta esteja neles.',
    inputSchema: {
      pergunta: z.string().min(1).describe('Pergunta em linguagem natural em português.'),
      escopo: z.string().optional().describe('Frente, projeto, núcleo ou apelido para filtrar (ex.: "Coletivo de IA", "Farol", "Operações", "Pessoal").'),
    },
  }, async ({ pergunta, escopo }) => {
    const r = await chamar('/buscar', { pergunta, escopo });
    return ok(r.texto);
  });

  servidor.registerTool('escopo', {
    annotations: LE,
    title: 'Abrir Escopo no Bedrock',
    description: 'Lista as notas, pessoas, sub-escopos e estado vigente (decisões e pendências) de uma frente, projeto ou núcleo. Aceita títulos ou apelidos.',
    inputSchema: {
      nome: z.string().min(1).describe('Nome ou apelido da frente, projeto ou núcleo (ex.: "Coletivo de IA", "Farol", "Operações", "Bedrock", "Pessoal").'),
    },
  }, async ({ nome }) => {
    const r = await chamar('/escopo', { nome });
    return ok(r.texto);
  });

  servidor.registerTool('pendencias', {
    annotations: LE,
    title: 'Pendências da base inteira',
    description: 'Os "em aberto" vigentes de todos os projetos, em três grupos: esta semana (prazo nos próximos 7 dias ou atrasado), aguardando alguém (cita uma pessoa ou diz aguardando/depende de) e sem prazo, cada item com projeto, id e data, e a lista de qual projeto olhar primeiro. Use ao começar o dia ou ao retomar; ler("<id>") traz o texto inteiro de um item.',
    inputSchema: {
      limite: z.number().int().min(1).max(100).optional().describe('Itens por grupo (padrão 12).'),
    },
  }, async ({ limite }) => {
    const r = await chamar('/pendencias', { limite });
    return ok(r.texto);
  });

  servidor.registerTool('ler', {
    annotations: LE,
    title: 'Ler Nota do Bedrock',
    description: 'Lê uma nota ou uma seção específica. Notas até ~1.200 tokens vêm inteiras; notas maiores truncam com mapa de seções. Preserva avisos de vigência do preâmbulo mesmo ao ler uma seção. Com o id de uma afirmação do estado (ex.: bedrock-decisao-5bb9c2bb), devolve o texto inteiro dela, de onde veio e o que a trocou.',
    inputSchema: {
      nota: z.string().min(1).describe('Caminho relativo, título ou ID da nota, ou o id de uma afirmação do estado.'),
      secao: z.string().optional().describe('Nome da seção específica (ex.: "Hoje", "Decisões").'),
      completo: z.boolean().optional().describe('Passe true apenas quando precisar ler uma nota longa inteira.'),
    },
  }, async ({ nota, secao, completo }) => {
    const r = await chamar('/ler', { nota, secao, completo });
    return ok(r.texto);
  });

  // Só para os painéis do Bedrock (visibility app): devolve o que as leituras devolviam antes, texto e dados estruturados.
  const ROTAS_VER = { buscar: '/buscar', escopo: '/escopo', ler: '/ler', pendencias: '/pendencias' };
  servidor.registerTool('ver', {
    annotations: LE,
    title: 'Dados dos painéis do Bedrock',
    description: 'Uso interno dos painéis do Bedrock; agentes usam buscar, ler, escopo e pendencias.',
    inputSchema: {
      vista: z.enum(['buscar', 'escopo', 'ler', 'pendencias']).describe('Qual leitura os dados acompanham.'),
      args: z.record(z.string(), z.any()).describe('Os mesmos argumentos da ferramenta de leitura correspondente.'),
    },
    _meta: { ui: { visibility: ['app'] } },
  }, async ({ vista, args }) => {
    const r = await chamar(ROTAS_VER[vista], args);
    return ok(r.texto, r.dados);
  });

  // Sem cartão, a escrita é uma ferramenta comum e devolve só o texto: os dados estruturados existem para o cartão.
  function registrarEscrita(nome, def, rota, dica) {
    if (!escreve) return;
    def = { ...def, annotations: dica };
    const f = async args => {
      const r = await chamar(rota, args);
      return cartoesEscrita ? ok(r.texto, r.dados) : ok(r.texto);
    };
    if (cartoesEscrita) registerAppTool(servidor, nome, { ...def, _meta: { ui: { resourceUri: URI_MEMORIA, visibility: ['model'] } } }, f);
    else servidor.registerTool(nome, def, f);
  }

  registrarEscrita('anotar', {
    title: 'Registrar Decisão no Bedrock',
    description: 'Registra atomicamente uma decisão, fato ou pendência na linha do tempo da entidade, atualiza .bedrock/estado/<id>.json, regenera o Registro-Decisoes.md (vista gerada do estado) na pasta real da entidade e reindexa na hora.',
    inputSchema: {
      entidade: z.string().min(1).describe('Nome, ID ou apelido da frente, projeto ou núcleo (ex.: "Bedrock", "Farol", "Operações").'),
      texto: z.string().min(1).describe('Decisão, fato ou pendência concisa.'),
      tipo: z.enum(['decisao', 'fato', 'em_aberto']).default('decisao'),
      quem: z.string().max(100).optional().describe('Quem disse. "dono" quando é palavra da pessoa com quem você fala; o nome, quando outra pessoa disse. Omita quando for leitura, medição ou dedução sua: fica registrado como do agente.'),
      substitui: z.string().optional().describe('ID ou trecho curto da decisão antiga que esta substitui.'),
      titulo: z.string().max(140).optional().describe('Título curto (uma linha) para o cartão do chat. Sem ele, vale a primeira frase do texto, cortada em palavra inteira.'),
    },
  }, '/anotar', ACRESCENTA);

  registrarEscrita('escrever', {
    title: 'Escrever Nota no Bedrock',
    description: 'Cria ou atualiza uma nota no Formato Canônico Bedrock na pasta real da entidade, marca nota substituída se informado e reindexa imediatamente (sincronizado ao vivo com o app).',
    inputSchema: {
      entidade: z.string().min(1).describe('Nome, ID ou apelido da frente, projeto ou núcleo de destino.'),
      titulo: z.string().min(1).describe('Título da nota (vira o nome do arquivo .md).'),
      conteudo: z.string().min(1).describe('Corpo em Markdown da nota.'),
      resumo: z.string().optional().describe('1 frase curta (<=160 chars) para o escopo automático.'),
      apelidos: z.array(z.string()).optional().describe('3 a 6 sinônimos ou termos alternativos de busca.'),
      tipo: z.enum(['decisao', 'referencia', 'reuniao', 'projeto', 'pessoa', 'tecnica', 'nota']).default('nota'),
      substitui: z.string().optional().describe('Caminho ou título de nota antiga que passa a vigencia=substituida.'),
    },
  }, '/escrever', MUDA);

  registrarEscrita('editar', {
    title: 'Editar Nota no Bedrock',
    description: 'Edição cirúrgica numa nota existente sem reescrevê-la inteira: substituir trecho exato, substituir ou anexar em uma seção, anexar ao fim ou atualizar propriedades do frontmatter. Preserva o id, bloqueia segredos e reindexa na hora.',
    inputSchema: {
      nota: z.string().min(1).describe('Caminho relativo, título ou ID da nota existente.'),
      modo: z.enum(['substituir_trecho', 'substituir_secao', 'anexar_secao', 'anexar_fim', 'frontmatter']).default('substituir_trecho'),
      de: z.string().optional().describe('Trecho exato a substituir (obrigatório em modo="substituir_trecho").'),
      para: z.string().optional().describe('Novo texto substituto (em modo="substituir_trecho"; pode ser vazio para remover).'),
      secao: z.string().optional().describe('Nome da seção alvo, ex.: "Hoje", "Decisões" (em substituir_secao/anexar_secao).'),
      conteudo: z.string().optional().describe('Novo conteúdo em Markdown (em substituir_secao, anexar_secao ou anexar_fim).'),
      todas: z.boolean().optional().describe('Se true em substituir_trecho, substitui todas as ocorrências.'),
      frontmatter: z.record(z.string(), z.any()).optional().describe('Campos a atualizar em modo="frontmatter" (resumo, apelidos, vigencia, tipo, tags, substituida_por, cargo, status).'),
    },
  }, '/editar', MUDA);

  registrarEscrita('organizar', {
    title: 'Organizar Base Bedrock',
    description: 'Operações estruturais sincronizadas ao vivo com o Bedrock.exe: criar frente/subfrente/projeto/pessoa, mover nota ou pasta (atualizando wikilinks), renomear (guardando nome antigo nos apelidos), criar/remover atalho, atualizar metadados, arquivar ou enviar à lixeira reversível (.bedrock/lixeira).',
    inputSchema: {
      acao: z.enum(['criar', 'mover', 'renomear', 'arquivar', 'lixeira', 'atalho', 'atualizar_meta']).describe('Ação estrutural desejada.'),
      alvo: z.string().optional().describe('Nota, pessoa, projeto, subfrente ou frente alvo (caminho, título, apelido ou ID).'),
      destino: z.string().optional().describe('Frente, subfrente, projeto, "Entrada", "raiz" ou "projetos" de destino (usado em criar, mover e atalho).'),
      novoTitulo: z.string().optional().describe('Novo nome/título (obrigatório em renomear e criar).'),
      tipo: z.enum(['frente', 'subfrente', 'projeto', 'pessoa']).optional().describe('Tipo da nova entidade em acao="criar".'),
      cor: z.enum(['azul', 'anil', 'roxo', 'ameixa', 'vinho', 'ferrugem', 'ocre', 'musgo', 'pinho', 'agua']).optional().describe('Cor mineral do Bedrock (em criar ou atualizar_meta).'),
      frase: z.string().optional().describe('Frase curta de escopo da entidade (em criar ou atualizar_meta).'),
      apelidos: z.array(z.string()).optional().describe('Apelidos/sinônimos da entidade (em criar ou atualizar_meta).'),
      cargo: z.string().optional().describe('Papel/cargo quando tipo="pessoa" (em criar ou atualizar_meta).'),
      remover: z.boolean().optional().describe('Em acao="atalho", passe true para remover o atalho preservando a casa canônica.'),
      motivo: z.string().optional().describe('Motivo curto para registro em acao="arquivar" ou acao="lixeira".'),
      hierarquia: z.boolean().optional().describe('Ativa ou desativa visão de organograma na frente (em criar/atualizar_meta).'),
      chefe: z.string().optional().describe('Nome ou ID da pessoa a quem responde (ou "" para remover, em atualizar_meta).'),
      sameAs: z.array(z.string()).optional().describe('IDs ou referências equivalentes (sameAs) que resolvem para esta entidade canônica.'),
      papeis: z.record(z.string(), z.string()).optional().describe('Mapa { escopoId: papel } descrevendo o papel contextual da pessoa em cada projeto/frente.'),
    },
  }, '/organizar', MUDA);

  registerAppTool(servidor, 'revisar', {
    annotations: LE,
    title: 'Revisar Base (Deck Tinder)',
    description: 'Abre um deck interativo estilo Tinder com afirmações incertas, conflitantes, não confirmadas, em aberto ou menções ambíguas de pessoas (identidade/sameAs) para o usuário confirmar, vincular, descartar, pular ou adicionar contexto antes de rodar o Porteiro.',
    inputSchema: {
      escopo: z.string().optional().describe('Frente ou projeto opcional para focar a revisão (ex.: "Coletivo de IA", "Farol", "Pessoal").'),
      limite: z.number().int().min(1).max(20).optional().describe('Quantidade de cards no lote (padrão: 8).'),
      foco: z.enum(['tudo', 'identidade', 'migracao']).optional().describe('Passe "identidade" para revisar apenas menções ambíguas de pessoas (sameAs/links), ou "migracao" para só o que a migração do Obsidian deixou de fora do estado (datas, horários, condições e pendências da fonte). Padrão: "tudo".'),
    },
    _meta: { ui: { resourceUri: URI_REVISAR } },
  }, async ({ escopo, limite, foco }) => {
    const r = await chamar('/revisar', { escopo, limite, foco });
    return ok(r.texto, r.dados);
  });

  if (escreve) registerAppTool(servidor, 'aplicar_revisao', {
    annotations: MUDA,
    title: 'Porteiro - Aplicar Revisão',
    description: 'Aplica em lote as decisões tomadas no deck de revisão (confirmar como seguro, vincular menção ambígua a pessoa canônica, encerrar/descartar, atualizar com contexto, ou aceitar e recusar as propostas do Porteiro e os itens que a migração deixou de fora do estado, que viram afirmação com a fonte), gravando em entidades.json, estado/*.json, linha/*.jsonl, identidades-decisoes.json e reindexando.',
    inputSchema: {
      decisoes: z.array(z.object({
        uid: z.string(),
        origemTipo: z.enum(['entidade_item', 'estado_item', 'vinculo_identidade', 'porteiro_proposta', 'migracao_lacuna']),
        entidadeId: z.string(),
        entidadeTitulo: z.string().optional(),
        campoEstado: z.string().nullable().optional(),
        itemId: z.string().optional(),
        textoOriginal: z.string(),
        fonteCaminho: z.string().nullable().optional(),
        acao: z.enum(['confirmar', 'descartar', 'atualizar', 'vincular']),
        contexto: z.string().optional(),
        alvoEntidadeId: z.string().optional(),
        termoAmbiguo: z.string().optional(),
      })).min(1),
    },
    _meta: { ui: { resourceUri: URI_REVISAR, visibility: ['app', 'model'] } },
  }, async ({ decisoes }) => {
    const r = await chamar('/aplicar-revisao', { decisoes });
    return ok(r.texto, r.dados);
  });

  if (!migrar) return servidor;

  // Migração guiada: raio-X e cópia sem IA aqui; o julgamento fica com o agente, pelo roteiro.
  // Roda no processo da ponte (não no daemon): só lê o vault e chama o script de migração, que escreve na base e o vigia do daemon reindexa.
  servidor.registerTool('migrar_obsidian', {
    title: 'Migrar Vault do Obsidian',
    description: 'Migração guiada de um ou mais vaults do Obsidian (ou pastas de notas .md) para o Bedrock, sem nunca alterar os vaults. Sem pasta, lista os vaults que o Obsidian conhece neste computador. acao="raio_x" devolve o retrato do vault (pastas ativas e paradas, repetidas, vazias, segredos) sem gastar IA, mais o roteiro que você deve seguir: entrevista curta, mapa de frentes aprovado, importação, reorganização em lotes com organizar/escrever/anotar. acao="ensaio" mostra o que a importação faria; acao="importar" copia as notas para uma frente própria do vault na base (idempotente: rodar de novo não duplica). Comece sempre pelo raio_x.',
    inputSchema: {
      pasta: z.string().optional().describe('Caminho completo do vault (ex.: "C:\\Users\\ana\\Documents\\MeuVault" ou "~/Documents/MeuVault"). Omita para listar os vaults que o Obsidian conhece.'),
      acao: z.enum(['raio_x', 'ensaio', 'importar']).default('raio_x'),
    },
  }, async ({ pasta: origem, acao }) => {
    const m = await import('./migracao.mjs');
    const listar = (vaults, onde) => ok(vaults.length
      ? `${onde}:\n${vaults.map(v => `- ${v}`).join('\n')}\n\nPergunte à pessoa quais migrar (pode ser todos) e chame migrar_obsidian(acao="raio_x", pasta=...) para cada um.`
      : `${onde}: nenhum vault encontrado. Peça à pessoa o caminho da pasta do vault (no Obsidian: menu de vaults, "Mostrar no Finder/Explorador").`,
    { vista: 'vaults', vaults });
    if (!origem) return listar(m.vaultsDoObsidian(), 'Vaults que o Obsidian conhece neste computador');
    const o = await m.validarOrigem(origem, pasta);
    const dentro = await m.vaultsDentro(o);
    if (dentro.length) return listar(dentro, `${o} não é um vault, mas tem estes vaults dentro`);
    if (acao === 'raio_x') {
      const r = await m.raioX(o);
      return ok(`${m.textoRaioX(r)}\nNa base, este vault entra na frente "${m.prefixoDoVault(o, pasta)}".\n\n${m.ROTEIRO}`, { vista: 'raio_x', ...r });
    }
    const { texto, prefixo } = m.importar(o, pasta, acao === 'ensaio');
    const revisar = Number(/A revisar: (\d+)/.exec(texto)?.[1] ?? 0) > 0;
    return ok(acao === 'ensaio'
      ? `${texto}\n\nNada foi gravado. Com o OK da pessoa, rode migrar_obsidian(acao="importar"); o vault entra na frente "${prefixo}".`
      : `${texto}\n\nImportado na frente "${prefixo}" de ${pasta}. ${revisar ? `Siga o passo 4 do roteiro: revisar(foco="migracao", escopo="${prefixo}", limite=20) mostra o que a fonte tem e o estado não, para a pessoa escolher o que entra. Depois, o passo 5` : 'Siga o passo 5 do roteiro'} (organizar criar as frentes aprovadas) e reorganize a partir de escopo("${prefixo}").`);
  });

  servidor.registerPrompt('migrar_obsidian', {
    title: 'Migrar meu Obsidian para o Bedrock',
    description: 'Conduz a migração completa de um vault do Obsidian: raio-X, entrevista curta, importação e reorganização em lotes.',
    argsSchema: { pasta: z.string().optional().describe('Caminho do vault. Vazio: o agente lista os vaults que o Obsidian conhece.') },
  }, ({ pasta: origem }) => ({
    messages: [{
      role: 'user',
      content: { type: 'text', text: origem
        ? `Quero migrar meu vault do Obsidian em "${origem}" para o Bedrock. Comece chamando migrar_obsidian(acao="raio_x", pasta="${origem}") e siga o roteiro que vem com ele, falando comigo em português.`
        : 'Quero migrar meus vaults do Obsidian para o Bedrock. Comece chamando migrar_obsidian() sem pasta para ver os vaults deste computador, me pergunte quais migrar e siga o roteiro que vem com o raio-X, falando comigo em português.' },
    }],
  }));

  return servidor;
}
