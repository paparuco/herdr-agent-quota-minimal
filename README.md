# Agent Quota

A herdr mod that shows how much of your AI plan limits you've used: Claude, Codex, OpenCode Go and GitHub Copilot.

Hover over the pill in the status bar to see every limit and when it resets.

## Install

```sh
./install.sh
```

Sign in to each tool you use with its own CLI (`claude`, `codex login`, `opencode auth login`, `gh auth login`). Tools you don't use are hidden.

## Options

- `align: "right"`: put the bar on the right.

## Test

```sh
npm test
```
