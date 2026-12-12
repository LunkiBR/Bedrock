# Security policy

## Reporting a vulnerability

Please do not open a public issue for a security problem.
Report it through GitHub's [private vulnerability reporting](../../security/advisories/new): only the maintainer sees it.

Include what you found, how to reproduce it, and what an attacker could do with it.
You will get an answer within 7 days.
If the report is confirmed, the fix ships in a release, and you are credited in the advisory unless you prefer otherwise.

## Supported versions

Bedrock is pre-release.
Once public, only the latest stable release receives security fixes.

## How Bedrock treats your data

- Bedrock has no cloud and no online account. Your data lives in a folder on your disk.
- The local server listens only on `127.0.0.1`.
- Nothing is sent anywhere by default. Optional features that use the network (for example, checking for updates or reading GitHub with your own token) are listed one by one in this file when the code lands, with what they send and where.
- Secrets you configure (tokens, API keys) are stored with the operating system's protection (DPAPI on Windows, the Keychain on macOS), never in plain text.

Bedrock is an independent project and is not affiliated with Amazon Web Services (Amazon Bedrock), Mojang or Microsoft (Minecraft Bedrock Edition), Anthropic, OpenAI or Obsidian.
