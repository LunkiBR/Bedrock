<div align="center">

<img src=".github/readme/icone.png" alt="" width="96" height="96">

# Bedrock

**Explique uma vez. A sua IA lembra.**

Um segundo cérebro local que os seus agentes de IA leem e escrevem pelo MCP.
Suas frentes, projetos, notas e pessoas ficam em pastas Markdown de verdade no seu disco, com decisões e pendências em JSON e um servidor MCP local que responde em dezenas de milissegundos, mesmo com o app fechado.

![Fase](https://img.shields.io/badge/fase-pr%C3%A9--lan%C3%A7amento-8b7cf6)
![Plataformas](https://img.shields.io/badge/Windows%20%C2%B7%20macOS-desktop-3a3a44)
![MCP](https://img.shields.io/badge/MCP-servidor%20local-3a3a44)
![Local-first](https://img.shields.io/badge/dados-no%20seu%20disco-3a3a44)
![Licença](https://img.shields.io/badge/licen%C3%A7a-AGPL--3.0-3a3a44)

[Por que o Bedrock](#por-que-o-bedrock) · [O que ele faz](#o-que-ele-faz) · [Situação](#situação) · [Privacidade](#privacidade) · [Contribuir](#contribuir) · [English](README.md)

</div>

> [!NOTE]
> **O Bedrock ainda não é público.**
> Algumas pessoas usam todo dia enquanto ele se prepara para a primeira versão pública, prevista para o começo de 2027.
> O código chega a este repositório junto com essa versão.
> Para saber quando sair, clique em **Watch**, depois em **Custom** e marque **Releases**, ou dê um oi nas [Discussions](../../discussions).

## Por que o Bedrock

Você explica o projeto para a sua IA, ela faz um ótimo trabalho, e a próxima sessão começa do zero.
Ferramentas de notas foram feitas para pessoas lerem.
Agentes precisam de outra coisa: saber o que vale agora, o que foi substituído e onde cada coisa mora, sem ler todos os arquivos a cada pergunta.

| | App de notas comum | Bedrock |
|---|---|---|
| **Onde ficam os dados** | Markdown local | Markdown local, em pastas de verdade, mais o estado de cada projeto em JSON |
| **Como o agente encontra** | Lendo arquivos um a um | Busca híbrida por trecho, em dezenas de milissegundos |
| **Decisões** | A antiga e a nova lado a lado, em texto solto | Linha do tempo com vigência: a nova substitui a antiga |
| **Pessoas** | Uma nota por apelido | Uma pessoa canônica, com apelidos e papéis por contexto |
| **Organização** | Manual | O agente cria, move, renomeia e arquiva, com desfazer |
| **Dúvidas** | Ficam escondidas | Viram cartões para você confirmar ou descartar |

## O que ele faz

- **Mapa da sua vida em frentes:** trabalho, faculdade, clientes, pessoal. Cada frente tem projetos, e cada projeto tem notas, fontes e uma linha do tempo.
- **Busca feita para agentes:** texto completo mais vetores locais, com aviso quando outra seção da nota muda a resposta.
- **O agente escreve com segurança:** cada gravação é atômica, mostra o que mudou e bloqueia senhas e chaves antes de chegarem ao disco.
- **Migração guiada do Obsidian:** o seu próprio agente estuda os vaults, conversa com você e reorganiza tudo. Os vaults nunca são alterados.
- **Revisão em cartões:** afirmações incertas ou contestadas aparecem num deck para você confirmar, corrigir ou descartar.
- **App desktop:** árvore de frentes e projetos, grafo, busca com <kbd>Ctrl</kbd> <kbd>K</kbd> (<kbd>⌘</kbd> <kbd>K</kbd> no Mac), tema claro e escuro, perfis locais e GitHub em modo leitura.
- **Funciona com o seu agente:** Claude Desktop, Claude Code e Codex hoje, com mais clientes a caminho.

## Situação

| Pronto e em uso todo dia | Antes da versão pública |
|---|---|
| App desktop para Windows e macOS | Instalação em um passo: você pede à sua IA e ela instala o Bedrock |
| Servidor MCP local com busca, escrita e revisão | Inglês no app e nas ferramentas do MCP (o português continua) |
| Migração do Obsidian | Importadores de qualquer pasta Markdown, do Notion e das sessões do Claude Code |
| Atualização automática com canal beta | Primeira abertura que leva você ao primeiro resultado em minutos |
| CI no Windows e no macOS em toda mudança | Feed de atualização público e código publicado com varredura de vazamento |

## Privacidade

O Bedrock não tem nuvem nem conta online.
Suas notas ficam numa pasta do seu disco, e o servidor local escuta só em `127.0.0.1`.
O Bedrock nunca envia as suas notas por conta própria.
Duas coisas usam a rede sozinhas: o app procura versão nova nos Releases do GitHub ao abrir e a cada hora, e o modelo de busca é baixado uma vez do Hugging Face na primeira busca.
Nenhuma delas envia as suas notas.
O seu agente de IA vê o que as ferramentas do Bedrock devolvem a ele, como em qualquer conversa com esse agente.
Cada uso da rede, com o que vai e para onde, está listado no [SECURITY.md](SECURITY.md).

## Contribuir

Contribuições são bem-vindas assim que o código for público: leia antes o [CONTRIBUTING.md](CONTRIBUTING.md).
Antes do merge do seu primeiro pull request, você assina um [Acordo de Licença de Contribuidor](https://gist.github.com/LunkiBR/8a387e647b4742f1d7db0546548cd202) curto, no próprio pull request.
O copyright do seu trabalho continua seu.

Para relatar uma vulnerabilidade, use o [relato privado de vulnerabilidade](../../security/advisories/new), nunca uma issue pública.

## Licença

O Bedrock é software livre sob a [GNU Affero General Public License v3.0](LICENSE).
Componentes de terceiros mantêm as próprias licenças, listadas no [NOTICE](NOTICE).

O Bedrock é um projeto independente.
Não tem relação com a Amazon Web Services (Amazon Bedrock), a Mojang ou a Microsoft (Minecraft Bedrock Edition), a Anthropic, a OpenAI ou o Obsidian.
