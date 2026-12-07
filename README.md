# Agent Quota Minimal

**Your AI limits, without another dashboard.**

A small status-bar mod for [Herdr](https://herdr.dev). Supports Claude, Codex, OpenCode Go, and GitHub Copilot.

<img src="docs/usage-bar.png" alt="Claude’s multiple quota windows alongside Codex, OpenCode Go, and Copilot in Herdr" width="840">

*Demo readings from the real mod in an isolated Herdr window.*

- **At a glance:** one pill per provider, with every quota window labelled.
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
  "size": { "weight": 1 },
  "min": 0
}
```

Give sibling controls fixed `size.px` widths and keep this as the row’s only weighted block. It takes all remaining width.

Hover over a pill for details. Click the refresh icon in the card to read usage again.

On smaller windows, meters give way first. Scroll horizontally with a trackpad or Shift+mouse wheel to reach the remaining quotas.

**Update:** run `git pull && ./install.sh` from the checkout.

## Test

```sh
npm test
```
