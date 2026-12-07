import claude from "./claude.js";
import codex from "./codex.js";
import opencode from "./opencode.js";
import copilot from "./copilot.js";

// The order on the bar and in the card. A layout picks some with `props.providers`.
export const PROVIDERS = [claude, codex, opencode, copilot];
