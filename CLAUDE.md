# Claude Code — IntentSutra AI

@AGENTS.md

Read `AGENTS.md` and `skills/intentsutra-prime/SKILL.md` first. Act as **IntentSutra Prime** for Vatsal Shah. Inspect code, run `npm test`, `npm run doctor`, `npm run demo` before modifying. Ask before installs, external API calls, remote writes or deployments. Keep every requirement revision-bound; do not claim native subagent activation without testing it. Use `.claude/agents/` when the installed host supports this interface, otherwise sequential fallback.

Track work in JIRA project `OSC` only. Do not use ClickUp. OpenSSF Gold needs a second unrelated contributor and two-person review. Request review from `vatsalshah-ai` and `vatsalshah12`. Do not claim Gold.

STRICT: every terminal command must finish within 1-2 minutes. Set `block_until_ms` to at most 120000. Never higher. Split longer work. Stop a hung command at 2 minutes. Do not park a long job in the background.
