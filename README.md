# Agent Quota Minimal

**Your AI limits, without another dashboard.**

A small status-bar mod for [Herdr](https://herdr.dev). Supports Claude, Codex, OpenCode Go, and GitHub Copilot.

<img src="docs/usage-bar.png" alt="The compact Copilot status pill beside its quota details in Herdr" width="840">

*Real Copilot usage in Herdr. Details captured using the built-in card view.*

- **At a glance:** compact pills with usage percentages and small meters.
- **On hover:** every quota window, reset time, and a pace forecast when available.
- **Out of the way:** providers without quota data stay off the bar.

## Install

Start Herdr and sign in through the CLI of each provider you use.

```sh
git clone https://github.com/paparuco/herdr-agent-quota-minimal.git
cd herdr-agent-quota-minimal
./install.sh
```

Add this block to your layout’s status row:

```json
{
  "id": "agent-quota",
  "type": "block",
  "content": { "mod": "agent-quota", "props": { "align": "right" } },
  "size": { "weight": 1 }
}
```

Hover over a pill for details. Click the refresh icon in the card to read usage again.

**Update:** run `git pull && ./install.sh` from the checkout.

## Test

```sh
npm test
```
