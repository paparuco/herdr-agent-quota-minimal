#!/bin/sh
# Prints Claude Code's answer to a `get_usage` request: its plan and limit windows.
#
# Runs `claude -p` reading requests from stdin, sends only that request (no prompt,
# so no turn and no tokens), and keeps the first control_response line. Claude signs
# in itself; --safe-mode skips hooks, MCP servers and plugins, and no session is saved.
#
# Exit: 0 printed the answer, 127 claude not found. Set AGENT_QUOTA_CLAUDE to use another binary.

CLAUDE=$(command -v "${AGENT_QUOTA_CLAUDE:-claude}" 2>/dev/null) || exit 127
printf '%s\n' '{"type":"control_request","request_id":"agent-quota","request":{"subtype":"get_usage"}}' |
  DISABLE_AUTOUPDATER=1 "$CLAUDE" -p --safe-mode --no-session-persistence \
    --input-format stream-json --output-format stream-json --verbose 2>/dev/null |
  grep -m1 '"control_response"'
