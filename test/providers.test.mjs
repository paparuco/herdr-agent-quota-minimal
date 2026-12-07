import { test } from "node:test";
import assert from "node:assert/strict";
import claude from "../mods/agent-quota/providers/claude.js";
import codex from "../mods/agent-quota/providers/codex.js";
import opencode from "../mods/agent-quota/providers/opencode.js";
import copilot from "../mods/agent-quota/providers/copilot.js";

const NOW = 1796600000;
const brief = (r) => r.windows.map((w) => [w.id, w.short, w.used, w.resetsAt, w.period]);

test("claude: windows, per-model rows and the plan", () => {
  const line = JSON.stringify({ type: "control_response", response: { subtype: "success", request_id: "agent-quota", response: {
    subscription_type: "max", rate_limits_available: true,
    rate_limits: {
      five_hour: { utilization: 23.5, resets_at: "2026-12-07T18:00:00Z" },
      seven_day: { utilization: 41.2, resets_at: "2026-12-12T09:00:00Z" },
      seven_day_opus: { utilization: 78, resets_at: "2026-12-12T09:00:00Z" },
      seven_day_sonnet: { used_percentage: 62.5, resets_at: "2026-12-12T09:00:00Z" },
      model_scoped: [{ display_name: "Fable", utilization: 5, resets_at: "2026-12-12T09:00:00Z" }],
    },
  } } });
  const r = claude.parse(`{"type":"system"}\n${line}\n`, NOW, 0);
  assert.equal(r.status, "ok");
  assert.equal(r.plan, "max");
  assert.deepEqual(brief(r), [
    ["five_hour", "5h", 23.5, 1796666400, 18000],
    ["seven_day", "wk", 41.2, 1797066000, 604800],
    ["seven_day_opus", "Opus", 78, 1797066000, 604800],
    ["seven_day_sonnet", "Sonnet", 62.5, 1797066000, 604800],
    ["model:Fable", "Fable", 5, 1797066000, 604800],
  ]);
});

test("claude: an account without plan limits says so instead of failing", () => {
  const line = '{"type":"control_response","response":{"subtype":"success","request_id":"agent-quota","response":{"subscription_type":null,"rate_limits_available":false,"rate_limits":null}}}';
  const r = claude.parse(line, NOW, 0);
  assert.equal(r.status, "none");
  assert.match(r.message, /No plan limits/);
});

test("claude: no answer or an error answer is an error", () => {
  assert.equal(claude.parse("", NOW, 1).status, "error");
  const bad = '{"type":"control_response","response":{"subtype":"error","request_id":"agent-quota","error":"Not logged in"}}';
  assert.deepEqual([claude.parse(bad, NOW, 0).status, claude.parse(bad, NOW, 0).message], ["error", "Not logged in"]);
});

const window = (used, mins, at) => ({ usedPercent: used, windowDurationMins: mins, resetsAt: at });

test("codex: app-server reply, named by window length, other buckets labelled", () => {
  const reply = { id: 1, result: {
    rateLimits: { limitId: "codex", primary: window(6, 300, NOW + 3600), secondary: window(41, 10080, NOW + 86400), planType: "plus" },
    rateLimitsByLimitId: {
      codex: { limitId: "codex", limitName: null, primary: window(6, 300, NOW + 3600), secondary: window(41, 10080, NOW + 86400), planType: "plus" },
      spark: { limitId: "spark", limitName: "Spark", primary: window(80, 300, NOW + 600), secondary: null, planType: "plus" },
    },
  } };
  const r = codex.parse(`rpc\n${JSON.stringify(reply)}\n`, NOW, 0);
  assert.equal(r.plan, "plus");
  assert.deepEqual(brief(r), [
    ["codex:primary", "5h", 6, NOW + 3600, 18000],
    ["codex:secondary", "wk", 41, NOW + 86400, 604800],
    ["spark:primary", "Spark 5h", 80, NOW + 600, 18000],
  ]);
  assert.equal(r.windows[2].label, "5-hour · Spark");
});

test("codex: the logged snapshot (snake_case) is used, and says where it came from", () => {
  const line = '{"timestamp":"2026-12-07T12:00:00.000Z","type":"event_msg","payload":{"type":"token_count","info":null,"rate_limits":{"limit_id":"codex","primary":{"used_percent":12.5,"window_minutes":300,"resets_at":1796610000},"secondary":null,"plan_type":"pro"}}}';
  const r = codex.parse(`log\n${line}\n`, NOW, 0);
  assert.equal(r.status, "ok");
  assert.equal(r.plan, "pro");
  assert.deepEqual(brief(r), [["codex:primary", "5h", 12.5, 1796610000, 18000]]);
  assert.match(r.note, /last session/);
});

test("codex: API-key accounts and nothing logged are 'none', an RPC error is an error", () => {
  assert.equal(codex.parse('rpc\n{"id":1,"result":{"rateLimits":{"limitId":"codex","primary":null,"secondary":null}}}', NOW, 0).status, "none");
  assert.equal(codex.parse("", NOW, 3).status, "none");
  assert.equal(codex.parse('rpc\n{"id":1,"error":{"code":-32600,"message":"not signed in"}}', NOW, 0).message, "not signed in");
});

test("opencode: the three Go windows; monthly has no fixed length", () => {
  const body = { usage: {
    rolling: { status: "ok", percent: 30, resetsAt: "2026-12-07T15:00:00.000Z" },
    weekly: { status: "ok", percent: 55, resetsAt: "2026-12-10T00:00:00.000Z" },
    monthly: { status: "rate-limited", percent: 100, resetsAt: "2027-01-01T00:00:00.000Z" },
  } };
  const r = opencode.parse(`${JSON.stringify(body)}\n200\n`, NOW, 0);
  assert.equal(r.plan, "Go");
  assert.deepEqual(brief(r), [
    ["rolling", "5h", 30, 1796655600, 18000],
    ["weekly", "wk", 55, 1796860800, 604800],
    ["monthly", "mo", 100, 1798761600, null],
  ]);
});

test("opencode: no key, no subscription, a rejected key, and no connection", () => {
  assert.equal(opencode.parse("", NOW, 3).status, "none");
  const noGo = opencode.parse('{"type":"error","error":{"type":"EntitlementError","message":"OpenCode Go subscription required."}}\n403\n', NOW, 0);
  assert.deepEqual([noGo.status, noGo.message], ["none", "No OpenCode Go subscription on this key"]);
  assert.equal(opencode.parse("Unauthorized\n401\n", NOW, 0).status, "error");
  assert.match(opencode.parse("\n000\n", NOW, 6).message, /Couldn't reach/);
});

const quota = (left, extra = {}) => ({ entitlement: 300, remaining: 3 * left, percent_remaining: left, unlimited: false, ...extra });

test("copilot: limited quotas only, used = 100 - remaining, over the month before the reset", () => {
  const body = {
    copilot_plan: "individual_pro", quota_reset_date_utc: "2027-01-01T00:00:00.000Z",
    quota_snapshots: { premium_interactions: quota(70), chat: { unlimited: true, percent_remaining: 100 }, completions: { unlimited: true } },
  };
  const r = copilot.parse(JSON.stringify(body), NOW, 0);
  assert.equal(r.plan, "individual_pro");
  assert.deepEqual(brief(r), [["premium_interactions", "mo", 30, 1798761600, 31 * 86400]]);
  assert.equal(r.windows[0].label, "Premium requests");
});

test("copilot: the older reset field, the remaining/entitlement fallback and AI credits", () => {
  const body = {
    quota_reset_date: "2027-01-01", token_based_billing: true,
    quota_snapshots: { premium_interactions: { entitlement: 1000, remaining: 250, unlimited: false } },
  };
  const r = copilot.parse(JSON.stringify(body), NOW, 0);
  assert.deepEqual(brief(r), [["premium_interactions", "mo", 75, 1798761600, 31 * 86400]]);
  assert.equal(r.windows[0].label, "AI credits");
});

test("copilot: an unlimited plan is 'none', gh failing is an error", () => {
  assert.equal(copilot.parse(JSON.stringify({ copilot_plan: "business", quota_snapshots: { chat: { unlimited: true } } }), NOW, 0).status, "none");
  assert.equal(copilot.parse("", NOW, 1).status, "error");
});
