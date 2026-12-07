import { test } from "node:test";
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
const { theme } = await import("herdr");

const window = (id, label, short, used, resetsAt = null) => win({ id, label, short, used, resetsAt });
const row = (id, windows) => ({ p: PROVIDERS.find((p) => p.id === id), view: { reading: ok(windows), stale: false, at: 0 } });
const texts = (node) => typeof node === "string" ? [node] : (node?.nodes ?? []).flatMap(texts);
function* elements(node) {
  if (!node || typeof node !== "object") return;
  yield node;
  for (const child of node.nodes) yield* elements(child);
}
const claudeWindows = () => [
  window("five_hour", "5-hour", "5h", 23.5),
  window("seven_day", "Weekly", "wk", 41.2),
  window("seven_day_opus", "Weekly · Opus", "Opus", 78),
  window("seven_day_sonnet", "Weekly · Sonnet", "Sonnet", 62.5),
  window("model:Fable", "Weekly · Fable", "Fable", 5),
];

test("Claude shows only five-hour usage and its meter, keeping every limit in the card", () => {
  const quota = new AgentQuota(), windows = Object.freeze(claudeWindows());
  const { p, view } = row("claude", windows);
  const pill = quota.pill(p, view, true, theme());
  assert.deepEqual(texts(pill), ["24%", "5h"]);
  const meter = [...elements(pill)].find((node) => Object.hasOwn(node.attrs, "relative"));
  assert.equal(meter.nodes[0].attrs.w[0], Math.round(meter.attrs.w[0] * 0.235));
  const details = texts(quota.card([{ p, view }], theme()));
  for (const value of ["5-hour", "Weekly", "Weekly · Opus", "Weekly · Sonnet", "Weekly · Fable", "24%", "41%", "78%", "63%", "5%"]) {
    assert.ok(details.includes(value), `Missing detail: ${value}`);
  }
  assert.equal(view.reading.windows, windows);
});

test("Claude's hidden windows do not consume status-bar width", () => {
  const quota = new AgentQuota(), windows = claudeWindows();
  assert.equal(quota.pillsWidth([row("claude", windows)], true), quota.pillsWidth([row("claude", [windows[0]])], true));
  assert.equal(quota.pillsWidth([row("claude", windows)], false), quota.pillsWidth([row("claude", [windows[0]])], false));
});

test("other providers still show all their quota windows", () => {
  const quota = new AgentQuota();
  const { p, view } = row("codex", [window("primary", "5-hour", "5h", 31), window("secondary", "Weekly", "wk", 84)]);
  assert.deepEqual(texts(quota.pill(p, view, true, theme())), ["31%", "5h", "·", "84%", "wk"]);
});

test("Claude without a five-hour reading stays out of the bar but remains in the card", () => {
  const quota = new AgentQuota();
  quota.width = 1000;
  quota.rows = () => [row("claude", [window("seven_day", "Weekly", "wk", 78)])];
  const hover = [...elements(quota.render({}))].find((node) => node.kind === "hover-card");
  assert.deepEqual(texts(hover.attrs.trigger[0]), ["AI usage"]);
  assert.ok(texts(hover.attrs.content[0]).includes("Weekly"));
  assert.ok(texts(hover.attrs.content[0]).includes("78%"));
});

test("an expired Claude five-hour reading never falls back to weekly usage", () => {
  const quota = new AgentQuota();
  const { p, view } = row("claude", [window("five_hour", "5-hour", "5h", 23.5, 1), window("seven_day", "Weekly", "wk", 78)]);
  const pill = quota.pill(p, view, true, theme());
  assert.deepEqual(texts(pill), ["—", "5h"]);
  assert.equal([...elements(pill)].some((node) => Object.hasOwn(node.attrs, "relative")), false);
});
