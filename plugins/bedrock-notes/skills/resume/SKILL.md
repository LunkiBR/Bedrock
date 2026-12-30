---
name: resume
description: Picks up a project where it stopped, from what Bedrock knows. Use when the person asks to resume, continue, catch up on or get the status of a project, or asks what to work on next.
argument-hint: "[project] [subject]"
---

# Resume the work

Needs the Bedrock tools. If they are not in the session, use the `connect` skill.

- No project: call `pendencias()` and suggest which project to start with, and why. In a repository, use the repository's project.
- A project: call `escopo(<project>)` for its state, recent decisions and open items.
- A project and a subject: also call `buscar()` with the subject, within the project.

In a repository, also read `git status` and the last commits.

Answer in the person's language, in a few lines: where it stopped, what changed last, what is blocked and the next step.
Ignore what was replaced or archived. If Bedrock and the repository disagree, say so.
