// OpenCode Go: its 5-hour, weekly and monthly allowance, from opencode.ai's usage
// endpoint (helpers/opencode.sh). That endpoint takes the OpenCode key, so the helper
// reads the one OpenCode saved at login and sends it only to opencode.ai; nothing
// here sees it. The helper prints the reply, then the HTTP status on the last line.
import { ok, none, fail, win, epoch, json, HOUR, DAY } from "../lib/quota.js";

const WINDOWS = [
  ["rolling", "5-hour", "5h", 5 * HOUR],
  ["weekly", "Weekly", "wk", 7 * DAY],
  // Anchored on the subscription's anniversary: no fixed length to pace against.
  ["monthly", "Monthly", "mo", null],
];

export function parse(text, _now, code) {
  if (code === 3) return none("Not signed in: run `opencode auth login` and pick OpenCode Go");
  const lines = text.trim().split("\n");
  const status = Number(lines.pop());
  if (!status) return fail(code ? `Couldn't reach opencode.ai (curl ${code})` : "No answer from opencode.ai");
  const body = json(lines.join("\n"));
  if (status === 401) return fail("opencode.ai didn't accept the saved key: log in again");
  if (status === 403) return none("No OpenCode Go subscription on this key");
  if (status !== 200) return fail(`opencode.ai answered ${status}`);
  const usage = body?.usage;
  if (!usage) return fail("opencode.ai sent no usage");
  const windows = [];
  for (const [key, label, short, period] of WINDOWS) {
    const w = usage[key];
    if (typeof w?.percent === "number") windows.push(win({ id: key, label, short, used: w.percent, resetsAt: epoch(w.resetsAt), period }));
  }
  return windows.length ? ok(windows, "Go") : fail("opencode.ai sent no limits");
}

export default {
  id: "opencode", name: "OpenCode", icon: "icons/opencode.svg", tint: true, helper: "helpers/opencode.sh",
  // opencode.ai asks background requests to say which install they come from.
  args: (install) => [install],
  parse,
};
