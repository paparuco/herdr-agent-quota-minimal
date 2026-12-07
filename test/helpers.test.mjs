import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync, execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, chmodSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import claude from "../mods/agent-quota/providers/claude.js";
import codex from "../mods/agent-quota/providers/codex.js";
import opencode from "../mods/agent-quota/providers/opencode.js";
import copilot from "../mods/agent-quota/providers/copilot.js";
import { remember, shown } from "../mods/agent-quota/lib/quota.js";

// Runs each helper script for real, with fake CLIs standing in for claude, codex, gh
// and curl. Checks what the helper asks for, and that its output parses into windows.

const HELPERS = resolve(dirname(fileURLToPath(import.meta.url)), "../mods/agent-quota/helpers");
const NOW = 1796600000;
const dirs = [];
after(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });

// A fresh folder per test: fake binaries in bin/, and a log the fakes write to.
function sandbox() {
  const dir = mkdtempSync(join(tmpdir(), "agent-quota-test-"));
  dirs.push(dir);
  const bin = join(dir, "bin");
  mkdirSync(bin);
  return { dir, bin, log: join(dir, "log") };
}

// A fake CLI: an executable sh script running `body`.
function fake(sb, name, body) {
  const path = join(sb.bin, name);
  writeFileSync(path, `#!/bin/sh\n${body}\n`);
  chmodSync(path, 0o755);
  return path;
}

// Runs a helper the way the mod does (`sh helper args`), with a clean environment:
// only PATH (the fakes), a HOME of its own, the log path, and `env`.
function helper(sb, name, { args = [], env = {} } = {}) {
  return spawnSync("sh", [join(HELPERS, name), ...args], {
    encoding: "utf8",
    timeout: 20_000,
    env: { PATH: `${sb.bin}:${process.env.PATH}`, HOME: join(sb.dir, "home"), AQ_LOG: sb.log, ...env },
  });
}

// ---- Claude ----

const CLAUDE_REPLY = JSON.stringify({ type: "control_response", response: { subtype: "success", request_id: "agent-quota", response: {
  subscription_type: "max", rate_limits_available: true,
  rate_limits: {
    five_hour: { utilization: 23.5, resets_at: "2026-12-07T18:00:00Z" },
    seven_day: { utilization: 41.2, resets_at: "2026-12-12T09:00:00Z" },
  },
} } });

test("claude helper: sends get_usage on stdin and its reply parses into windows", () => {
  const sb = sandbox();
  const bin = fake(sb, "claude", `cat >> "$AQ_LOG"\nprintf '%s\\n' '{"type":"system"}'\nprintf '%s\\n' '${CLAUDE_REPLY}'`);
  const r = helper(sb, "claude.sh", { env: { AGENT_QUOTA_CLAUDE: bin } });
  assert.equal(r.status, 0);
  assert.match(readFileSync(sb.log, "utf8"), /"subtype":"get_usage"/);
  const reading = claude.parse(r.stdout, NOW, r.status);
  assert.equal(reading.status, "ok");
  assert.deepEqual(reading.windows.map((w) => [w.short, w.used]), [["5h", 23.5], ["wk", 41.2]]);
});

test("claude helper: exits 127 when claude isn't installed", () => {
  const sb = sandbox();
  assert.equal(helper(sb, "claude.sh", { env: { AGENT_QUOTA_CLAUDE: join(sb.bin, "nope") } }).status, 127);
});

// ---- Codex ----

// Answers the requests the helper sends: initialize (line 1, id 0) and account/rateLimits/read
// (line 3, id 1). Line 2 is the `initialized` notification, which gets no reply.
const CODEX_APP_SERVER = `n=0
while IFS= read -r line; do
  n=$((n + 1))
  printf '%s\\n' "$line" >> "$AQ_LOG"
  case "$n" in
    1) echo '{"id": 0, "result": {"userAgent": "fake"}}' ;;
    3) echo '{"id": 1, "result": {"rateLimits": {"limitId": "codex", "primary": {"usedPercent": 6, "windowDurationMins": 300, "resetsAt": 1796610000}, "secondary": null, "planType": "plus"}, "rateLimitsByLimitId": null}}' ;;
  esac
done`;

// Answers initialize, then exits without answering the limits request.
const CODEX_QUITS = `n=0
while IFS= read -r line; do
  n=$((n + 1))
  [ "$n" = 1 ] && echo '{"id": 0, "result": {"userAgent": "fake"}}'
  [ "$n" = 3 ] && exit 0
done`;

const CODEX_LOG_LINE = '{"timestamp":"2026-12-07T12:00:00.000Z","type":"event_msg","payload":{"type":"token_count","info":null,"rate_limits":{"limit_id":"codex","primary":{"used_percent":12.5,"window_minutes":300,"resets_at":1796610000},"secondary":null,"plan_type":"pro"}}}';

test("codex helper: asks app-server for limits and the reply parses into windows", () => {
  const sb = sandbox();
  const bin = fake(sb, "codex", CODEX_APP_SERVER);
  const r = helper(sb, "codex.sh", { env: { AGENT_QUOTA_CODEX: bin, CODEX_HOME: join(sb.dir, "codex") } });
  assert.equal(r.status, 0);
  assert.match(readFileSync(sb.log, "utf8"), /account\/rateLimits\/read/);
  const reading = codex.parse(r.stdout, NOW, r.status);
  assert.equal(reading.status, "ok");
  assert.equal(reading.plan, "plus");
  assert.deepEqual(reading.windows.map((w) => [w.id, w.short, w.used]), [["codex:primary", "5h", 6]]);
});

test("codex helper: when app-server doesn't answer, falls back to the newest session log", () => {
  const sb = sandbox();
  const bin = fake(sb, "codex", CODEX_QUITS);
  const sessions = join(sb.dir, "codex", "sessions", "2026", "12", "07");
  mkdirSync(sessions, { recursive: true });
  writeFileSync(join(sessions, "rollout-2026-12-07T10-00-00-abc.jsonl"), `${CODEX_LOG_LINE}\n`);
  const r = helper(sb, "codex.sh", { env: { AGENT_QUOTA_CODEX: bin, CODEX_HOME: join(sb.dir, "codex") } });
  assert.equal(r.status, 0);
  const reading = codex.parse(r.stdout, NOW, r.status);
  assert.equal(reading.status, "ok");
  assert.equal(reading.plan, "pro");
  assert.match(reading.note, /last session/);
});

test("codex helper: nothing answers and nothing logged exits 3, which reads as 'none'", () => {
  const sb = sandbox();
  const bin = fake(sb, "codex", CODEX_QUITS);
  const r = helper(sb, "codex.sh", { env: { AGENT_QUOTA_CODEX: bin, CODEX_HOME: join(sb.dir, "codex") } });
  assert.equal(r.status, 3);
  assert.equal(codex.parse(r.stdout, NOW, r.status).status, "none");
});

test("codex helper: exits 127 when codex isn't installed", () => {
  const sb = sandbox();
  assert.equal(helper(sb, "codex.sh", { env: { AGENT_QUOTA_CODEX: join(sb.bin, "nope") } }).status, 127);
});

// ---- Copilot ----

const COPILOT_BODY = JSON.stringify({
  copilot_plan: "individual_pro", quota_reset_date_utc: "2027-01-01T00:00:00.000Z", token_based_billing: false,
  quota_snapshots: {
    premium_interactions: { entitlement: 300, remaining: 210, percent_remaining: 70, unlimited: false },
    chat: { unlimited: true },
    completions: { unlimited: true },
  },
});

test("copilot helper: asks gh for the Copilot endpoint and the reply parses into quotas", () => {
  const sb = sandbox();
  const bin = fake(sb, "gh", `echo "$*" >> "$AQ_LOG"\nprintf '%s\\n' '${COPILOT_BODY}'`);
  const r = helper(sb, "copilot.sh", { env: { AGENT_QUOTA_GH: bin } });
  assert.equal(r.status, 0);
  assert.match(readFileSync(sb.log, "utf8"), /^api \/copilot_internal\/user/);
  const reading = copilot.parse(r.stdout, NOW, r.status);
  assert.equal(reading.plan, "individual_pro");
  assert.deepEqual(reading.windows.map((w) => [w.id, w.used]), [["premium_interactions", 30]]);
});

test("copilot helper: signed-out gh is an error that says how to sign in", () => {
  const sb = sandbox();
  const bin = fake(sb, "gh", "exit 1");
  const r = helper(sb, "copilot.sh", { env: { AGENT_QUOTA_GH: bin } });
  assert.notEqual(r.status, 0);
  const reading = copilot.parse(r.stdout, NOW, r.status);
  assert.equal(reading.status, "error");
  assert.match(reading.message, /gh auth login/);
});

// ---- OpenCode ----

const OPENCODE_USAGE = JSON.stringify({ usage: {
  rolling: { status: "ok", percent: 30, resetsAt: "2026-12-07T15:00:00.000Z" },
  weekly: { status: "ok", percent: 55, resetsAt: "2026-12-10T00:00:00.000Z" },
  monthly: { status: "ok", percent: 12, resetsAt: "2027-01-01T00:00:00.000Z" },
} });

// Stands in for curl: keeps its arguments in the log and its stdin (the key header)
// in log.stdin, then prints the usage and the HTTP status the helper expects last.
const CURL = `cat > "$AQ_LOG.stdin"
echo "$*" > "$AQ_LOG"
printf '%s\\n' '${OPENCODE_USAGE}'
printf '200\\n'`;

// An OpenCode data folder, so the helper finds OpenCode installed. Keys come from `env`.
function opencodeEnv(sb) {
  const data = join(sb.dir, "data");
  mkdirSync(join(data, "opencode"), { recursive: true });
  return { XDG_DATA_HOME: data, AGENT_QUOTA_OPENCODE: join(sb.bin, "no-opencode") };
}

test("opencode helper: the key goes to curl on stdin, never in its arguments; usage parses", () => {
  const sb = sandbox();
  fake(sb, "curl", CURL);
  const args = opencode.args("install-1");
  const r = helper(sb, "opencode.sh", { args, env: { ...opencodeEnv(sb), OPENCODE_API_KEY: "sk-env-123" } });
  assert.equal(r.status, 0);
  assert.match(readFileSync(sb.log + ".stdin", "utf8"), /Authorization: Bearer sk-env-123/);
  const argv = readFileSync(sb.log, "utf8");
  assert.doesNotMatch(argv, /sk-env-123/);
  assert.match(argv, /x-opencode-session: install-1/);
  const reading = opencode.parse(r.stdout, NOW, r.status);
  assert.equal(reading.status, "ok");
  assert.deepEqual(reading.windows.map((w) => [w.id, w.used]), [["rolling", 30], ["weekly", 55], ["monthly", 12]]);
});

test("opencode helper: without an env key, reads the OpenCode Go key from OpenCode's database", () => {
  const sb = sandbox();
  fake(sb, "curl", CURL);
  const env = opencodeEnv(sb);
  execFileSync("sqlite3", [join(env.XDG_DATA_HOME, "opencode", "opencode.db"),
    "CREATE TABLE credential (integration_id TEXT, active INTEGER, value TEXT);" +
    "INSERT INTO credential VALUES ('opencode', 1, '{\"type\":\"key\",\"key\":\"sk-zen\"}'), ('opencode-go', 0, '{\"type\":\"key\",\"key\":\"sk-go\"}');"]);
  const r = helper(sb, "opencode.sh", { env });
  assert.equal(r.status, 0);
  assert.match(readFileSync(sb.log + ".stdin", "utf8"), /Bearer sk-go\n/);
});

test("opencode helper: no saved key exits 3, which reads as 'none'", () => {
  const sb = sandbox();
  fake(sb, "curl", CURL);
  const r = helper(sb, "opencode.sh", { env: opencodeEnv(sb) });
  assert.equal(r.status, 3);
  assert.equal(opencode.parse(r.stdout, NOW, r.status).status, "none");
});

// ---- Bar: a failed read keeps the last good reading ----

test("a failed Claude read keeps the last good reading on the bar, marked stale", () => {
  const sb = sandbox();
  const up = fake(sb, "claude-up", `printf '%s\\n' '${CLAUDE_REPLY}'`);
  const down = fake(sb, "claude-down", "exit 1");

  const first = helper(sb, "claude.sh", { env: { AGENT_QUOTA_CLAUDE: up } });
  let entry = remember(null, claude.parse(first.stdout, NOW, first.status), NOW);
  assert.equal(shown(entry).stale, false);

  const second = helper(sb, "claude.sh", { env: { AGENT_QUOTA_CLAUDE: down } });
  entry = remember(entry, claude.parse(second.stdout, NOW + 400, second.status), NOW + 400);
  const s = shown(entry);
  assert.equal(s.stale, true);
  assert.equal(s.reading.windows.length, 2);
  assert.match(s.error, /Claude didn't answer/);
});
