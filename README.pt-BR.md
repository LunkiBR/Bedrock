<div align="center">

<img src=".github/readme/icone.png" alt="" width="96" height="96">

# Bedrock

**Explique uma vez. A sua IA lembra.**

![Fase](https://img.shields.io/badge/fase-acesso%20antecipado-8b7cf6)
![Plataformas](https://img.shields.io/badge/app%20Windows%20%C2%B7%20macOS%20pelo%20c%C3%B3digo-3a3a44)
![MCP](https://img.shields.io/badge/MCP-servidor%20local-3a3a44)
![Local-first](https://img.shields.io/badge/dados-no%20seu%20disco-3a3a44)
![Licença](https://img.shields.io/badge/licen%C3%A7a-AGPL--3.0-3a3a44)

[O que faz o Bedrock diferente](#o-que-faz-o-bedrock-diferente) · [Instalar](#instalar) · [Situação](#situação) · [Privacidade](#privacidade) · [Contribuir](#contribuir) · [English](README.md)

</div>

O Bedrock é um app e um servidor MCP locais para gerenciar uma **base de conhecimento em Markdown** que os seus agentes de IA leem e escrevem.
Você organiza a vida em frentes (trabalho, faculdade, clientes, pessoal), cada frente em projetos, cada projeto em notas, e o seu agente trabalha nessa base como alguém que conhece tudo o que você já decidiu.
Dá para usar para:

* Dar ao seu agente um segundo cérebro em que ele lê e escreve, com decisões, pendências e pessoas
* Organizar o contexto de trabalho (clientes, projetos, faculdade) para a IA responder sem você colar nada
* Sair do Obsidian sem perder uma nota, com a migração feita pelo seu próprio agente

Os dados são pastas e arquivos de verdade no seu disco: notas em `.md` e o estado de cada projeto em JSON.
O servidor MCP é local e responde em dezenas de milissegundos, mesmo com o app fechado.

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/inicio-escuro.webp">
  <img src=".github/readme/inicio-claro.webp" alt="Tela inicial do Bedrock com as frentes Pessoal, Coletivo de IA, Mestrado e Clientes e os projetos com movimento" width="880">
</picture>

</div>

> [!NOTE]
> **Acesso antecipado.**
> O Bedrock é usado todo dia e está abrindo aos poucos, começando pelo Brasil: o app fala português e inglês.
> Espere arestas, e conte para a gente nas [Discussions](../../discussions) ou numa [issue](../../issues/new/choose).
> Para saber das versões novas, clique em **Watch**, depois em **Custom** e marque **Releases**.

## O que faz o Bedrock diferente

Você explica o projeto para a sua IA, ela faz um ótimo trabalho, e a próxima sessão começa do zero.
Ferramentas de notas foram feitas para pessoas lerem.
Agentes precisam de outra coisa: saber o que vale agora, o que foi substituído e onde cada coisa mora, sem ler todos os arquivos a cada pergunta.
O Bedrock foi desenhado em torno disso:

- 🧭 **A verdade tem vigência:** decisões, fatos e pendências entram numa linha do tempo, e uma decisão nova substitui a antiga em vez de ficar ao lado dela. A busca devolve o que vale agora e avisa quando outra seção da nota muda a resposta.
- 🎯 **O projeto já chega na conversa:** com o hook opcional do Claude Code, o estado do projeto (decisões, fatos e pendências, em cerca de 1.500 tokens) entra no contexto ao abrir a sessão. O agente começa sabendo o que foi decidido e o que está em aberto, sem ler as suas notas.
- 🔎 **Busca por trecho, não por arquivo:** texto completo mais vetores locais, em dezenas de milissegundos e sem chamar nenhuma API. O agente recebe só o trecho que responde.
- 🗺️ **Frentes, projetos e pessoas:** trabalho, faculdade, clientes e pessoal viram frentes com projetos, notas, fontes e linha do tempo. Uma pessoa é um registro só, com vários apelidos e papéis diferentes em cada contexto.
- 🤝 **O agente organiza, você decide:** ele cria, move (atualizando os links), renomeia (guardando o nome antigo como apelido) e arquiva. Toda gravação mostra o que mudou, o que se apaga vai para uma lixeira reversível, senhas e chaves conhecidas são bloqueadas antes de chegar ao disco, e o que é incerto vira cartão para você confirmar ou descartar.
- 🗂️ **Sai do Obsidian sem risco:** o seu próprio agente lê os vaults, conversa com você e reorganiza tudo. Os vaults nunca são alterados.
- 📁 **Arquivos de verdade, só seus:** Markdown em pastas e JSON no seu disco, sem conta, e o servidor funciona com o app fechado. Se você parar de usar o Bedrock, as notas continuam suas. Tudo o que pode usar a rede está listado em [SECURITY.md](SECURITY.md).
- ☁️ **Nuvem só se você quiser, e sua:** ponha mais uma cópia num servidor seu, e o Claude do celular ou um agente que só tem navegador lê e anota com o seu computador desligado. O app mostra quem pode entrar e tudo o que gravaram, com desfazer. Veja o [CLOUD.pt-BR.md](CLOUD.pt-BR.md).
- 🔌 **Funciona com o seu agente:** Claude Desktop, Claude Code, Codex e Antigravity, e as ferramentas que usam o Antigravity, como o T3. O app (árvore, grafo, busca com <kbd>Ctrl</kbd> <kbd>K</kbd>, tema claro e escuro, perfis locais) vê a mesma base.

**Não sabe se vale trocar?** Peça ao seu agente: *"Leia o AVALIAR.md do Bedrock e avalie se vale eu trocar."*
O [AVALIAR.md](AVALIAR.md) ensina o agente a testar nas suas próprias notas, contra o que você usa hoje, e a concluir que você deve ficar onde está, se for o caso.

## Instalar

O jeito mais fácil: peça ao seu agente de IA (Claude Code, Codex ou outro que rode comandos) para instalar por você.

> Instale o Bedrock de https://github.com/LunkiBR/Bedrock seguindo o INSTALL.md.

O agente lê o [INSTALL.md](INSTALL.md), faz algumas perguntas e instala tudo.

Para fazer à mão, você precisa do [Node.js](https://nodejs.org) 24 ou mais novo e do Git, e de um agente com MCP: Claude Desktop, Claude Code ou Codex.

```bash
git clone https://github.com/LunkiBR/Bedrock.git bedrock
cd bedrock
node scripts/instalar.mjs --com-app
```

O instalador cria a sua base numa pasta `Bedrock` do seu usuário, registra o Bedrock nos agentes que encontrar, testa tudo e prepara o app.
Depois feche e abra o seu agente e peça: *use o orientar do bedrock*.
Se aparecer o mapa da sua base, deu certo.

- **Windows:** troque `--com-app` por `--pacote` e abra `app\dist\Bedrock-Setup-<versão>.exe` para instalar o app com atalho no menu Iniciar.
  O app ainda não é assinado, então o Windows avisa: clique em **Mais informações** e depois em **Executar assim mesmo**.
  Daí em diante ele se atualiza sozinho.
- **macOS:** o app roda pelo código, com `cd ~/bedrock/app && npm run dev`, e se atualiza com `git pull`.
  O servidor MCP e o seu agente funcionam sem o app.

### Bedrock Notes, o plugin para o Claude Code (opcional)

Com o Bedrock instalado, o Bedrock Notes acrescenta quatro skills: retomar um projeto, guardar o que a sessão produziu, mudar uma decisão e descobrir por que o Bedrock não responde.
Rode dentro do Claude Code:

```text
/plugin marketplace add LunkiBR/Bedrock
/plugin install bedrock-notes@bedrock
```

Depois abra uma sessão nova e peça, por exemplo, *retome o meu projeto*.
O plugin tem só as skills: a sua base continua na sua pasta, e as ferramentas vêm do Bedrock instalado no seu computador.

## Situação

| Funciona hoje | Vem a seguir |
|---|---|
| App desktop para Windows; no macOS, pelo código | Instalação em um clique no macOS |
| Servidor MCP local com busca, escrita e revisão | Ferramentas do MCP com nome em inglês e busca que entende inglês |
| App em português e em inglês | Importadores de qualquer pasta Markdown, do Notion e das sessões do Claude Code |
| Migração do Obsidian | Primeira abertura que leva você ao primeiro resultado em minutos |
| Atualização automática no Windows, com canal beta | Botões no app para conectar cada cliente de IA |
| Nuvem opcional no seu próprio servidor, com sincronia e acesso por agente | O site dos agentes em inglês |
| CI no Windows, no macOS e no Linux em toda mudança | |

## Privacidade

O Bedrock não tem conta online nem servidor nosso.
Suas notas ficam numa pasta do seu disco, e o servidor local escuta só em `127.0.0.1`.
O Bedrock nunca envia as suas notas por conta própria: elas só saem do computador se você ligar o app a [um servidor seu](CLOUD.pt-BR.md), e só para ele.
Duas coisas usam a rede sozinhas: o app instalado no Windows procura versão nova nos Releases deste repositório ao abrir e a cada hora, sem token nenhum, e o modelo de busca é baixado uma vez do Hugging Face na primeira busca.
Nenhuma delas envia as suas notas.
O seu agente de IA vê o que as ferramentas do Bedrock devolvem a ele, como em qualquer conversa com esse agente.
Cada uso da rede, com o que vai e para onde, está listado no [SECURITY.md](SECURITY.md).

## Contribuir

Contribuições são bem-vindas: leia antes o [CONTRIBUTING.md](CONTRIBUTING.md).
Antes do merge do seu primeiro pull request, você assina um [Acordo de Licença de Contribuidor](https://gist.github.com/LunkiBR/8a387e647b4742f1d7db0546548cd202) curto, no próprio pull request.
O copyright do seu trabalho continua seu.

Para relatar uma vulnerabilidade, use o [relato privado de vulnerabilidade](../../security/advisories/new), nunca uma issue pública.

## Licença

O Bedrock é software livre sob a [GNU Affero General Public License v3.0](LICENSE).
Componentes de terceiros mantêm as próprias licenças, listadas no [NOTICE](NOTICE).

O Bedrock é um projeto independente.
Não tem relação com a Amazon Web Services (Amazon Bedrock), a Mojang ou a Microsoft (Minecraft Bedrock Edition), a Anthropic, a OpenAI ou o Obsidian.
