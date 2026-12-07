#!/bin/sh
# Prints OpenCode Go's usage from opencode.ai, then the HTTP status on its own line.
#
# opencode.ai's usage endpoint takes the OpenCode key. This reads the key OpenCode
# saved at login (`opencode auth login`, OpenCode Go or Zen): from OPENCODE_API_KEY,
# else OpenCode's database, else its older auth.json. The key goes to curl on stdin,
# so it is never on a command line, and only to opencode.ai. It is not printed.
#
# $1: an install id for the x-opencode-session header opencode.ai asks for.
# Exit: 0 asked opencode.ai (curl's code on failure), 3 no key saved,
# 127 OpenCode not installed. Set AGENT_QUOTA_OPENCODE to use another binary.

data="${XDG_DATA_HOME:-$HOME/.local/share}/opencode"
[ -d "$data" ] || command -v "${AGENT_QUOTA_OPENCODE:-opencode}" >/dev/null 2>&1 || exit 127

key="${OPENCODE_API_KEY:-}"
SQLITE=$(command -v sqlite3 2>/dev/null)
if [ -z "$key" ] && [ -n "$SQLITE" ]; then
  db="${OPENCODE_DB:-$data/opencode.db}"
  [ -f "$db" ] && key=$("$SQLITE" -readonly "$db" \
    "SELECT json_extract(value, '\$.key') FROM credential
     WHERE integration_id IN ('opencode-go', 'opencode') AND json_extract(value, '\$.type') = 'key'
     ORDER BY integration_id = 'opencode-go' DESC, active DESC LIMIT 1;" 2>/dev/null)
  [ -z "$key" ] && [ -f "$data/auth.json" ] && key=$("$SQLITE" :memory: \
    "SELECT coalesce(json_extract(j, '\$.\"opencode-go\".key'), json_extract(j, '\$.opencode.key'))
     FROM (SELECT readfile('$data/auth.json') AS j);" 2>/dev/null)
fi
[ -n "$key" ] || exit 3

printf 'Authorization: Bearer %s\n' "$key" |
  curl -sS --max-time 20 -H @- -H 'Accept: application/json' -H "x-opencode-session: ${1:-agent-quota}" \
    -w '\n%{http_code}\n' https://opencode.ai/zen/go/v1/usage
