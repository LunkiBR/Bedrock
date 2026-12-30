---
name: decision
description: Records in Bedrock a decision that was made or changed, replacing the old one instead of leaving both. Use when the person says something was decided, changed or no longer holds.
argument-hint: "[what was decided]"
---

# Record a decision

Needs the Bedrock tools. If they are not in the session, use the `connect` skill.

1. Take the decision from the argument or from the conversation. If you cannot tell what it is, ask.
2. Call `escopo()` on the project and `buscar()` with the subject, to find the old decision and the notes that describe it.
3. Call `anotar(entidade, texto, tipo="decisao", substitui=<id of the old one>)`. The text says what holds now, the date and why. Without an old decision, leave `substitui` out and say so. Use `quem="dono"` when the person decided it.
4. Fix with `editar()` the active notes that still state the old decision. Never delete the old record.
5. If a file of the repository, such as `AGENTS.md`, states the old decision, show the change and make it if the person agrees.

When every record and edit is done, end with a message that says what holds now, what it replaced (or that there was nothing to replace) and which notes you edited.
