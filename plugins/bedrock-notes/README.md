# Bedrock Notes

Skills for [Bedrock](https://github.com/LunkiBR/Bedrock), the memory your AI agents share: decisions, facts and open items per project, in files on your computer.
The plugin has only instructions for Claude, in four Markdown files.
It has no hook, no MCP server and no script, and it installs nothing by itself.

## Install the plugin

In Claude Code:

```text
/plugin marketplace add LunkiBR/Bedrock
/plugin install bedrock-notes@bedrock
```

Then open a new session.

## Before you start

The plugin needs Bedrock installed on the same computer, because the tools it uses come from Bedrock's local MCP server.
If you do not have it yet, ask Claude: *help me install Bedrock*.
Claude shows you the commands, and you run them or ask Claude to run them.

It works in Claude Code and Claude Desktop on that computer.
On claude.ai, on the phone and in cloud sessions, the Bedrock of your computer is out of reach.

## Skills

| Skill | What it does |
|---|---|
| `/bedrock-notes:resume` | Reads a project's state and says where it stopped, what is blocked and the next step. It changes nothing. |
| `/bedrock-notes:save` | Saves the decisions, facts and open items of the session. |
| `/bedrock-notes:decision` | Records a decision and marks the old one as replaced. |
| `/bedrock-notes:connect` | Helps you install Bedrock, or finds out why Claude does not see it. |

## Examples

1. *Where did we stop on the Website project?*
   Claude reads the project in Bedrock and answers with the last changes, what is late and the next step.
2. *We decided to publish on Fridays instead of Mondays. Record it.*
   Claude finds the old decision, records the new one in its place and tells you what changed.
3. *Save what came out of this session.*
   Claude separates decisions, facts and open items, skips what is already recorded and lists what it saved.
4. *Why is Bedrock not showing up here?*
   Claude checks how Bedrock is registered and tells you the cause and the fix.

## Privacy

The plugin collects nothing and sends nothing to the Bedrock project.
Your notes stay in the Bedrock folder on your computer.
What Bedrock's tools return enters your conversation with Claude, so Anthropic processes it under the terms of your Claude account.
Everything Bedrock itself can send over the network is listed in [SECURITY.md](https://github.com/LunkiBR/Bedrock/blob/main/SECURITY.md).

## Problems and support

- **Claude says the Bedrock tools are missing:** open a new session. If they are still missing, use `/bedrock-notes:connect`.
- **Bedrock is registered but fails to start:** check that `node -v` is 24 or newer.
- **Bedrock shows an empty base:** your base folder may have been moved or deleted. Use `/bedrock-notes:connect`.
- **Something else:** open an issue at https://github.com/LunkiBR/Bedrock/issues.
- **A security problem:** follow [SECURITY.md](https://github.com/LunkiBR/Bedrock/blob/main/SECURITY.md) and do not open a public issue.

## License

AGPL-3.0-only.
Bedrock is an independent project and is not affiliated with Anthropic or with Amazon Web Services (Amazon Bedrock).
