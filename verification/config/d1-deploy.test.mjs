import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { inspectD1Binding } from "../../scripts/check-d1-deploy.mjs";

const config = await readFile(new URL("../../wrangler.toml", import.meta.url), "utf8");

test("deployment preflight identifies the checked-in local placeholder", () => {
  assert.deepEqual(inspectD1Binding(config), { ok: false, reason: "placeholder_id" });
});

test("deployment preflight rejects missing bindings and malformed IDs", () => {
  assert.deepEqual(inspectD1Binding("name = 'site'"), { ok: false, reason: "missing_binding" });
  assert.deepEqual(inspectD1Binding('[[d1_databases]]\nbinding = "DB"\ndatabase_id = "bad"\n'), { ok: false, reason: "invalid_id" });
});

test("deployment preflight accepts a correctly shaped non-placeholder UUID", () => {
  const id = "12345678-1234-4234-9234-123456789abc";
  assert.deepEqual(inspectD1Binding(`[[d1_databases]]\nbinding = "DB"\ndatabase_id = "${id}"\nmigrations_dir = "migrations"\n\n[assets]\n`), { ok: true, id });
});
