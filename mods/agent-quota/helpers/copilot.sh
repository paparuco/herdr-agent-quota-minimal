#!/bin/sh
# Prints GitHub Copilot's plan, reset date and quotas from `gh api /copilot_internal/user`,
# the endpoint Copilot's editors and CLI read (not publicly documented). gh signs in
# itself; only those fields are kept.
#
# Exit: 0 printed them, 127 gh not found, other: gh failed (signed out, offline, no
# Copilot seat). Set AGENT_QUOTA_GH to use another binary.

GH=$(command -v "${AGENT_QUOTA_GH:-gh}" 2>/dev/null) || exit 127
exec "$GH" api /copilot_internal/user \
  --jq '{copilot_plan, quota_reset_date_utc, quota_reset_date, token_based_billing, quota_snapshots}'
