---
name: save
description: Saves to Bedrock what this session produced (decisions, facts and open items), so the next one starts knowing it. Use when the person asks to save, record, remember or wrap up the session.
---

# Save the session

Needs the Bedrock tools. If they are not in the session, use the `connect` skill.

1. Go over the session and separate, by project, decisions, facts and open items. When a decision changed, follow the `decision` skill.
2. Call `escopo()` on each project to see what is already recorded, and `anotar()` only what is missing: one record per statement, with the date and, for open items, the next step. Use `quem="dono"` only for what the person said; leave `quem` out for what you read or concluded.
3. If the session settled an open item, record the result with `substitui` and its id.
4. Only when there is a story that does not fit in records, such as a long investigation, create a note with `escrever()`.

Leave out what the code or the git history already says, temporary state, and any password, token or key.
Write the records in the language the project already uses in Bedrock.
Ask only if you cannot tell which project it is. Answer with what you saved and where.
