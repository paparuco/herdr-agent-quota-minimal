import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { PROVIDERS } from "../mods/agent-quota/providers/index.js";
import { ok, win } from "../mods/agent-quota/lib/quota.js";

// Replace only the native UI runtime; exercise the production renderer and quota helpers.
const sdk = `
export class View {}
function element(kind) {
  const target = {
    kind, attrs: {}, nodes: [],
    child(value) { this.nodes.push(value); return this; },
    children(values) { this.nodes.push(...values); return this; },
    when(condition, update) { if (condition) update(this); return this; },
  };
  return new Proxy(target, {
    get(target, key, receiver) {
      if (key in target) return Reflect.get(target, key, receiver);
      return (...args) => { target.attrs[key] = args; return receiver; };
    },
  });
}
export const div = () => element("div");
export const image = (path) => element("image").path(path);
export const svg = (path) => element("svg").path(path);
export const h_flex = () => element("row");
export const v_flex = () => element("column");
export const HoverCard = { new: () => element("hover-card") };
export const ScrollHandle = { new: () => ({}) };
export const theme = () => ({ foreground: "foreground", dim: "dim", raised: "raised", border: "border", muted: "muted", popover: "popover", accent: "accent", chrome: "chrome", background: "background" });
export const settings = () => ({ dark: true, zoom: 1 });
export const props = () => ({});
const store = new Map();
export const shared = (key) => store.get(key);
export const setShared = (key, value) => store.set(key, value);
export const appHome = () => "/unused";
export const exec = () => { throw new Error("UI tests must not run provider commands"); };
`;
const sdkURL = `data:text/javascript,${encodeURIComponent(sdk)}`;
register(`data:text/javascript,${encodeURIComponent(`
  const sdk = ${JSON.stringify(sdkURL)};
  export function resolve(specifier, context, nextResolve) {
    if (["gpui-kit", "gpui-base", "herdr"].includes(specifier)) return { url: sdk, shortCircuit: true };
    return nextResolve(specifier, context);
  }
`)}`, import.meta.url);
const { default: AgentQuota } = await import("../mods/agent-quota/main.js");
const { shared, setShared } = await import("herdr");

const window = (id, label, short, used, resetsAt = null, period = null) => win({ id, label, short, used, resetsAt, period });
const row = (id, windows) => ({ p: PROVIDERS.find((p) => p.id === id), view: { reading: ok(windows), stale: false, at: 0 } });
const texts = (node) => typeof node === "string" ? [node] : (node?.nodes ?? []).flatMap(texts);
function* elements(node) {
  if (!node || typeof node !== "object") return;
  yield node;
  for (const child of node.nodes) yield* elements(child);
}
const CHOICES = "agent-quota.selected";
beforeEach(() => setShared(CHOICES, null));
const screen = (rows, width = 1500) => {
  const quota = new AgentQuota();
  quota.width = width;
  quota.rows = () => rows;
  return quota;
};
const hover = (quota) => [...elements(quota.render({}))].find((node) => node.kind === "hover-card");
const bar = (quota) => hover(quota).attrs.trigger[0];
const details = (quota) => hover(quota).attrs.content[0];
const click = (quota, provider, id) => {
  const control = [...elements(details(quota))].find((node) => node.attrs.id?.[0] === `aq-select-${provider}-${id}`);
  assert.ok(control, `Missing quota choice: ${provider}/${id}`);
  control.attrs.on_click[0]({}, {});
};
const opencodeWindows = () => [
  window("rolling", "5-hour", "5h", 17),
  window("weekly", "Weekly", "wk", 29),
  window("monthly", "Monthly", "mo", 36),
];
const claudeWindows = () => [
  window("five_hour", "5-hour", "5h", 23.5),
  window("seven_day", "Weekly", "wk", 41.2),
  window("seven_day_opus", "Weekly · Opus", "Opus", 78),
  window("seven_day_sonnet", "Weekly · Sonnet", "Sonnet", 62.5),
  window("model:Fable", "Weekly · Fable", "Fable", 5),
];

test("Claude defaults to five-hour usage and keeps every limit in the card", () => {
  const windows = Object.freeze(claudeWindows()), entry = row("claude", windows);
  const quota = screen([entry]), pill = bar(quota);
  assert.deepEqual(texts(pill), ["24%", "5h"]);
  const meter = [...elements(pill)].find((node) => Object.hasOwn(node.attrs, "relative"));
  assert.equal(meter.nodes[0].attrs.w[0], Math.round(meter.attrs.w[0] * 0.235));
  const values = texts(details(quota));
  for (const value of ["5-hour", "Weekly", "Weekly · Opus", "Weekly · Sonnet", "Weekly · Fable", "24%", "41%", "78%", "63%", "5%"]) {
    assert.ok(values.includes(value), `Missing detail: ${value}`);
  }
  assert.equal(entry.view.reading.windows, windows);
});

test("hidden OpenCode quotas do not force its bar meter to disappear", () => {
  const quota = screen([row("opencode", opencodeWindows())], 230);
  const pill = bar(quota);
  assert.deepEqual(texts(pill), ["17%", "5h"]);
  assert.ok([...elements(pill)].some((node) => Object.hasOwn(node.attrs, "relative")));
});

test("each provider defaults to one five-hour quota, or Copilot's monthly quota", () => {
  const quota = screen([
    row("claude", claudeWindows()),
    row("codex", [window("codex:primary", "5-hour", "5h", 31, null, 5 * 3600), window("codex:secondary", "Weekly", "wk", 84)]),
    row("opencode", opencodeWindows()),
    row("copilot", [window("premium_interactions", "Premium requests", "mo", 37), window("chat", "Chat", "chat", 18)]),
  ]);
  assert.deepEqual(texts(bar(quota)), ["24%", "5h", "31%", "5h", "17%", "5h", "37%", "mo"]);
});

test("a provider with no default quota remains selectable in the details card", () => {
  const quota = screen([row("claude", [window("seven_day", "Weekly", "wk", 78)])]);
  assert.deepEqual(texts(bar(quota)), ["AI usage"]);
  assert.ok(texts(details(quota)).includes("Weekly"));
  click(quota, "claude", "seven_day");
  assert.deepEqual(texts(bar(quota)), ["78%", "wk"]);
});

test("an expired five-hour reading never falls back to weekly usage", () => {
  const quota = screen([row("claude", [window("five_hour", "5-hour", "5h", 23.5, 1), window("seven_day", "Weekly", "wk", 78)])]);
  const pill = bar(quota);
  assert.deepEqual(texts(pill), ["—", "5h"]);
  assert.equal([...elements(pill)].some((node) => Object.hasOwn(node.attrs, "relative")), false);
});

test("Claude weekly and OpenCode five-hour choices are independent and survive new views", () => {
  const rows = [row("claude", claudeWindows()), row("opencode", opencodeWindows())];
  const quota = screen(rows);
  click(quota, "claude", "seven_day");
  click(quota, "opencode", "rolling");
  assert.deepEqual(texts(bar(quota)), ["41%", "wk", "17%", "5h"]);
  assert.deepEqual(texts(bar(screen(rows))), ["41%", "wk", "17%", "5h"]);
  assert.deepEqual(shared(CHOICES), { claude: "seven_day", opencode: "rolling" });
  click(quota, "opencode", "monthly");
  assert.deepEqual(texts(bar(quota)), ["41%", "wk", "36%", "mo"]);
  assert.deepEqual(texts(bar(screen(rows))), ["41%", "wk", "36%", "mo"]);
});

test("a missing chosen quota falls back to the default and recovers when it returns", () => {
  const original = claudeWindows();
  let rows = [row("claude", original)];
  const quota = screen(rows);
  quota.rows = () => rows;
  click(quota, "claude", "seven_day");
  rows = [row("claude", original.filter((w) => w.id !== "seven_day"))];
  assert.deepEqual(texts(bar(quota)), ["24%", "5h"]);
  rows = [row("claude", original)];
  assert.deepEqual(texts(bar(quota)), ["41%", "wk"]);
});

test("an expired selected weekly quota stays selected rather than switching to five-hour", () => {
  const quota = screen([row("claude", [window("five_hour", "5-hour", "5h", 23.5), window("seven_day", "Weekly", "wk", 78, 1)])]);
  click(quota, "claude", "seven_day");
  assert.deepEqual(texts(bar(quota)), ["—", "wk"]);
});

test("model-specific Claude quotas can be selected without losing other card details", () => {
  const quota = screen([row("claude", claudeWindows())]);
  click(quota, "claude", "model:Fable");
  assert.deepEqual(texts(bar(quota)), ["5%", "Fable"]);
  assert.ok(texts(details(quota)).includes("Weekly · Opus"));
  const meter = [...elements(bar(quota))].find((node) => Object.hasOwn(node.attrs, "relative"));
  assert.equal(meter.nodes[0].attrs.w[0], Math.max(5, Math.round(meter.attrs.w[0] * 0.05)));
});

test("Codex uses the actual five-hour duration instead of assuming its first window", () => {
  const quota = screen([row("codex", [window("codex:primary", "1-hour", "1h", 99, null, 3600), window("codex:secondary", "5-hour", "5h", 31, null, 5 * 3600)])]);
  assert.deepEqual(texts(bar(quota)), ["31%", "5h"]);
});

test("Copilot without premium requests defaults to its first available monthly quota", () => {
  const quota = screen([row("copilot", [window("chat", "Chat", "chat", 18), window("completions", "Completions", "code", 52)])]);
  assert.deepEqual(texts(bar(quota)), ["18%", "chat"]);
  click(quota, "copilot", "completions");
  assert.deepEqual(texts(bar(quota)), ["52%", "code"]);
});
