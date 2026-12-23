# Security policy

## Reporting a vulnerability

Please do not open a public issue for a security problem.
Report it through GitHub's [private vulnerability reporting](../../security/advisories/new): only the maintainer sees it.

Include what you found, how to reproduce it, and what an attacker could do with it.
You will get an answer within 7 days.
If the report is confirmed, the fix ships in a release, and you are credited in the advisory unless you prefer otherwise.

## Supported versions

Bedrock is in early access.
Only the latest stable release receives security fixes.

## How Bedrock treats your data

- Bedrock has no online account and no server of ours. Your data lives in a folder on your disk.
- The local server listens only on `127.0.0.1`.
- Bedrock never uploads your notes on its own. The [optional cloud](CLOUD.md) is off until you connect the app to a server you installed.
- Secrets you configure (tokens, API keys) are stored with the operating system's protection. The one exception is the cloud key on macOS and Linux: a file that only your user can read.

## What reaches the network

| When | Where | What is sent |
|---|---|---|
| The installed Windows app is open | This repository's GitHub Releases | A check for a new version when the app opens and every hour, without any token. Beta versions only if you turn on "Get beta versions". As with any download, GitHub sees your IP address. |
| The first search that uses vectors | Hugging Face | Nothing of yours: the `multilingual-e5-small` model is downloaded once and cached. |
| Your AI agent reads your base | Your agent's AI provider | What Bedrock's tools return to the agent, as in any conversation with it. |
| You set an AI key for the claim splitter (Porteiro) and run it | Anthropic, OpenAI or Google, whichever you chose | The text of the notes it splits into claims. It never runs on its own. |
| You test that key in Settings | The same provider | The key, to validate it. |
| You connect a GitHub token in the app | `api.github.com` | Read-only requests to the repositories you connected. |
| You set a document reader URL | The server you configured | Scanned pages and images of the sources you add, to read their text |
| You connect the app to the cloud in Settings > Cloud | The server you installed, at the address you typed | Your Bedrock folder (notes, sources up to 40 MB, state and history) and the key of this computer. It syncs a few seconds after each change until you turn it off. |
| Someone delivers text through the site of that server, and you gave it an AI key | Anthropic, from your server | The delivered text and the parts of your base needed to file it. |
| You explicitly click "Send feedback" | The project's feedback endpoint (shown before sending) | Your message, optional contact, app/OS version and, only if you check the box, recent error logs (shown in full JSON before sending, with known secrets stripped). |

Bedrock is an independent project and is not affiliated with Amazon Web Services (Amazon Bedrock), Mojang or Microsoft (Minecraft Bedrock Edition), Anthropic, OpenAI or Obsidian.
