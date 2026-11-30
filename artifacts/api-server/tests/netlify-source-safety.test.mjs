import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const root = new URL("../../../", import.meta.url);
const archivedPages = [
  ".migration-backup/artifacts/cashback-app/source-original/index.html",
  ".migration-backup/artifacts/cashback-app/source-original/index-5.html",
  "artifacts/cashback-app/source-original/index.html",
  "artifacts/cashback-app/source-original/index-5.html",
];
// Construct the detector without embedding an example credential in the repo.
const legacyApiKey = new RegExp(["AI", "za"].join("") + "[0-9A-Za-z_-]{35}");

for (const path of archivedPages) {
  test(`legacy page is preserved without embedded API credentials: ${path}`, async () => {
    const source = await readFile(new URL(path, root), "utf8");
    assert.ok(source.includes("<html"), "Preserve the archived HTML page");
    assert.ok(source.includes("FB_CONFIG"), "Preserve the archived configuration structure");
    assert.equal(legacyApiKey.test(source), false, "Remove the credential; never bypass secrets scanning");
    assert.match(source, /apiKey:\s*["']["']/);
  });
}

test("Netlify keeps secrets scanning enabled and deploys both frontend and API", async () => {
  const config = await readFile(new URL("netlify.toml", root), "utf8");
  assert.doesNotMatch(config, /SECRETS_SCAN_[A-Z_]+\s*=/);
  assert.match(config, /run build:netlify/);
  assert.match(config, /publish = "artifacts\/cashback-app\/dist\/public"/);
  assert.match(config, /directory = "artifacts\/api-server\/dist\/netlify"/);
  assert.match(config, /to = "\/\.netlify\/functions\/cashback\/:splat"/);
});
