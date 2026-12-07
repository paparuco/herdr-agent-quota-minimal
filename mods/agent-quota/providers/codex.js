// Codex: its 5-hour and weekly limits, from `codex app-server`'s account/rateLimits/read,
// or, when that can't answer, the newest snapshot Codex logged (helpers/codex.sh).
// The helper's first line says which: "rpc" or "log".
import { ok, none, fail, win, epoch, json, named } from "../lib/quota.js";

// One bucket's windows. `limitName` tells apart buckets other than Codex's own (a model's).
function windows(id, name, slots, keys) {
  const out = [];
  for (const [slot, w] of slots) {
    if (!w || w[keys.used] == null) continue;
    const mins = Number(w[keys.mins]) || null, n = named(mins);
    out.push(win({
      id: `${id}:${slot}`,
      label: name ? `${n.label} · ${name}` : n.label,
      short: name ? `${name} ${n.short}`.trim() : n.short,
      used: w[keys.used],
      resetsAt: epoch(w[keys.resets]),
      period: mins ? mins * 60 : null,
    }));
  }
  return out;
}

const RPC = { used: "usedPercent", mins: "windowDurationMins", resets: "resetsAt" };
const LOG = { used: "used_percent", mins: "window_minutes", resets: "resets_at" };

function fromRpc(result) {
  if (!result) return fail("Codex app-server gave no answer");
  const byId = result.rateLimitsByLimitId ?? (result.rateLimits ? { [result.rateLimits.limitId ?? "codex"]: result.rateLimits } : {});
  const ids = Object.keys(byId).sort((a, b) => (a === "codex" ? -1 : b === "codex" ? 1 : a.localeCompare(b)));
  const all = ids.flatMap((id) => {
    const b = byId[id] ?? {};
    return windows(id, id === "codex" ? null : b.limitName || id, [["primary", b.primary], ["secondary", b.secondary]], RPC);
  });
  const plan = byId[ids[0]]?.planType ?? result.rateLimits?.planType ?? null;
  return all.length ? ok(all, plan) : none("No plan limits (signed in with an API key?)", plan);
}

function fromLog(line) {
  const limits = line?.payload?.rate_limits;
  if (!limits) return none("No Codex usage logged yet");
  const r = ok(windows(limits.limit_id ?? "codex", null, [["primary", limits.primary], ["secondary", limits.secondary]], LOG), limits.plan_type ?? null);
  r.note = "From Codex's last session";
  return r.windows.length ? r : none("No Codex usage logged yet");
}

export function parse(text, _now, code) {
  if (code === 3) return none("No Codex usage yet: sign in with `codex login`");
  const [kind, ...rest] = text.trim().split("\n");
  const body = json(rest.join("\n"));
  if (kind === "rpc") {
    if (body?.error) return fail(body.error.message ?? "Codex couldn't read its limits");
    return fromRpc(body?.result);
  }
  if (kind === "log") return fromLog(body);
  return fail(code ? `Codex helper failed (${code})` : "Codex gave no usage");
}

export default { id: "codex", name: "Codex", icon: "icons/codex.svg", helper: "helpers/codex.sh", parse };
