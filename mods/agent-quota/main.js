// Agent Quota: one chosen quota per AI provider in the status bar.
// The details card shows every limit and lets users choose their bar quota.
// Readings and per-provider choices are shared by every copy of the mod.
//
// Each tool is read by a small helper (helpers/*.sh) that asks the tool's own CLI,
// so the tool signs in itself. Parsing and the numbers are pure (lib/, providers/)
// and tested in plain Node.
import { View, div, image, svg } from "gpui-kit";
import { HoverCard, ScrollHandle, h_flex, v_flex } from "gpui-base";
import { exec, theme, props, shared, setShared, appHome, settings } from "herdr";
import { PROVIDERS } from "./providers/index.js";
import { HOUR, fail, missing, level, duration, ago, expired, elapsed, forecastText, tightest, isDue, remember, shown } from "./lib/quota.js";

const MOD = "agent-quota";
const READINGS = "agent-quota.readings"; // every copy shares the readings…
const READING = "agent-quota.reading";   // …and who is reading now (seconds), so one copy asks
const FORCED = "agent-quota.forced";     // when Refresh last ran, for its cooldown
const CHOICES = "agent-quota.selected";  // the saved window id for each provider
const TICK = 30 * 1000;                  // ms between checks for a stale reading
const HELPER_TIMEOUT = 45 * 1000;        // ms
const COOLDOWN = 20;                     // s between Refresh presses
const CARD_W = 472;
const CARD_BAR_W = 128;
const PILL_BAR_W = 52;
const PILL_GAP = 8;

// GitHub's green, amber and red: brighter than most themes' pastels.
const COLORS = {
  dark: { ok: "#3fb950", warn: "#d29922", hot: "#f85149" },
  light: { ok: "#1a7f37", warn: "#9a6700", hot: "#cf222e" },
};
const color = (lvl) => COLORS[settings().dark === false ? "light" : "dark"][lvl];

const now = () => Math.floor(Date.now() / 1000);
const readings = () => shared(READINGS) ?? {};
const pct = (w) => `${Math.round(w.used)}%`;
const DEFAULT_WINDOWS = { claude: "five_hour", opencode: "rolling", copilot: "premium_interactions" };
const planName = (p) => (p ? String(p).replace(/^(claude|individual)_/, "").replace(/[_-]+/g, " ").replace(/^\w/, (c) => c.toUpperCase()) : null);

function selectedWindow(p, windows, choices) {
  const wanted = choices?.[p.id];
  const chosen = wanted == null ? null : windows.find((w) => w.id === wanted);
  if (chosen) return chosen;
  const id = DEFAULT_WINDOWS[p.id];
  const fallback = id ? windows.find((w) => w.id === id) : windows.find((w) => w.period === 5 * HOUR);
  return fallback ?? (p.id === "copilot" ? windows[0] : null);
}

function icon(p, size, t) {
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(t.foreground) : image(p.icon).size(size).flex_none();
}

// A thin bar; `tick` (0-1) marks how much of the window has passed.
function meter(width, w, tick, t) {
  const fill = Math.round((width * w.used) / 100);
  return div().relative().w(width).h(5).rounded_full().bg(t.border).flex_none()
    .child(div().absolute().left(0).top(0).h(5).rounded_full().w(w.used > 0 ? Math.max(5, fill) : 0).bg(color(level(w.used))))
    .when(tick != null, (e) => e.child(div().absolute().top(-2).left(Math.round(width * tick)).w(1).h(9).bg(t.foreground).opacity(0.55)));
}

export default class AgentQuota extends View {
  init(_props, cx) {
    this.width = 0;
    this.scroll = ScrollHandle.new();
    // opencode.ai asks background requests for a stable install id.
    this.install = localStorage.getItem("install") ?? `agent-quota-${Math.random().toString(36).slice(2, 12)}`;
    localStorage.setItem("install", this.install);
    cx.timer.every(TICK, (cx) => this.check(cx, false));
    this.check(cx, false);
  }

  providers() {
    const pick = props()?.providers;
    return Array.isArray(pick) ? PROVIDERS.filter((p) => pick.includes(p.id)) : PROVIDERS;
  }

  // Reads every provider whose reading is stale (or all, on Refresh), one copy at a time.
  check(cx, force) {
    const t = now(), busy = shared(READING);
    if (busy && t - busy < 90) return;
    const all = readings();
    const due = this.providers().filter((p) => force || isDue(all[p.id], t));
    if (!due.length) return;
    setShared(READING, t);
    cx.spawn(async (cx) => {
      try {
        await Promise.all(due.map(async (p) => {
          const r = await this.read(p);
          setShared(READINGS, { ...readings(), [p.id]: remember(readings()[p.id], r, now()) });
          cx.notify();
        }));
      } finally {
        setShared(READING, null);
        cx.notify();
      }
    });
  }

  async read(p) {
    const args = [`${appHome()}/mods/${MOD}/${p.helper}`, ...(p.args?.(this.install) ?? [])];
    try {
      const r = await exec("sh", args, { timeout: HELPER_TIMEOUT });
      return r.code === 127 ? missing() : p.parse(r.stdout, now(), r.code);
    } catch (e) {
      return fail(String(e?.message ?? e));
    }
  }

  refresh(cx) {
    const t = now();
    if (t - (shared(FORCED) ?? 0) < COOLDOWN || shared(READING)) return;
    setShared(FORCED, t);
    this.check(cx, true);
  }

  // [{ p, view }] for every provider with something to say, in order.
  rows() {
    const all = readings();
    return this.providers().map((p) => ({ p, view: shown(all[p.id]) })).filter(({ view }) => view && view.reading.status !== "missing");
  }

  // ---- the bar ----

  pill(p, view, w, bars, t) {
    const gone = expired(w, now());
    return h_flex().id(`aq-${p.id}`).h(22).px(12).gap(9).items_center().flex_none().rounded_full().bg(t.raised)
      .opacity(view.stale ? 0.6 : 1)
      .child(icon(p, 16, t))
      .when(view.stale, (e) => e.child(div().size(6).rounded_full().bg(color("hot"))))
      .when(bars && !gone, (e) => e.child(meter(PILL_BAR_W, w, null, t)))
      .child(h_flex().gap(5).items_center().whitespace_nowrap()
        .child(div().font_semibold().text_color(gone ? t.dim : w.used >= 70 ? color(level(w.used)) : t.foreground).child(gone ? "—" : pct(w)))
        .when(w.short !== "", (e) => e.child(div().text_size(12).text_color(t.dim).child(w.short))));
  }

  // Rough width of the pills, to drop their bars first when they don't fit.
  pillsWidth(list, bars) {
    return Math.max(0, list.length - 1) * PILL_GAP
      + list.reduce((sum, { window }) => sum + 58 + (bars ? PILL_BAR_W + 9 : 0)
        + 34 + (window.short !== "" ? 8 * window.short.length + 16 : 0), 0);
  }

  // ---- the card ----

  card(rows, t, choices) {
    const at = now(), reading = Boolean(shared(READING)), cooling = at - (shared(FORCED) ?? 0) < COOLDOWN;
    const body = v_flex().id("aq-card").w(CARD_W).px(18).py(14).gap(12).rounded(10).border(1).border_color(t.border).bg(t.popover).shadow_lg()
      .text_size(14.5).text_color(t.foreground);
    if (!rows.length) body.child(div().text_color(t.dim).child(reading ? "Reading usage…" : "None of Claude, Codex, OpenCode or gh is installed."));
    for (const { p, view } of rows) body.child(this.section(p, view, at, t, choices));
    return body.child(h_flex().gap(8).items_center().pt(2)
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.dim).child("Click a quota to show it on the bar."))
      .child(div().id("aq-refresh").size(26).rounded(6).flex().items_center().justify_center()
        .tooltip(reading ? "Reading…" : cooling ? "Just refreshed" : "Refresh now")
        .when(!reading && !cooling, (e) => e.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => { this.refresh(cx); cx.notify(); }))
        .child(svg(`mods/${MOD}/icons/refresh.svg`).size(16).text_color(reading || cooling ? t.dim : t.muted).when(reading, (e) => e.spin(900)))));
  }

  section(p, view, at, t, choices) {
    const r = view.reading, plan = planName(r.plan);
    const status = view.stale ? view.error : r.status === "ok" ? `updated ${ago(view.at, at)}` : null;
    const head = h_flex().gap(8).items_center()
      .child(icon(p, 16, t))
      .child(div().flex_none().font_semibold().child(p.name))
      .when(plan != null, (e) => e.child(div().flex_none().px(6).rounded(4).bg(t.raised).text_size(11.5).text_color(t.accent).child(plan)))
      .child(div().flex_1())
      .when(status != null, (e) => e.child(div().min_w(0).truncate().text_size(12.5).text_color(view.stale ? color("hot") : t.dim).child(status)));
    const box = v_flex().gap(7).child(head);
    if (r.status !== "ok") return box.child(div().text_size(13).text_color(r.status === "error" ? color("hot") : t.dim).child(r.message));
    const selected = selectedWindow(p, r.windows, choices);
    for (const w of r.windows) box.child(this.line(p, w, at, t, selected?.id === w.id));
    const top = tightest(r.windows, at), says = top && forecastText(top, at);
    return box
      .when(says != null, (e) => e.child(div().text_size(12.5).text_color(top.used >= 70 ? color(level(top.used)) : t.dim).child(windowsSay(r.windows, top, says))))
      .when(r.note != null, (e) => e.child(div().text_size(12.5).text_color(t.dim).child(r.note)));
  }

  select(p, w) {
    const choices = shared(CHOICES);
    if (choices?.[p.id] === w.id) return;
    setShared(CHOICES, { ...choices, [p.id]: w.id });
  }

  line(p, w, at, t, selected) {
    const gone = expired(w, at);
    return h_flex().id(`aq-select-${p.id}-${w.id}`).gap(9).items_center().rounded(4).cursor_pointer()
      .tooltip(`${w.label}: ${selected ? "Shown on the bar" : "Click to show on the bar"}`)
      .when(selected, (e) => e.bg(t.raised))
      .hover((s) => s.bg(t.hover)).on_click(() => this.select(p, w))
      .child(div().size(12).flex_none().rounded_full().border(1).border_color(selected ? t.accent : t.dim)
        .flex().items_center().justify_center()
        .when(selected, (e) => e.child(div().size(6).rounded_full().bg(t.accent))))
      .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(w.label))
      .child(meter(CARD_BAR_W, gone ? { used: 0 } : w, gone ? null : elapsed(w, at), t))
      .child(div().w(44).flex_none().text_right().font_semibold().text_color(gone ? t.dim : w.used >= 70 ? color(level(w.used)) : t.foreground).child(gone ? "—" : pct(w)))
      .child(div().w(64).flex_none().text_right().text_size(12.5).text_color(t.dim).child(gone ? "reset" : duration(w.resetsAt == null ? null : w.resetsAt - at) ?? ""));
  }

  render(cx) {
    const t = theme(), rows = this.rows(), choices = shared(CHOICES);
    // `"view": "card"`: the details on their own, for a panel or a pane.
    if (props()?.view === "card") return div().id("aq-root").size_full().p(12).bg(t.background).child(this.card(rows, t, choices));
    const on = [];
    for (const { p, view } of rows) {
      if (view.reading.status !== "ok") continue;
      const window = selectedWindow(p, view.reading.windows, choices);
      if (window) on.push({ p, view, window });
    }
    const right = props()?.align === "right";
    const available = Math.max(0, this.width / (settings().zoom ?? 1) - 24);
    const bars = this.pillsWidth(on, true) <= available;
    const fits = bars || this.pillsWidth(on, false) <= available;
    const pills = h_flex().id("aq-pills").w(available).min_w(0).h(22).gap(PILL_GAP)
      .overflow_x_scroll().track_scroll(this.scroll)
      .when(right && fits, (e) => e.justify_end())
      .when(on.length === 0, (e) => e.child(div().text_color(t.dim).child("AI usage")))
      .children(on.map(({ p, view, window }) => this.pill(p, view, window, bars, t)));
    return h_flex().id("aq-root").size_full().px(12).items_center()
      .bg(t.chrome).border_t(1).border_color(t.border).text_size(13.5).text_color(t.muted)
      .on_size_change((size, cx) => { this.width = size.width; cx.notify(); })
      .child(HoverCard.new("aq-hover").anchor(right ? "bottom_right" : "bottom_left").open_delay(300).close_delay(300)
        .trigger(pills)
        .content(this.card(rows, t, choices)));
  }
}

// "5-hour: at this pace…" when a provider has several windows, so it's clear which one.
const windowsSay = (windows, top, says) => (windows.length > 1 ? `${top.label}: ${says.replace(/^At/, "at")}` : says);
