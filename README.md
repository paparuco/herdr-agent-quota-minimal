# Agent Quota Minimal

**Your AI limits, without another dashboard.**

A minimal status-bar mod for [Herdr](https://herdr.dev). Claude, Codex, OpenCode Go, and GitHub Copilot—together in one row.

<img src="docs/usage-bar.png" alt="Claude’s multiple quota windows alongside Codex, OpenCode Go, and Copilot in Herdr" width="100%">

*Demo data. Percentages show quota used.*

- **All your limits:** every quota window, including Claude’s per-model limits.
- **Wide, not tall:** fills the available horizontal space while keeping a compact height.
- **No clutter:** providers without quota data stay hidden.

## Install

Start Herdr and sign in through the CLI of each provider you use.

```sh
git clone https://github.com/paparuco/herdr-agent-quota-minimal.git
cd herdr-agent-quota-minimal
./install.sh
```

## Layout

Add this block to your layout’s status row:

```json
{
  "id": "agent-quota",
  "type": "block",
  "content": { "mod": "agent-quota", "props": { "align": "right" } },
  "size": { "weight": 1 },
  "min": 0
}
```

Give the other blocks in that row fixed `size.px` widths. Leave `agent-quota` as the only block with `size.weight`.

## Usage

Hover over a pill for reset times and usage forecasts. Click the refresh icon in the card to fetch usage again.

Meters hide first on smaller windows. Scroll horizontally with a trackpad or Shift+mouse wheel to reach the remaining quotas.

**Update:** run `git pull && ./install.sh` from the checkout.

## Test

```sh
npm test
```
