// Claude Code: its 5-hour, weekly and per-model weekly limits, from the `get_usage`
// request the `claude` CLI answers on stdin (helpers/claude.sh). Claude signs in itself.
import { ok, none, fail, win, epoch, json, HOUR, DAY } from "../lib/quota.js";

const WINDOWS = [
  ["five_hour", "5-hour", "5h", 5 * HOUR],
  ["seven_day", "Weekly", "wk", 7 * DAY],
  ["seven_day_opus", "Weekly · Opus", "Opus", 7 * DAY],
  ["seven_day_sonnet", "Weekly · Sonnet", "Sonnet", 7 * DAY],
];

// Claude has said "utilization" and, in its status line, "used_percentage": both are 0-100.
const usedOf = (w) => w?.utilization ?? w?.used_percentage ?? null;

export function parse(text) {
  const reply = text.split("\n").map(json).find((m) => m?.type === "control_response");
  if (!reply) return fail("Claude didn't answer: is it signed in? Run `claude` once.");
  const r = reply.response ?? {};
  if (r.subtype !== "success") return fail(r.error || "Claude couldn't read its usage");
  const body = r.response ?? {};
  const plan = body.subscription_type ?? null;
  const limits = body.rate_limits;
  if (!body.rate_limits_available || !limits) return none("No plan limits on this account", plan);
  const windows = [];
  for (const [key, label, short, period] of WINDOWS) {
    const w = limits[key];
    if (usedOf(w) != null) windows.push(win({ id: key, label, short, used: usedOf(w), resetsAt: epoch(w.resets_at), period }));
  }
  for (const m of Array.isArray(limits.model_scoped) ? limits.model_scoped : []) {
    const name = m?.display_name;
    if (name && usedOf(m) != null) windows.push(win({ id: `model:${name}`, label: `Weekly · ${name}`, short: name, used: usedOf(m), resetsAt: epoch(m.resets_at), period: 7 * DAY }));
  }
  return windows.length ? ok(windows, plan) : none("No limits reported yet", plan);
}

export default { id: "claude", name: "Claude", icon: "icons/claude.svg", helper: "helpers/claude.sh", parse };
