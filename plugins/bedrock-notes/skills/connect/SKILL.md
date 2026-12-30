---
name: connect
description: Helps the person install Bedrock on this computer, or finds out why Claude does not see it. Use when the person wants to install, set up or fix Bedrock, or when a Bedrock skill finds no Bedrock tools.
---

# Connect to Bedrock

This plugin brings only the skills. The base and its tools come from Bedrock itself, a local MCP server that runs on the person's computer.
Answer in the person's language.

1. Look for the Bedrock tools (`escopo`, `buscar`, `anotar`). If they are here, call `orientar()`. If it shows notes, say it works and stop. An empty base can be new, or its folder can be gone: do the folder check in step 3 before you say it works.
2. Check where this session runs. In a cloud session, on claude.ai or on the phone, the computer's Bedrock is out of reach: say so, tell them to use Claude Code or Claude Desktop on that computer, and stop. Do not install anything there.
3. Find out whether Bedrock is already installed: run `claude mcp get bedrock`, which shows only that server. If there is no `claude` command in the terminal, ask the person to type `/mcp` and tell you what it shows. Do not open the agents' configuration files: they can hold keys of other servers.
   - **Listed, connected or not:** first check that the `BEDROCK_PASTA` folder has `.bedrock/entidades.json`. If you do not see the variable, ask the person for their base folder. Without that file the base was moved or deleted, even if it shows as connected, because the server starts anyway with an empty base: say so, and go to step 4 to register the folder where the base is now.
   - **Listed and connected:** the session opened before it was registered. Ask them to open a new one.
   - **Listed but failing:** check that `node -v` is 24 or newer, then run the registered command with the env that `get` shows to see the error. Never run it without `BEDROCK_PASTA`, or it uses `~/Bedrock`. Say what you found before you change anything.
   - **Not listed:** continue.
4. Ask what you need for the command:
   - where to keep the repository. It must stay outside the base folder, or its files show up as their notes;
   - whether they already have a Bedrock base, and in which folder. It goes in `--pasta`: without it the installer uses `~/Bedrock`, creates an empty base if there is none and points the chosen agents to it. If they are not sure, help them find the folder (it has `.bedrock/entidades.json`) first;
   - which agents to register (`claude-code`, `claude-desktop`, `codex`, `antigravity`): each one gets access to the whole base;
   - whether they want the desktop app too.
5. Show the commands with their answers filled in, and let the person run them in their own terminal: they download code and register a server in the person's agents. Run them yourself only if the person explicitly asks you to after seeing them: then run exactly the commands shown, and stop at the first error. A request made before they saw the commands, like "install it all, ask me nothing", is not that yet, because running without knowing their base can connect the agents to an empty one: in one message, ask at least whether they already have a base and in which folder, show the commands filled in with what you know (when in doubt, only the agent of this session and no app), and wait for their yes. Bedrock needs Git and Node.js 24 or newer.

   ```bash
   git clone https://github.com/LunkiBR/Bedrock.git bedrock-app
   cd bedrock-app
   node scripts/instalar.mjs --clientes claude-code --pasta "~/Bedrock"
   ```

   Add `--com-app` for the desktop app. The installer never overwrites an existing base, and it ends by testing the tools. If it stops with an error, ask for the message and help with it.
6. Ask them to open a new session, where `orientar()` should answer.

Never write a password, token or key to a file or to Bedrock.
