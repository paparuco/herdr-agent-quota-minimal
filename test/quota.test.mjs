import { test } from "node:test";
import assert from "node:assert/strict";
import { win, ok, fail, none, missing, epoch, duration, forecast, tightest, isDue, remember, shown, named, monthBefore, HOUR } from "../mods/agent-quota/lib/quota.js";

const NOW = 1796600000;

test("epoch reads seconds, milliseconds, digit strings and ISO dates", () => {
  assert.equal(epoch(1796600000), 1796600000);
  assert.equal(epoch(1796600000123), 1796600000);
  assert.equal(epoch("1796600000"), 1796600000);
  assert.equal(epoch("2027-01-01T00:00:00Z"), 1798761600);
  assert.equal(epoch("2027-01-01"), 1798761600);
  assert.equal(epoch(null), null);
  assert.equal(epoch("soon"), null);
  assert.equal(epoch(0), null);
});

test("duration rounds down to the two largest units", () => {
  assert.equal(duration(30), "<1m");
  assert.equal(duration(45 * 60), "45m");
  assert.equal(duration(2 * HOUR + 41 * 60 + 59), "2h 41m");
  assert.equal(duration(3 * HOUR), "3h");
  assert.equal(duration(3 * 86400 + 6 * HOUR + 59 * 60), "3d 6h");
  assert.equal(duration(-5), "<1m");
  assert.equal(duration(null), null);
});

test("named and monthBefore", () => {
  assert.deepEqual(named(300), { label: "5-hour", short: "5h" });
  assert.deepEqual(named(10080), { label: "Weekly", short: "wk" });
  assert.deepEqual(named(1440), { label: "1-day", short: "1d" });
  assert.deepEqual(named(120), { label: "2-hour", short: "2h" });
  assert.equal(monthBefore(epoch("2027-03-01T00:00:00Z")), 28 * 86400);
});

test("win clamps used to 0-100", () => {
  assert.equal(win({ id: "a", used: 130 }).used, 100);
  assert.equal(win({ id: "a", used: -3 }).used, 0);
  assert.equal(win({ id: "a", used: "x" }).used, 0);
});

// A 5-hour window that started `passed` hours ago.
const fiveHour = (used, passed) => win({ id: "w", used, period: 5 * HOUR, resetsAt: NOW + (5 - passed) * HOUR });

test("forecast: the share at the reset, or when 100% comes first", () => {
  assert.deepEqual(forecast(fiveHour(20, 2.5), NOW), { projected: 40 });
  const hot = forecast(fiveHour(80, 2), NOW);
  assert.equal(hot.projected, 200);
  assert.equal(hot.fullIn, 0.5 * HOUR); // 80% in 2h → 100% at 2.5h
});

test("forecast says nothing too early, without a length, at 0% or 100%, or after the reset", () => {
  assert.equal(forecast(fiveHour(10, 0.1), NOW), null);
  assert.equal(forecast(win({ id: "m", used: 50, resetsAt: NOW + 3600 }), NOW), null);
  assert.equal(forecast(fiveHour(0, 3), NOW), null);
  assert.equal(forecast(fiveHour(100, 3), NOW), null);
  assert.equal(forecast(fiveHour(50, 6), NOW), null);
});

test("tightest skips windows that already reset", () => {
  const a = win({ id: "a", used: 90, resetsAt: NOW - 1 }), b = win({ id: "b", used: 40, resetsAt: NOW + 60 }), c = win({ id: "c", used: 10 });
  assert.equal(tightest([a, b, c], NOW).id, "b");
  assert.equal(tightest([a], NOW), null);
});

test("readings: fresh for a time by status, last good kept while reads fail", () => {
  const good = ok([win({ id: "a", used: 10 })]);
  let e = remember(null, good, NOW);
  assert.equal(isDue(e, NOW + 60), false);
  assert.equal(isDue(e, NOW + 300), true);

  e = remember(e, fail("offline"), NOW + 400);
  assert.equal(isDue(e, NOW + 460), false);
  assert.equal(isDue(e, NOW + 520), true);
  const s = shown(e);
  assert.deepEqual([s.stale, s.error, s.reading, s.at], [true, "offline", good, NOW]);

  e = remember(e, none("No plan limits"), NOW + 500);
  assert.equal(shown(e).reading.status, "none");
  assert.equal(remember(e, fail("x"), NOW + 600).good, null);

  assert.equal(isDue(remember(null, missing(), NOW), NOW + 1800), false);
  assert.equal(isDue(undefined, NOW), true);
});
