# Guia de Instalação (Humanos e Agentes)

Este arquivo é o roteiro completo para instalar o **Bedrock** (servidor MCP local + app desktop opcional) a partir da URL do repositório.
Se você é um agente de código (Claude Code, Antigravity, Codex) e o usuário colou a URL deste repositório pedindo para instalar tudo, siga exatamente os passos abaixo.

## 1. Pré-requisitos

- **Node.js 24 ou superior** (obrigatório por usar `node:sqlite` nativo). Verifique com `node -v`.
- **Git** instalado.
- Funciona em **Windows, macOS e Linux** (o app desktop tem instalador no Windows e no Mac via `electron-builder`, e roda via `npm run dev` em qualquer SO).

## 2. Instalação em 1 comando

Clone o repositório (se ainda não estiver clonado) e execute o instalador universal:

```bash
git clone https://github.com/LunkiBR/Bedrock.git bedrock
cd bedrock
node scripts/instalar.mjs --com-app
```

Opções úteis do instalador:
- `node scripts/instalar.mjs` - instala apenas o servidor MCP (mais rápido, sem compilar o app Electron).
- `node scripts/instalar.mjs --com-app` - instala o MCP + compila o app desktop.
- `node scripts/instalar.mjs --pacote` - instala o MCP + gera o instalador do app desktop em `app/dist/` (Windows e Mac; no Linux só compila, e o app abre com `cd app && npm run dev`). No Mac, o `.dmg` gerado assim vale para este computador: em outro, o sistema o bloqueia por não ter a assinatura da Apple.
- `node scripts/instalar.mjs --pasta "/caminho/para/Bedrock"` - define uma pasta personalizada para a base (padrão: `~/Bedrock`). Nunca sobrescreve uma base existente.
- `node scripts/instalar.mjs --clientes claude-code,codex` - registra só nos clientes da lista (`claude-code`, `claude-desktop`, `codex`, `antigravity` ou `nenhum`).
  Sem a opção, o instalador usa os clientes detectados e, num terminal, pergunta quais.
  Cada cliente registrado dá ao agente dele acesso à base inteira: quem separa trabalho e pessoal por cliente registra só nos de uso pessoal.
  **Agente rodando o instalador:** pergunte à pessoa em quais clientes registrar antes de rodar, e passe `--clientes`.
- `node scripts/instalar.mjs --hooks` - registra os hooks do Claude Code em `~/.claude/settings.json`: o estado do projeto do cwd entra no contexto ao abrir a sessão, e o fim da sessão grava um ponteiro da transcrição (ver `mcp/README.md`).
- `node scripts/instalar.mjs --modo fts` - desativa embeddings locais se a máquina tiver pouca RAM ou estiver offline (padrão: `hibrido`, baixa `Xenova/multilingual-e5-small` q8 na primeira busca).

### O que `scripts/instalar.mjs` faz automaticamente
1. Confere Node 24+.
2. Roda `npm install` e `npm run build:ui` em `mcp/` (compila os widgets MCP App em `mcp/ui/dist/`).
3. Cria a pasta `~/Bedrock` com a estrutura inicial válida (só `Entrada/` e `.bedrock/entidades.json`, sem frentes: a primeira abertura do app mostra os três caminhos) se ainda não existir.
   A frente Pessoas nasce quando o agente guarda a primeira pessoa.
4. Registra o servidor MCP `bedrock` sem apagar outros MCPs em:
   - **Claude Code:** `~/.claude.json`
   - **Antigravity:** `~/.gemini/config/mcp_config.json`
   - **Claude Desktop:** `claude_desktop_config.json` do SO
   - **Codex:** `~/.codex/config.toml` (tabela `[mcp_servers.bedrock]`, com `tool_timeout_sec = 600` para a importação de vaults grandes)
5. (Com `--com-app` / `--pacote`) Instala `app/`, baixa o executável do Electron (com `--pacote` no Windows, quem baixa é o `electron-builder`), compila o app e o bundle `app/out/estado.mjs` que o hook usa.
   (Com `--hooks`) Registra `mcp/hooks/bedrock.mjs` no SessionStart e no SessionEnd do Claude Code, sem mexer nos outros hooks.
6. Executa `node mcp/test.mjs` para validar todas as 12 ferramentas MCP via protocolo stdio real.

## 3. Verificação pós-instalação (para agentes)

1. Confirme que `node mcp/test.mjs` retornou `"ok": true`.
2. Se compilou o app desktop, opcionalmente rode `cd app && npm run check` (typecheck + oxlint + vitest).
3. Peça ao usuário para recarregar os servidores MCP no cliente (no Antigravity: **Additional Options (...) > MCP Servers > Refresh**; no Claude Code / Claude Desktop: reiniciar a sessão).
4. Teste chamando `orientar()` no MCP `bedrock`.

## 4. Configurar o agente para usar o Bedrock por padrão (opcional)

Pergunte ao usuário se ele quer adicionar este bloco ao `~/.claude/CLAUDE.md` (Claude Code) ou à regra global do Antigravity (`~/.gemini/config/rules/`):

```markdown
## Bedrock é a fonte de verdade

O Bedrock (`~/Bedrock`, servido pelo MCP `bedrock`) guarda fatos, decisões, projetos e pessoas.
- Consulte por padrão antes de perguntar algo sobre um projeto ou pessoa conhecida: comece por `buscar(pergunta, escopo)` e use `escopo(nome)` ou `ler(nota, secao)` quando precisar aprofundar.
- Quando o usuário informar um fato, decisão ou pendência nova, registre no mesmo turno com `anotar(entidade, texto, tipo, quem="dono")` (com `substitui` se substituir algo antigo). Sem `quem`, fica registrado como leitura ou dedução sua.
- Use `editar()` para alterações cirúrgicas, `escrever()` para notas novas e `organizar()` para criar frentes/projetos/pessoas, mover, renomear, criar atalhos, arquivar ou enviar à lixeira reversível.
- Use `revisar()` quando houver afirmações incertas ou menções ambíguas de pessoas para validar no deck estilo Tinder.
- Nunca grave senhas, tokens ou chaves de API no Bedrock.
```

## 5. Migrar um vault do Obsidian (opcional)

A migração é conduzida pelo agente do próprio usuário, pela ferramenta `migrar_obsidian` do MCP (e pelo prompt de mesmo nome); a origem **nunca é escrita**.
Se o usuário pedir para migrar o Obsidian, chame `migrar_obsidian()` sem pasta para listar os vaults que o Obsidian conhece (ou passe o caminho de um vault, ou de uma pasta com vaults dentro), depois `migrar_obsidian(acao="raio_x", pasta=...)` para cada vault escolhido, e siga o roteiro que vem na resposta: entrevista curta, mapa de frentes aprovado, `ensaio`, `importar` e a reorganização em lotes com `organizar`, `escrever`, `editar` e `anotar`.
Cada vault entra numa frente própria (o nome dele, ou "<nome> (Obsidian)" se já existir), com manifesto em `.bedrock/migracao/<slug>.json`.
A migração nunca altera os arquivos de origem e preserva anexos no vault.

Cópia rápida sem agente (traz os arquivos como estão; não precisa do app):

```bash
node app/scripts/migrar-obsidian.mjs --origem "/caminho/do/vault" --destino "~/Bedrock" --prefixo "NomeDoVault" --ensaio
```

A cópia rápida grava o manifesto em `.bedrock/migracao/<slug>.json` com o nome da frente, então rodar de novo, pelo script ou pela migração guiada, volta à mesma frente em vez de criar uma segunda.
Sem `--prefixo`, o vault entra na raiz da base e a migração guiada se recusa a importá-lo de novo.

## 6. Base no iCloud, OneDrive ou Dropbox

A base pode morar numa pasta sincronizada, para as notas acompanharem a pessoa entre máquinas:

```bash
node scripts/instalar.mjs --pasta "~/Library/Mobile Documents/com~apple~CloudDocs/Bedrock"
```

O índice da busca (`.bedrock/indice`: FTS e vetores) não deve sincronizar: é reescrito a cada mudança e cada máquina o refaz sozinha.
Quando a base está no iCloud, OneDrive, Dropbox ou Google Drive, o MCP já guarda o índice num cache local da máquina (`~/Library/Caches/Bedrock` no Mac, `%LOCALAPPDATA%\Bedrock` no Windows, `~/.cache/bedrock` no Linux).
Para escolher outro lugar, ponha `BEDROCK_CACHE` no `env` da entrada `bedrock` do cliente, ao lado de `BEDROCK_PASTA`.
O resto da base (notas, `.bedrock/entidades.json`, `estado/`, `linha/`) sincroniza normalmente.
Evite escrever na mesma base em duas máquinas ao mesmo tempo: o serviço de sincronização não junta arquivos, e `entidades.json` pode ficar com uma das versões ou virar uma cópia em conflito.

## 7. Solução rápida de problemas

- **`node:sqlite` não encontrado:** atualize o Node.js para a versão 24 ou superior.
- **Aviso de `allowScripts` no npm (Windows/corporativo):** `onnxruntime-node` e `esbuild` já trazem binários pré-compilados; se os widgets não existirem, rode manualmente `cd mcp && npm run build:ui`.
- **`Error: Electron uninstall` ao abrir o app com `npm run dev`:** falta o executável do Electron, que desde a versão 42 não vem mais no `npm install` (o pacote perdeu o script `postinstall`).
  Atualize o repositório com `git pull` e rode `npm run dev` de novo: ele baixa o que falta. Para baixar à mão: `cd app && npx install-electron`.
  O download vem dos Releases do Electron no GitHub; se a rede bloquear, aponte `ELECTRON_MIRROR` para um espelho.
- **Primeira busca lenta em modo `hibrido`:** na primeira vez o `Xenova/multilingual-e5-small` (quantizado `q8`) é baixado e os vetores ficam em cache em `~/Bedrock/.bedrock/indice/`. Depois disso, buscas rodam em ~20-30 ms.
