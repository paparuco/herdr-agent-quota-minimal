// Pure helpers shared by the providers and the view. Nothing here imports Herdr,
// so the tests run in plain Node.

export const HOUR = 3600;
export const DAY = 86400;

// What one provider said at one moment:
//   ok       windows to show, each `used` 0-100
//   none     signed in, but nothing to meter (no plan limits, no subscription)
//   error    couldn't read it; `message` says why
//   missing  the tool isn't installed
export const ok = (windows, plan = null) => ({ status: "ok", windows, plan });
export const none = (message, plan = null) => ({ status: "none", message, windows: [], plan });
export const fail = (message) => ({ status: "error", message, windows: [], plan: null });
export const missing = () => ({ status: "missing", windows: [], plan: null });

// One limit window. `period` (seconds) is how long the window runs, when known.
export function win({ id, label, short, used, resetsAt = null, period = null }) {
  const n = Number(used);
  return { id, label, short, used: Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 0, resetsAt, period };
}

// Seconds since the epoch from seconds, milliseconds or an ISO date; null when unknown.
export function epoch(v) {
  if (typeof v === "number") return Number.isFinite(v) && v > 0 ? Math.floor(v > 1e12 ? v / 1000 : v) : null;
  if (typeof v !== "string" || v === "") return null;
  if (/^\d+$/.test(v)) return epoch(Number(v));
  const ms = Date.parse(v);
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
}

export function json(text) {
  try { return JSON.parse(text); } catch { return null; }
}

// A window's name from its length in minutes: 300 → 5-hour / 5h, 10080 → Weekly / wk.
export function named(mins) {
  if (mins === 300) return { label: "5-hour", short: "5h" };
  if (mins === 10080) return { label: "Weekly", short: "wk" };
  if (!mins) return { label: "Limit", short: "" };
  if (mins % 1440 === 0) return { label: `${mins / 1440}-day`, short: `${mins / 1440}d` };
  if (mins % 60 === 0) return { label: `${mins / 60}-hour`, short: `${mins / 60}h` };
  return { label: `${mins}-minute`, short: `${mins}m` };
}

// The calendar month before `resetsAt`, in seconds: a monthly quota's length.
export function monthBefore(resetsAt) {
  const d = new Date(resetsAt * 1000);
  d.setUTCMonth(d.getUTCMonth() - 1);
  return resetsAt - Math.floor(d.getTime() / 1000);
}

export const level = (used) => (used >= 90 ? "hot" : used >= 70 ? "warn" : "ok");

// "45m", "2h 41m", "3d 6h".
export function duration(sec) {
  if (sec == null || !Number.isFinite(sec)) return null;
  const m = Math.floor(Math.max(0, sec) / 60), h = Math.floor(m / 60), d = Math.floor(h / 24);
  if (d > 0) return h % 24 ? `${d}d ${h % 24}h` : `${d}d`;
  if (h > 0) return m % 60 ? `${h}h ${m % 60}m` : `${h}h`;
  return m > 0 ? `${m}m` : "<1m";
}

export const ago = (at, now) => (now - at < 60 ? "just now" : `${duration(now - at)} ago`);

// A window whose reset has passed: its number is from before the reset.
export const expired = (w, now) => w.resetsAt != null && w.resetsAt <= now;

// How much of the window has passed (0-1), or null without a known length.
export function elapsed(w, now) {
  if (w.resetsAt == null || !w.period) return null;
  return Math.max(0, Math.min(1, 1 - (w.resetsAt - now) / w.period));
}

// At the pace so far: the share used by the reset, and how long until 100% when
// that comes first. Too early in a window (under 5%) the pace says nothing.
export function forecast(w, now) {
  const f = elapsed(w, now);
  if (f == null || f < 0.05 || w.used <= 0 || w.used >= 100 || expired(w, now)) return null;
  const projected = Math.round(w.used / f);
  if (projected < 100) return { projected };
  const start = w.resetsAt - w.period;
  return { projected, fullIn: Math.max(0, start + (now - start) * (100 / w.used) - now) };
}

export function forecastText(w, now) {
  const f = forecast(w, now);
  if (!f) return null;
  return f.fullIn != null ? `At this pace: 100% in ${duration(f.fullIn)}` : `At this pace: ~${f.projected}% by reset`;
}

// The window closest to its limit: the one the bar draws and the forecast speaks for.
export function tightest(windows, now) {
  let best = null;
  for (const w of windows) if (!expired(w, now) && (!best || w.used > best.used)) best = w;
  return best;
}

// How long a reading stays fresh, by what it said.
export const FRESH = { ok: 5 * 60, none: 30 * 60, error: 2 * 60, missing: 60 * 60 };

export const isDue = (entry, now) => !entry || now - entry.at >= (FRESH[entry.reading?.status] ?? FRESH.error);

// Keeps the newest reading, and the last good one to fall back on while a read fails.
export function remember(entry, reading, now) {
  const next = { reading, at: now, good: entry?.good ?? null, goodAt: entry?.goodAt ?? null };
  if (reading.status === "ok") { next.good = reading; next.goodAt = now; }
  if (reading.status === "none" || reading.status === "missing") { next.good = null; next.goodAt = null; }
  return next;
}

// What a provider shows: its reading, or the last good one marked stale while reads fail.
export function shown(entry) {
  if (!entry) return null;
  const r = entry.reading;
  if (r.status === "ok") return { reading: r, at: entry.at, stale: false };
  if (r.status === "error" && entry.good) return { reading: entry.good, at: entry.goodAt, stale: true, error: r.message };
  return { reading: r, at: entry.at, stale: false };
}
