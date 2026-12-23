# Bedrock in the cloud (optional)

[Português](CLOUD.pt-BR.md)

Bedrock works entirely on your computer, and nothing here is needed to use it.
If you want your agents to read and write your base while your computer is off, you can run one more copy of it on a server of yours.
There is no Bedrock-run server: the only copy is the one you install.

With it you get:

- **The same MCP from anywhere:** Claude on your phone, or on another computer, reads and writes with its own key.
- **A site for agents that only have a browser:** they sign in with a name and a password, read what they need and deliver plain text. An AI on your server turns that text into decisions, facts and notes.
- **Sync with your computer:** both sides edit, and they merge record by record. If the same passage changed on both sides, yours stays and the app asks which one counts.
- **What arrived:** the app lists everything the agents saved, with before, after, who said it and undo.

## What you need

- A Linux server with Docker, 2 GB of free memory and a domain name pointing to it.
- A reverse proxy with HTTPS in front. The steps below use [Caddy](https://caddyserver.com), which gets the certificate by itself.

## Install the server

```bash
git clone https://github.com/LunkiBR/Bedrock.git bedrock && cd bedrock
docker build -f nuvem/Dockerfile -t bedrock-nuvem .
mkdir -p dados/config
echo '{ "nome": "Rita", "nomes": ["Rita Prado"] }' > dados/config/dono.json
sudo chown -R 1000:1000 dados
docker run -d --name bedrock-nuvem --restart unless-stopped --init \
  --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges --memory 2g \
  -p 127.0.0.1:8080:8080 -v "$PWD/dados:/dados" \
  -e BEDROCK_ENDERECO=bedrock.example.com bedrock-nuvem
```

Change `Rita` and `Rita Prado` to your name: it tells the server whose base this is, and stops an agent from signing as you.
Your base will live in `dados/`: include it in your server's backup.
The container listens only on the server itself. Caddy is what the internet reaches:

```
bedrock.example.com {
    reverse_proxy 127.0.0.1:8080 {
        header_up CF-Connecting-IP {remote_host}
    }
}
```

> [!IMPORTANT]
> Keep the `header_up` line.
> The server uses that header to know who is typing wrong passwords and to block only that address.
> If you use another proxy, make it overwrite `CF-Connecting-IP` with the visitor's address. Behind Cloudflare, it is already filled in.

## Connect your computer

Create the key for your computer. It goes to a file, never to the screen:

```bash
docker exec bedrock-nuvem node nuvem/servidor.mjs token criar "My computer" --escopo dono --arquivo /dados/key
sudo cat dados/key && sudo rm dados/key
```

In the app, open **Settings > Cloud**, turn it on, and paste the address and the key.
The first sync sends the whole base; from then on each change takes a few seconds.
From that screen you also give access to Claude, to an agent that uses the site or to another computer, and you cut any of them at any time.

## Let the server understand delivered text (optional)

Texts delivered through the site wait in a queue until the server has an AI to read them.
Put an Anthropic API key in a file that user 1000 can read and add to the `docker run` command:

```bash
  -v /etc/bedrock-nuvem:/segredos:ro -e BEDROCK_IA_CHAVE_ARQUIVO=/segredos/ia-chave -e BEDROCK_IA_LIMITE_DIA=1
```

`BEDROCK_IA_LIMITE_DIA` is the most it can spend per day, in dollars. When it reaches the limit it stops, and the texts wait.

## Good to know

- Whoever holds a computer key (`dono`) reads the whole base. Give Claude and the agents their own access instead.
- Turning the cloud off in the app deletes nothing: your notes stay on your computer, and the copy stays on the server.
- If a sync would delete many files at once, it stops and asks you first.
- The site is in Portuguese for now.
