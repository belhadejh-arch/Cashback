import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";

async function load(entry) {
  const result = await build({
    entryPoints: [new URL(entry, import.meta.url).pathname],
    platform: "node", format: "esm", bundle: true, write: false,
  });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`);
}
const { databaseFailure } = await load("../src/lib/database-failure.ts");
const { backendErrorMessage } = await load("../../cashback-app/src/lib/backend-error.ts");

for (const [code, expected] of [
  ["42P01", "DATABASE_SCHEMA_UNAVAILABLE"], ["42703", "DATABASE_SCHEMA_UNAVAILABLE"],
  ["28P01", "DATABASE_CONFIGURATION_ERROR"], ["42501", "DATABASE_CONFIGURATION_ERROR"],
  ["3D000", "DATABASE_CONFIGURATION_ERROR"], ["08006", "DATABASE_UNAVAILABLE"],
  ["ECONNRESET", "DATABASE_UNAVAILABLE"], ["ENOTFOUND", "DATABASE_UNAVAILABLE"],
]) {
  test(`account database failure ${code} has a safe actionable response`, () => {
    const result = databaseFailure({ code, message: "sensitive database diagnostic", detail: "private detail" });
    assert.deepEqual(result, { error: expected });
    assert.doesNotMatch(JSON.stringify(result), /sensitive|private/);
    for (const language of ["ar", "en", "fr"]) {
      assert.ok(backendErrorMessage({ data: result }, language));
    }
  });
}
test("wrapped and aggregate connection errors are classified, not swallowed", () => {
  assert.deepEqual(databaseFailure({ cause: { code: "42P01" } }), { error: "DATABASE_SCHEMA_UNAVAILABLE" });
  assert.deepEqual(databaseFailure(new AggregateError([{ code: "ETIMEDOUT" }], "failed")), { error: "DATABASE_UNAVAILABLE" });
  const cyclic = {}; cyclic.cause = cyclic;
  assert.equal(databaseFailure(cyclic), null);
});
test("validation, duplicate-account constraints and unknown bugs are not disguised as connection errors", () => {
  for (const error of [null, new Error("bug"), { code: "23505" }, { code: "INVALID_REQUEST" }]) {
    assert.equal(databaseFailure(error), null);
  }
  assert.equal(backendErrorMessage({ data: { error: "EMAIL_ALREADY_REGISTERED" } }, "ar"), null);
});
