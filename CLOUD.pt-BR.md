# Bedrock na nuvem (opcional)

[English](CLOUD.md)

O Bedrock funciona inteiro no seu computador, e nada daqui é necessário para usar.
Se você quer que os seus agentes leiam e anotem na sua base com o computador desligado, pode ter mais uma cópia dela num servidor seu.
Não existe servidor do Bedrock: a única cópia é a que você instala.

Com ela, você tem:

- **O mesmo MCP de qualquer lugar:** o Claude do celular, ou de outro computador, lê e anota com a própria chave.
- **Um site para agentes que só têm navegador:** eles entram com nome e senha, leem o que precisam e entregam texto livre. Uma IA no seu servidor transforma esse texto em decisões, fatos e notas.
- **Sincronia com o seu computador:** os dois lados editam e se juntam registro por registro. Se o mesmo trecho mudou nos dois, fica o seu, e o app pergunta qual vale.
- **O que chegou:** o app lista tudo o que os agentes gravaram, com antes, depois, quem disse e desfazer.

## O que precisa

- Um servidor Linux com Docker, 2 GB de memória livre e um domínio apontando para ele.
- Um proxy com HTTPS na frente. Os passos abaixo usam o [Caddy](https://caddyserver.com), que tira o certificado sozinho.

## Instalar o servidor

```bash
git clone https://github.com/LunkiBR/Bedrock.git bedrock && cd bedrock
docker build -f nuvem/Dockerfile -t bedrock-nuvem .
mkdir -p dados/config
echo '{ "nome": "Rita", "nomes": ["Rita Prado"] }' > dados/config/dono.json
sudo chown -R 1000:1000 dados
docker run -d --name bedrock-nuvem --restart unless-stopped --init \
  --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges --memory 2g \
  -p 127.0.0.1:8080:8080 -v "$PWD/dados:/dados" \
  -e BEDROCK_ENDERECO=bedrock.exemplo.com bedrock-nuvem
```

Troque `Rita` e `Rita Prado` pelo seu nome: é assim que o servidor sabe de quem é a base e impede um agente de assinar como você.
A sua base vai morar em `dados/`: inclua a pasta no backup do servidor.
O contêiner escuta só dentro do servidor. Quem a internet alcança é o Caddy:

```
bedrock.exemplo.com {
    reverse_proxy 127.0.0.1:8080 {
        header_up CF-Connecting-IP {remote_host}
    }
}
```

> [!IMPORTANT]
> Mantenha a linha `header_up`.
> É por esse cabeçalho que o servidor sabe quem está errando a senha e bloqueia só aquele endereço.
> Em outro proxy, faça com que ele troque o `CF-Connecting-IP` pelo endereço do visitante. Atrás do Cloudflare, ele já vem preenchido.

## Ligar o seu computador

Crie a chave do seu computador. Ela vai para um arquivo, nunca para a tela:

```bash
docker exec bedrock-nuvem node nuvem/servidor.mjs token criar "Meu computador" --escopo dono --arquivo /dados/chave
sudo cat dados/chave && sudo rm dados/chave
```

No app, abra **Configurações > Nuvem**, ligue e cole o endereço e a chave.
A primeira sincronia leva a base inteira; depois, cada mudança leva alguns segundos.
Nessa mesma tela você dá acesso ao Claude, a um agente que usa o site ou a outro computador, e corta qualquer um deles quando quiser.

## Fazer o servidor entender o texto entregue (opcional)

Os textos entregues pelo site esperam numa fila até o servidor ter uma IA para ler.
Ponha uma chave de API da Anthropic num arquivo que o usuário 1000 consiga ler e some ao comando `docker run`:

```bash
  -v /etc/bedrock-nuvem:/segredos:ro -e BEDROCK_IA_CHAVE_ARQUIVO=/segredos/ia-chave -e BEDROCK_IA_LIMITE_DIA=1
```

`BEDROCK_IA_LIMITE_DIA` é o máximo que ela gasta por dia, em dólares. Ao chegar no limite ela para, e os textos esperam.

## Bom saber

- Quem tem uma chave de computador (`dono`) lê a base inteira. Dê ao Claude e aos agentes o acesso próprio deles.
- Desligar a nuvem no app não apaga nada: as notas ficam no computador, e a cópia fica no servidor.
- Se uma sincronia fosse apagar muitos arquivos de uma vez, ela para e pergunta antes.
