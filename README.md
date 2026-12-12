<div align="center">

<img src=".github/readme/icone.png" alt="" width="96" height="96">

# Bedrock

**Explain once. Your AI remembers.**

A local-first second brain that your AI agents read and write through MCP.
Your fronts, projects, notes and people live in real Markdown folders on your disk, with decisions and open items in JSON and a local MCP server that answers in tens of milliseconds, even with the app closed.

![Status](https://img.shields.io/badge/status-pre--release-8b7cf6)
![Platforms](https://img.shields.io/badge/Windows%20%C2%B7%20macOS-desktop-3a3a44)
![MCP](https://img.shields.io/badge/MCP-local%20server-3a3a44)
![Local-first](https://img.shields.io/badge/data-on%20your%20disk-3a3a44)
![License](https://img.shields.io/badge/license-AGPL--3.0-3a3a44)

[Why Bedrock](#why-bedrock) · [What it does](#what-it-does) · [Status](#status) · [Privacy](#privacy) · [Contributing](#contributing) · [Português](README.pt-BR.md)

</div>

> [!NOTE]
> **Bedrock is not public yet.**
> It is used every day by a few people while it gets ready for its first public release, planned for early 2027.
> The code lands in this repository with that release.
> To hear about it, click **Watch**, then **Custom**, then **Releases**, or say hello in [Discussions](../../discussions).

## Why Bedrock

You explain your project to your AI, it does great work, and the next session starts from zero.
Note apps were made for people to read.
Agents need something else: what is true now, what was replaced, and where each thing lives, without reading every file on every question.

| | Typical note app | Bedrock |
|---|---|---|
| **Where data lives** | Local Markdown | Local Markdown in real folders, plus project state in JSON |
| **How the agent finds things** | Reading files one by one | Hybrid search by passage, in tens of milliseconds |
| **Decisions** | Old and new side by side in loose text | A timeline with validity: the new one replaces the old |
| **People** | One note per nickname | One canonical person, with aliases and roles per context |
| **Organizing** | By hand | The agent creates, moves, renames and archives, with undo |
| **Doubts** | Stay hidden | Become cards you confirm or discard |

## What it does

- **A map of your life in fronts:** work, school, clients, personal. Each front holds projects, and each project holds notes, sources and a timeline.
- **Search built for agents:** full text plus local vectors, with a warning when another section of the note changes the answer.
- **Safe writes by the agent:** every write is atomic, shows what changed, and blocks passwords and keys before they reach the disk.
- **Guided migration from Obsidian:** your own agent studies your vaults, talks with you and reorganizes everything. Your vaults are never changed.
- **Review in cards:** uncertain or contested claims show up in a deck for you to confirm, fix or discard.
- **Desktop app:** a tree of fronts and projects, a graph, search with <kbd>Ctrl</kbd> <kbd>K</kbd> (<kbd>⌘</kbd> <kbd>K</kbd> on Mac), light and dark themes, local profiles, and read-only GitHub.
- **Works with your agent:** Claude Desktop, Claude Code and Codex today, with more clients planned.

## Status

| Done and in daily use | Before the public release |
|---|---|
| Desktop app for Windows and macOS | One-step install: you ask your AI and it installs Bedrock for you |
| Local MCP server with search, writes and review | English across the app and the MCP tools (Portuguese stays) |
| Obsidian migration | Importers for any Markdown folder, Notion and Claude Code sessions |
| Automatic updates with a beta channel | A first-run flow that gets you to value in minutes |
| CI on Windows and macOS for every change | A public update feed and a leak-checked code release |

## Privacy

Bedrock has no cloud and no online account.
Your notes stay in a folder on your disk, and the local server listens only on `127.0.0.1`.
Bedrock never uploads your notes on its own.
Two things reach the network automatically: the app checks GitHub Releases for a new version when it opens and every hour, and the search model is downloaded once from Hugging Face the first time you search.
Neither sends your notes.
Your AI agent sees what Bedrock's tools return to it, as in any conversation with that agent.
Every network call, with what it sends and where, is listed in [SECURITY.md](SECURITY.md).

## Contributing

Contributions are welcome once the code is public: read [CONTRIBUTING.md](CONTRIBUTING.md) first.
Before your first pull request is merged, you sign a short [Contributor License Agreement](https://gist.github.com/LunkiBR/8a387e647b4742f1d7db0546548cd202), right in the pull request.
You keep the copyright of your work.

To report a vulnerability, use [private vulnerability reporting](../../security/advisories/new), never a public issue.

## License

Bedrock is free software under the [GNU Affero General Public License v3.0](LICENSE).
Third-party components keep their own licenses, listed in [NOTICE](NOTICE).

Bedrock is an independent project.
It is not affiliated with Amazon Web Services (Amazon Bedrock), Mojang or Microsoft (Minecraft Bedrock Edition), Anthropic, OpenAI or Obsidian.
