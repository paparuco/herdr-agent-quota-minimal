// GitHub Copilot: the monthly quotas from `gh api /copilot_internal/user`
// (helpers/copilot.sh), the endpoint Copilot's own clients read. gh signs in itself.
import { ok, none, fail, win, epoch, json, monthBefore } from "../lib/quota.js";

// Quotas marked `unlimited` aren't limits: on paid plans only premium requests are left.
const QUOTAS = [
  ["premium_interactions", "Premium requests", "mo"],
  ["chat", "Chat", "chat"],
  ["completions", "Completions", "code"],
];

export function parse(text, _now, code) {
  const body = json(text);
  if (!body) return fail(code ? "gh couldn't read Copilot usage: run `gh auth login`" : "gh sent no Copilot usage");
  const snaps = body.quota_snapshots ?? {};
  const resetsAt = epoch(body.quota_reset_date_utc ?? body.quota_reset_date);
  const credits = body.token_based_billing === true;
  const windows = [];
  for (const [id, label, short] of QUOTAS) {
    const q = snaps[id];
    if (!q || q.unlimited) continue;
    const used = q.percent_remaining != null ? 100 - q.percent_remaining
      : q.entitlement > 0 && q.remaining != null ? 100 * (1 - q.remaining / q.entitlement) : null;
    if (used == null) continue;
    windows.push(win({
      id, short, used, resetsAt,
      label: id === "premium_interactions" && credits ? "AI credits" : label,
      period: resetsAt == null ? null : monthBefore(resetsAt),
    }));
  }
  const plan = body.copilot_plan ?? null;
  return windows.length ? ok(windows, plan) : none("No Copilot limits on this plan", plan);
}

export default { id: "copilot", name: "Copilot", icon: "icons/copilot.svg", tint: true, helper: "helpers/copilot.sh", parse };
