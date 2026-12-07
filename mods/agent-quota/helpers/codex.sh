#!/bin/sh
# Prints Codex's rate limits: "rpc" and the account/rateLimits/read reply from
# `codex app-server`, or, when that can't answer, "log" and the newest rate-limit
# snapshot in Codex's session logs. Codex signs in itself; no model is asked anything.
#
# Exit: 0 printed one of them, 3 nothing to print (never signed in, no session yet),
# 127 codex not found. Set AGENT_QUOTA_CODEX to use another binary.

CODEX=$(command -v "${AGENT_QUOTA_CODEX:-codex}" 2>/dev/null) || exit 127
dir=$(mktemp -d) || exit 1
pid=
trap 'exec 3>&-; [ -n "$pid" ] && kill "$pid" 2>/dev/null; rm -rf "$dir"' EXIT
mkfifo "$dir/in" || exit 1
"$CODEX" app-server <"$dir/in" >"$dir/out" 2>/dev/null &
pid=$!
exec 3>"$dir/in"

send() { printf '%s\n' "$1" >&3; }
# Waits up to 10 s for the reply with that id.
reply() {
  i=0
  while [ "$i" -lt 100 ]; do
    grep -Eq "\"id\": *$1[,}]" "$dir/out" 2>/dev/null && return 0
    kill -0 "$pid" 2>/dev/null || return 1
    sleep 0.1
    i=$((i + 1))
  done
  return 1
}

send '{"id":0,"method":"initialize","params":{"clientInfo":{"name":"agent-quota","title":null,"version":"1.0.0"},"capabilities":{"experimentalApi":false,"requestAttestation":false}}}'
if reply 0; then
  send '{"method":"initialized"}'
  send '{"id":1,"method":"account/rateLimits/read"}'
  if reply 1; then
    echo rpc
    grep -Em1 '"id": *1[,}]' "$dir/out"
    exit 0
  fi
fi

# Session logs are named by date, so the last path in order is the newest.
logs="${CODEX_HOME:-$HOME/.codex}/sessions"
newest=$(find "$logs" -name 'rollout-*.jsonl' -type f -mtime -8 2>/dev/null | sort | tail -n 1)
[ -n "$newest" ] || exit 3
line=$(grep '"rate_limits":{' "$newest" | tail -n 1)
[ -n "$line" ] || exit 3
echo log
printf '%s\n' "$line"
