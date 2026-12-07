# Agent Quota

A herdr mod that shows how much of your AI plan limits you have used.

- **Claude Code** (5-hour, weekly and per-model limits)
- **Codex** (5-hour and weekly limits)
- **OpenCode Go** (5-hour, weekly and monthly limits)
- **GitHub Copilot** (monthly quotas)

Each tool is one small pill in the status bar. Hover over it to see every limit, when it resets, and where your current pace leads.

## Install

Needs [herdr](https://github.com/) with `herdr-app` on your PATH, and the CLIs of the tools you use, signed in:

```sh
./install.sh
```

This copies `mods/agent-quota` into `$HERDR_APP_HOME/mods/agent-quota` (default `~/.config/herdr-app`) and checks it. Run it again after a `git pull`.

Tools that aren't installed are left out of the bar.

## How it reads usage

Each provider has a helper script in `mods/agent-quota/helpers/` that asks the tool's own CLI, so you sign in once in that tool:

| Tool | Asked through | Sign in with |
|---|---|---|
| Claude | `claude` (a usage request, no prompt, no tokens) | `claude` |
| Codex | `codex app-server`, or the last session log | `codex login` |
| OpenCode Go | opencode.ai usage endpoint | `opencode auth login` |
| Copilot | `gh api /copilot_internal/user` | `gh auth login` |

For OpenCode, the helper reads the key OpenCode saved at login and sends it only to opencode.ai. It is never printed.

Readings are refreshed every few minutes. Click the refresh icon in the hover card to force one (20-second cooldown).

## Options

The mod reads these layout props:

- `providers`: list of provider ids to show, e.g. `["claude", "codex"]`. Default: all.
- `view: "card"`: show only the details card, for a panel or pane.
- `align: "right"`: right-align the bar.

Environment variables to point at other binaries or paths:

- `AGENT_QUOTA_CLAUDE`, `AGENT_QUOTA_CODEX`, `AGENT_QUOTA_GH`, `AGENT_QUOTA_OPENCODE`
- `CODEX_HOME` (default `~/.codex`)
- `OPENCODE_API_KEY`, `OPENCODE_DB`

## Layout

```
mods/agent-quota/
  main.js          the view (status bar, hover card)
  providers/       one parser per tool
  helpers/         shell scripts that ask each tool's CLI
  lib/quota.js     pure helpers: pace, reset times, caching
  icons/           provider icons
test/              unit tests for parsers and helpers
```

## Test

```sh
npm test
```

The parsers and the math are plain Node, so the tests run without herdr.
