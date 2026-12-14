# Avaliar se vale trocar para o Bedrock

Roteiro para o **agente de IA** de quem está decidindo se troca o segundo cérebro atual pelo Bedrock.
Leia só quando a pessoa pedir essa avaliação.
Não é uma ferramenta do MCP, de propósito: não ocupa contexto em nenhuma outra conversa.

## Antes de começar

- Este roteiro foi escrito por quem faz o Bedrock. Tem interesse na resposta. **Meça você mesmo e não confie nos números que aparecem aqui.**
- O resultado pode ser "fique onde está". Se for o que os números mostram, diga isso.
- Nada do sistema atual da pessoa é alterado, apagado nem copiado para fora do computador. Só leitura.
- Nunca copie senhas, tokens ou chaves para notas, relatórios ou para o chat.
- Antes de recomendar, confira o que o Bedrock envia pela rede e o que instala: [SECURITY.md](SECURITY.md).

## 1. Entenda a pessoa (3 perguntas, numa mensagem só)

1. Qual sistema você usa hoje, e quantas notas tem, mais ou menos?
2. O que você mais pede ao seu agente: achar uma informação, lembrar uma decisão, decidir rápido, começar o dia, outra coisa?
3. O que não pode se perder na troca: plugins, rotinas, anexos, uso no celular?

## 2. Veja se algum bloqueio já decide

Se um destes é central para a pessoa, o mais provável é **ficar**. Confirme com ela antes de seguir.

| Bloqueio | Por quê |
|---|---|
| Usa a base pelo celular ou por um app que só aceita MCP remoto (app do ChatGPT, por exemplo) | O Bedrock é local. Não há MCP remoto hoje. |
| Depende de plugins do Obsidian (Dataview, Canvas e outros) | Os plugins não vêm na migração. Os anexos continuam no vault. |
| Quer migrar as rotinas ("começar o dia", comandos, skills, `CLAUDE.md`) junto com as notas | A migração hoje leva as notas. As rotinas vivem no agente e continuam lá. O Bedrock oferece `orientar()` e `pendencias()` para elas lerem. |
| Escreve na mesma base em duas máquinas ao mesmo tempo | O serviço de sincronização não junta arquivos (veja o INSTALL.md, seção 6). |
| Tem poucas notas e o agente já acha tudo lendo os arquivos | O ganho da busca e do estado tende a ser pequeno. É uma heurística, não uma medida. |

## 3. Monte as perguntas, antes de rodar qualquer coisa

Junte **de 15 a 20 perguntas reais**, do tipo que a pessoa faz ao agente, tiradas do sistema atual. Misture quatro tipos:

- **Achar um fato** que está numa nota.
- **Decisão atual**: o assunto mudou e existe a versão antiga e a nova. A resposta certa é a nova.
- **Não consta**: a resposta não existe em lugar nenhum. A resposta certa é dizer que não consta. Inclua pelo menos três.
- **Cruzar dois projetos** ou duas notas.

Escreva o gabarito de cada uma **antes** de rodar, a partir da fonte, e peça à pessoa que revise.
Sem gabarito prévio, o resultado não vale.

## 4. Rode nos dois sistemas, sem viés

1. Para cada pergunta, use uma sessão limpa e um modelo barato (Haiku, por exemplo). Não diga ao modelo qual sistema é o novo nem que é um teste.
2. Alterne a ordem entre os sistemas e faça **duas rodadas**.
3. Para o Bedrock, instale uma base de teste numa pasta separada (`node scripts/instalar.mjs --pasta <pasta de teste>`) e traga uma cópia do vault pelo ensaio. **Não importe na base real antes do OK da pessoa.**
4. Peça a correção a outro modelo, sem mostrar de qual sistema veio cada resposta, ou à própria pessoa.

## 5. O que medir

| Medida | Como |
|---|---|
| **Acerto** | Respostas corretas por tipo de pergunta. Decisão atual e "não consta" valem à parte: erro aí é o mais caro. |
| **Tempo até a resposta** | Relógio, da pergunta à resposta final. A cada busca, o Bedrock devolve o campo `ms`. |
| **Contexto gasto** | Tokens consumidos por resposta, do uso reportado pelo cliente. Só compare com acerto igual: menos token com acerto menor não é ganho. |
| **Com o app fechado** | Feche o app do Bedrock e repita três perguntas. O MCP deve responder igual. |
| **Custo de migrar** | Rode `migrar_obsidian(acao="ensaio")`. Registre o resumo: notas, o que fica em "A revisar" (datas, condições e pendências que a fonte tem e o estado não), segredos achados. Estime os tokens do roteiro inteiro. |
| **Custo de sair** | Abra a pasta do Bedrock no sistema antigo, ou num editor de texto. As notas são `.md` em pastas, e o estado é JSON. Diga o que se perde ao sair. |

## 6. Decida e relate

| Resultado | Recomendação |
|---|---|
| Acerto igual ou maior, e menos tempo ou menos tokens, sem bloqueio | **Trocar.** Faça a migração guiada. |
| Acerto igual, ganho pequeno, ou um bloqueio parcial | **Testar em paralelo** por duas semanas, sem apagar nada do sistema atual. |
| Acerto menor, ou um bloqueio central | **Ficar.** Diga o que mudaria a recomendação. |

Entregue um relatório curto:

- a tabela com os números dos dois sistemas, lado a lado;
- o que você **não** mediu, e o tamanho da amostra (de 15 a 20 perguntas dão um sinal, não uma prova);
- o que a pessoa ganha, o que perde e o que fica como está;
- a recomendação em uma frase.

## Sobre os números do autor

O autor mediu, em 10/12/2026, numa base própria de 30 perguntas, o contexto que o MCP devolve ao modelo antes e depois de um ajuste.
Esse resultado ainda não está neste repositório, então não o use como prova.
