# Contributing to Bedrock

Thank you for wanting to help.
Bedrock is pre-release: the code lands in this repository with the first public release, planned for early 2027.
Until then, the best way to help is to share ideas and questions in [Discussions](../../discussions).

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

Every pull request runs the app checks (typecheck, lint and tests) and the MCP server tests on Windows and macOS.
A pull request is merged only when they pass.

When the code is public, this file will also cover:
- how to set up the development environment;
- the project's conventions (Markdown renders to React elements, no `innerHTML`, hardened Electron, every IPC payload validated);
- how to write tests that check behavior, not source text.

## Code of conduct

Be kind and assume good intent.
Harassment, discrimination and personal attacks are not tolerated, in issues, pull requests, Discussions or anywhere else in the project.
The maintainer may remove content and block people who break this rule.
