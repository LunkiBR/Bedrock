<div align="center">

<img src=".github/readme/icone.png" alt="" width="96" height="96">

# Bedrock

**Explain once. Your AI remembers.**

![Status](https://img.shields.io/badge/status-early%20access-8b7cf6)
![Platforms](https://img.shields.io/badge/Windows%20app%20%C2%B7%20macOS%20from%20source-3a3a44)
![MCP](https://img.shields.io/badge/MCP-local%20server-3a3a44)
![Local-first](https://img.shields.io/badge/data-on%20your%20disk-3a3a44)
![License](https://img.shields.io/badge/license-AGPL--3.0-3a3a44)

[What makes it different](#what-makes-bedrock-different) · [Install](#install) · [Status](#status) · [Privacy](#privacy) · [Contributing](#contributing) · [Português](README.pt-BR.md)

</div>

Bedrock is a local-first app and MCP server for managing a **knowledge base in Markdown** that your AI agents read and write.
You organize your life in fronts (work, school, clients, personal), each front in projects, each project in notes, and your agent works on that base like someone who knows everything you have already decided.
You can use it to:

* Give your agent a second brain it reads and writes, with decisions, open items and people
* Organize the context of your work (clients, projects, school) so the AI answers without you pasting anything
* Leave Obsidian without losing a note, with the migration done by your own agent

Your data is real folders and files on your disk: notes in `.md` and each project's state in JSON.
The MCP server is local and answers in tens of milliseconds, even with the app closed.

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/inicio-escuro.webp">
  <img src=".github/readme/inicio-claro.webp" alt="Bedrock home screen showing the fronts Personal, AI Collective, Masters and Clients alongside active projects" width="880">
</picture>

</div>

> [!NOTE]
> **Early access.**
> Bedrock is used every day and is opening up little by little, starting in Brazil: the app speaks Portuguese and English.
> Expect rough edges, and tell us about them in [Discussions](../../discussions) or in an [issue](../../issues/new/choose).
> To hear about new versions, click **Watch**, then **Custom**, then **Releases**.

## What makes Bedrock different

You explain your project to your AI, it does great work, and the next session starts from zero.
Note apps were made for people to read.
Agents need something else: what is true now, what was replaced, and where each thing lives, without reading every file on every question.
Bedrock is designed around that:

- 🧭 **Truth has a validity:** decisions, facts and open items go on a timeline, and a new decision replaces the old one instead of sitting next to it. Search returns what holds now and warns you when another section of the note changes the answer.
- 🎯 **The project is already in the conversation:** with the optional Claude Code hook, the project's state (decisions, facts and open items, in about 1,500 tokens) enters the context when a session opens. The agent starts knowing what was decided and what is still open, without reading your notes.
- 🔎 **Search by passage, not by file:** full text plus local vectors, in tens of milliseconds and with no API call. The agent gets only the passage that answers.
- 🗺️ **Fronts, projects and people:** work, school, clients and personal become fronts with projects, notes, sources and a timeline. A person is a single record, with several aliases and a different role in each context.
- 🤝 **The agent organizes, you decide:** it creates, moves (updating links), renames (keeping the old name as an alias) and archives. Every write shows what changed, what gets deleted goes to a reversible trash, known passwords and keys are blocked before they reach the disk, and anything uncertain becomes a card for you to confirm or discard.
- 🗂️ **Leave Obsidian without risk:** your own agent reads your vaults, talks with you and reorganizes everything. Your vaults are never changed.
- 📁 **Real files, only yours:** Markdown in folders and JSON on your disk, no account, and the server works with the app closed. If you stop using Bedrock, your notes are still yours. Everything that can touch the network is listed in [SECURITY.md](SECURITY.md).
- ☁️ **A cloud only if you want one, and yours:** run one more copy on your own server, and Claude on your phone or an agent that only has a browser can read and write with your computer off. The app shows who can enter and everything they saved, with undo. See [CLOUD.md](CLOUD.md).
- 🔌 **Works with your agent:** Claude Desktop, Claude Code, Codex and Antigravity, and the tools that build on Antigravity, such as T3. The desktop app (tree, graph, search with <kbd>Ctrl</kbd> <kbd>K</kbd>, light and dark themes, local profiles) sees the same base.

## Install

The easiest way: ask your AI agent (Claude Code, Codex or another one that can run commands) to do it for you.

> Install Bedrock from https://github.com/LunkiBR/Bedrock following its INSTALL.md.

The agent reads [INSTALL.md](INSTALL.md), asks you a few questions and installs everything.

To do it by hand, you need [Node.js](https://nodejs.org) 24 or newer and Git, and an agent with MCP: Claude Desktop, Claude Code or Codex.

```bash
git clone https://github.com/LunkiBR/Bedrock.git bedrock
cd bedrock
node scripts/instalar.mjs --com-app
```

The installer creates your base in a `Bedrock` folder in your user folder, registers Bedrock in the agents it finds, tests everything and builds the app.
Then restart your agent and ask: *use bedrock's orientar*.
If the map of your base shows up, it worked.

- **Windows:** use `--pacote` instead of `--com-app` and open `app\dist\Bedrock-Setup-<version>.exe` to install the app with a Start menu shortcut.
  The app is not signed yet, so Windows warns you: click **More info**, then **Run anyway**.
  From then on it updates itself.
- **macOS:** the app runs from source with `cd ~/bedrock/app && npm run dev`, and you update it with `git pull`.
  The MCP server and your agent work without the app.

### Bedrock Notes, the plugin for Claude Code (optional)

With Bedrock installed, Bedrock Notes adds four skills: resume a project, save what a session produced, change a decision and find out why Bedrock is not answering.
Run these inside Claude Code:

```text
/plugin marketplace add LunkiBR/Bedrock
/plugin install bedrock-notes@bedrock
```

Then open a new session and ask, for example, *resume my project*.
The plugin has only the skills: your base stays in your folder, and the tools come from the Bedrock installed on your computer.

## Status

| Works today | Coming next |
|---|---|
| Desktop app for Windows; on macOS it runs from source | A one-click install for macOS |
| Local MCP server with search, writes and review | MCP tools with English names and English-aware search |
| App in Portuguese and English | Importers for any Markdown folder, Notion and Claude Code sessions |
| Obsidian migration | A first-run flow that gets you to value in minutes |
| Automatic updates on Windows, with a beta channel | Buttons in the app to connect each AI client |
| Optional cloud on your own server, with sync and access per agent | The agents' site in English |
| CI on Windows, macOS and Linux for every change | |

## Privacy

Bedrock has no online account and no server of ours.
Your notes stay in a folder on your disk, and the local server listens only on `127.0.0.1`.
Bedrock never uploads your notes on its own: they leave your computer only if you connect the app to [a server of yours](CLOUD.md), and only to that server.
Two things reach the network automatically: the installed Windows app checks this repository's Releases for a new version when it opens and every hour, without any token, and the search model is downloaded once from Hugging Face the first time you search.
Neither sends your notes.
Your AI agent sees what Bedrock's tools return to it, as in any conversation with that agent.
Every network call, with what it sends and where, is listed in [SECURITY.md](SECURITY.md).

## Contributing

Contributions are welcome: read [CONTRIBUTING.md](CONTRIBUTING.md) first.
Before your first pull request is merged, you sign a short [Contributor License Agreement](https://gist.github.com/LunkiBR/8a387e647b4742f1d7db0546548cd202), right in the pull request.
You keep the copyright of your work.

To report a vulnerability, use [private vulnerability reporting](../../security/advisories/new), never a public issue.

## License

Bedrock is free software under the [GNU Affero General Public License v3.0](LICENSE).
Third-party components keep their own licenses, listed in [NOTICE](NOTICE).

Bedrock is an independent project.
It is not affiliated with Amazon Web Services (Amazon Bedrock), Mojang or Microsoft (Minecraft Bedrock Edition), Anthropic, OpenAI or Obsidian.
