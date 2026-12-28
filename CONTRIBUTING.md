# Contributing to Bedrock

Thank you for wanting to help.
Bedrock is in early access, so the best help right now is trying it and telling us what broke or confused you, in [Discussions](../../discussions) or an issue.

## Before you start

- **Small fixes** (typos, docs, a clear bug with a test): open a pull request directly.
- **Anything bigger** (a feature, a new importer, a change to how data is stored): open a Discussion or an issue first, so we agree on the approach before you spend time on it.
- **Security issues:** never in public. Use [private vulnerability reporting](../../security/advisories/new). See [SECURITY.md](SECURITY.md).

## Contributor License Agreement

Before your first pull request is merged, you sign the [Bedrock Individual Contributor License Agreement](https://gist.github.com/LunkiBR/8a387e647b4742f1d7db0546548cd202).
A bot comments on your pull request with a link; signing takes one click with your GitHub account, and it covers all your future contributions.

In plain words:
- You keep the copyright of your work. The agreement is a license, not a transfer.
- You allow the maintainer to distribute your contribution under the AGPL-3.0 and also under other licenses, including commercial ones.
  This is what lets the project offer paid editions later (for example, a version for teams) while the open-source version stays AGPL-3.0.
- You confirm the contribution is yours to give.

The agreement is adapted from the Apache Software Foundation's Individual CLA.
Read the full text before signing.

## How changes are checked

Every pull request runs the app checks (typecheck, lint and tests) and the MCP server tests on Windows, macOS and Linux.
It also installs the previous version, updates it to yours and opens the app, on the three systems (`node app/scripts/testar-instalador.mjs`).
A pull request is merged only when they pass.

To run the checks yourself: `cd app && npm ci && npm run check`, and `cd mcp && npm ci && npm test` (Node.js 24 or newer).

Conventions the review will ask for:
- Markdown renders to React elements: no `innerHTML`, `dangerouslySetInnerHTML` or `eval`.
- Electron stays hardened (context isolation, sandbox, no Node in the renderer), and every payload that crosses IPC is validated with zod.
- Every user-facing string exists in Portuguese and English.
- Tests check behavior through a public interface, not the text of the source.

## Code of conduct

Be kind and assume good intent.
Harassment, discrimination and personal attacks are not tolerated, in issues, pull requests, Discussions or anywhere else in the project.
The maintainer may remove content and block people who break this rule.
