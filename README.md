# Agent Quota Minimal

AI plan usage, quietly in your Herdr status bar.

Claude · Codex · OpenCode Go · GitHub Copilot

<img src="docs/usage-bar.png" alt="Copilot usage at 35% in Herdr’s bottom-right status bar" width="280">

## Install

Requires [Herdr](https://herdr.dev) and the CLI for each provider you use.

```sh
git clone https://github.com/paparuco/herdr-agent-quota-minimal.git
cd herdr-agent-quota-minimal
./install.sh
```

Sign in through each provider’s CLI. Providers without quota data stay hidden.

## Use

Add `agent-quota` to your Herdr status-bar layout. Set its props to `{ "align": "right" }` to align the pills to the right.

Hover over a pill to see all limits and reset times.

## Test

```sh
npm test
```
