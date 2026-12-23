# Bedrock MCP

Servidor MCP local do Bedrock (Node 24 + SQLite FTS5 PT-BR + embeddings locais `e5-small` quantizados em `int8`).

## Ferramentas expostas (12)

- `orientar`: Mapa Raiz atualizado (frentes, projetos, núcleos e status do índice) + painel lateral.
- `pendencias`: pendências da base inteira por urgência (esta semana, aguardando alguém, sem prazo), com a regra de `pendencias.mjs`, a mesma da tela Pendências do app.
- `buscar`: busca híbrida em blocos com visão periférica (`outras seções`) e avisos de vigência preservados. Traz os registros vigentes do assunto (de todos os escopos envolvidos), diz de quantos existem e fecha com o que foi mostrado; `proximidade dos trechos` mede o ranking, não que a resposta esteja ali.
- `escopo`: MOC automático + pessoas + estado vigente (`.bedrock/estado/<id>.json`) de uma frente, projeto ou núcleo.
- `ler`: leitura de nota inteira ou por seção, preservando avisos do preâmbulo.
- `anotar`: gravação atômica de decisão/fato/pendência na linha do tempo, estado JSON e `Registro-Decisoes.md` com diff determinístico quando `substitui` é informado e reindexação imediata. Sem `substitui`, o retorno lista até 3 registros vigentes parecidos da mesma entidade para o agente conferir se o novo muda algum. `quem` diz de quem é a afirmação (`dono` ou o nome da pessoa) e grava `quemDisse: "Nome (agente)"`; sem ele, a afirmação é do próprio agente. O Porteiro desmembra as duas, mas só outra palavra do dono fecha a do dono sem passar pelo deck.
- `escrever`: cria ou atualiza nota canônica na pasta real da entidade, sincroniza `.bedrock/entidades.json` e marca nota substituída se informado.
- `editar`: edição cirúrgica sem reescrever a nota inteira (`substituir_trecho`, `substituir_secao`, `anexar_secao`, `anexar_fim`, `frontmatter`), preservando `id`, bloqueando segredos e devolvendo diff determinístico.
- `organizar`: operações estruturais sincronizadas ao vivo com o `Bedrock.exe` (`criar` frente/subfrente/projeto/pessoa, `mover` com atualização de wikilinks, `renomear` preservando nome antigo em apelidos, `atalho` adicionar/remover, `atualizar_meta`, `arquivar` e `lixeira` reversível em `.bedrock/lixeira/`).
- `revisar`: deck interativo estilo Tinder com afirmações incertas, contestadas, não confirmadas ou em aberto (com drawer inline de contexto real da nota).
- `aplicar_revisao`: Porteiro em lote que aplica confirmações, descartes e atualizações com novo contexto atomicamente na base.
- `migrar_obsidian`: migração guiada de um vault do Obsidian (`migracao.mjs`). `raio_x` retrata o vault sem LLM e devolve o roteiro que o agente do usuário segue (entrevista, mapa de frentes aprovado, reorganização em lotes com as ferramentas de escrita); `ensaio` e `importar` rodam a cópia determinística de `app/src/migracao`, idempotente e sem nunca escrever no vault. Também existe como prompt (`migrar_obsidian`), para clientes que mostram prompts.

## Arquitetura

- `servidor.mjs`: ponte MCP stdio fina. Auto-inicia `daemon.mjs` em segundo plano (`127.0.0.1:4391`) se ainda não estiver de pé e religa sozinha caso o daemon encerre por ociosidade.
- `daemon.mjs`: mantém FTS5 + matriz `int8` em memória, aquece o `e5-small` em segundo plano, descarrega o modelo ONNX após 5 min ocioso e encerra sozinho após 60 min sem chamadas (`BEDROCK_OCIOSO_MIN`).
- `atividade.mjs`: cada escrita que dá certo (`anotar`, `escrever`, `editar`, `organizar`, `aplicar_revisao`) acrescenta uma linha em `.bedrock/atividade.jsonl` com a hora local, a ferramenta, a entidade, o tipo, um resumo de uma linha e a origem (o cliente MCP). Chamado só pelo despacho do `servidor.mjs`; o app vigia o arquivo para mostrar o que o agente mudou.
- `motor.mjs`: lê e sincroniza nativamente `.bedrock/entidades.json` (frentes, projetos, núcleos, pessoas, apelidos e caminhos reais), vigia mudanças feitas pelo app desktop e bloqueia gravação acidental de segredos.
- `ui/`: 3 widgets seletivos **MCP App** (`@modelcontextprotocol/ext-apps`, SEP-1865) servidos em `ui://bedrock/{mapa,memoria,revisar}.html` (`text/html;profile=mcp-app`), empacotados em HTML único autocontido via `npm run build:ui`. Leituras de fundo (`buscar`, `escopo`, `ler`, `pendencias`) rodam silenciosas no chat (sem iframe) e entregam ao modelo só o texto. As escritas (`anotar`, `escrever`, `editar`, `organizar`) também, por padrão: uma sequência delas enchia o chat de cartões. Configurações > Conexões > Cartões no chat liga o cartão da memória, gravando `~/.config/bedrock/chat.json`, que a ponte lê ao ligar (vale ao reabrir o cliente). A revisão (`revisar`, `aplicar_revisao`) e o mapa (`orientar`) têm cartão sempre; o painel lateral e os botões `Abrir ›` pedem os dados estruturados pela ferramenta `ver`, que só os painéis enxergam. Funciona inline no Claude Desktop/Web e no Antigravity (também como painel lateral `aux_pane` e barra esquerda `global`), com fallback limpo para texto no Claude Code CLI.
  Todos seguem a mesma linguagem (`ui/comum.mjs`, `ui/vistas.mjs`, `ui/estilo.css`): um cartão só do carregando ao concluído, o fio violeta que corre e assenta, a cor do assunto na peça e na band, e o detalhe atrás de "Ver".
- `ui/bancada/`: bancada dos widgets sem host. `node ui/bancada/capturar.mjs` roda o motor numa base sintética e grava os payloads em `exemplos.json`; `npm run build:ui` gera `ui/dist/bancada.html` (cada widget em cada estado, claro e escuro); `node ui/bancada/fotografar.mjs [--saida pasta] [--brilho sim|nao]` tira uma foto de cada caso com o Chrome ou o Edge sem janela.

## Hooks do Claude Code

`hooks/bedrock.mjs` atende dois eventos e é registrado por `node scripts/instalar.mjs --hooks`.
- `SessionStart` (startup, clear e compact): acha o projeto do cwd e põe o estado dele no contexto, numa cerca `<bedrock-estado>` que marca o texto como dado e não como instrução, com cerca de 1.500 tokens e teto de 9.500 caracteres (acima de 10.000 o Claude Code troca a saída por um resumo).
  O projeto vem do campo `repo` das entidades, comparado ao remote `origin`, ou do id, título ou apelido igual ao nome do repositório ou da pasta. Nome ambíguo ou pasta sem projeto não injeta nada.
  Lê pelo bundle do app (`npm run build:estado` em `app/`, cerca de 250 ms no hook) e, sem ele ou com o estado fora do contrato, direto do JSON (cerca de 110 ms).
- `SessionEnd`: acrescenta `{sessao, cwd, projeto, transcricao, data}` em `.bedrock/fontes/sessoes.jsonl`, só para sessões de um projeto. Não lê a transcrição.

Falha aberta: erro, timeout ou base ausente saem com código 0 e sem saída. A saída é JSON só em ASCII, então nenhum codepage do console estraga os acentos. A pasta vem de `--pasta`, `BEDROCK_PASTA` ou `~/Bedrock`.

## Variáveis de ambiente

- `BEDROCK_PASTA`: caminho da pasta Bedrock (padrão: `~/Bedrock`).
- `BEDROCK_MODO`: `hibrido` (padrão, ~30 ms, ~180 MB RAM), `hibrido-gated` (com cross-encoder adaptativo) ou `fts`.
- `BEDROCK_PORTA`: porta local do daemon (padrão: `4391`).
- `BEDROCK_OCIOSO_MIN`: minutos de ociosidade até o daemon encerrar sozinho (padrão: `60`).
