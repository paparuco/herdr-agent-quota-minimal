# Agent Quota Minimal

**Your AI limits, without another dashboard.**

A minimal status-bar mod for [Herdr](https://herdr.dev). Claude, Codex, OpenCode Go, and GitHub Copilot—together in one row.

<img src="docs/usage-bar.png" alt="One selected quota per provider: Claude weekly, Codex five-hour, OpenCode five-hour, and Copilot monthly" width="100%">

*Demo data. Percentages show quota used.*

<img src="docs/usage-details.png" alt="Choose each provider’s bar quota in the details card; Claude weekly and OpenCode five-hour are selected" width="472">

- **Quick look:** one quota per provider—5-hour by default, monthly for Copilot.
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

Hover over a pill to see all quotas, reset times, and forecasts.

Click a quota row to choose what that provider shows on the bar. Choices are saved separately—for example, **Claude: Weekly** and **OpenCode: 5-hour**.

Click the refresh icon to fetch usage again.

Meters hide first on smaller windows. Scroll horizontally with a trackpad or Shift+mouse wheel to reach the remaining providers.

**Update:** run `git pull && ./install.sh` from the checkout.

## Test

```sh
npm test
```
