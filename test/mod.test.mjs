import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PROVIDERS } from "../mods/agent-quota/providers/index.js";

const MOD = resolve(dirname(fileURLToPath(import.meta.url)), "../mods/agent-quota");

test("every provider's icon and helper, and the refresh icon, are in the mod", () => {
  const files = [...PROVIDERS.flatMap((p) => [p.icon, p.helper]), "icons/refresh.svg"];
  assert.deepEqual(files.filter((f) => !existsSync(join(MOD, f))), []);
});
