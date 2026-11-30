// Development-only fixture setup for the real Navio Sandbox browser journey.
// This creates only uniquely named test accounts; it never changes existing users.
import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { build } from "esbuild";

if (!process.env.NEON_DEV_DATABASE_URL || process.env.NODE_ENV === "production" ||
    (process.env.ONECLICK_MODE ?? "test") !== "test") {
  throw new Error("Sandbox fixtures require development mode and a development database");
}
if (process.env.NEON_DATABASE_URL && process.env.NEON_DATABASE_URL === process.env.NEON_DEV_DATABASE_URL) {
  throw new Error("Refusing test fixtures against the production database");
}
const validation = await fetch("https://api.oneclickdz.com/v3/validate", {
  headers: { "X-Access-Token": process.env.ONECLICK_API_KEY ?? "" },
  signal: AbortSignal.timeout(15000),
});
const validated = await validation.json();
if (!validation.ok || validated.data?.apiKey?.type !== "SANDBOX" ||
    validated.data?.apiKey?.isEnabled !== true) throw new Error("Sandbox key required");
process.env.NODE_ENV = "development";
const artifact = fileURLToPath(new URL("../", import.meta.url));
const library = path.join(artifact, "dist/navio-fixture-lib.mjs");
await build({
  stdin: {
    contents: `export * from "./src/lib/cashback-neon.ts"; export {pool} from "@workspace/db";`,
    resolveDir: artifact, loader: "ts",
  },
  bundle: true, platform: "node", format: "esm", outfile: library, external: ["pg"],
});
const { mutateCashbackState, documentWrite, hashPassword, emailLookupId, pool } =
  await import(pathToFileURL(library));
const suffix = randomUUID().replaceAll("-", "").slice(0, 12);
const accounts = ["algeria", "libya", "admin"].map((kind) => ({
  kind, uid: `u_navio_${suffix}_${kind}`, eid: `${kind === "admin" ? "a" : "m"}_navio_${suffix}_${kind}`,
  name: `Navio Test ${kind} ${suffix}`, email: `navio-${kind}-${suffix}@example.test`,
  password: randomBytes(24).toString("base64url"),
  role: kind === "admin" ? "admin" : "merchant", country: kind === "libya" ? "Libya" : "Algeria",
}));
try {
  await mutateCashbackState(state => {
    const writes = [];
    for (const account of accounts) {
      const password = hashPassword(account.password);
      writes.push(
        documentWrite("account_emails", emailLookupId(account.email), { uid: account.uid }, false),
        documentWrite("accounts", account.uid, {
          email: account.email, passwordSalt: password.salt, passwordHash: password.hash, createdAt: Date.now(),
        }, false),
        documentWrite("users", account.uid, {
          eid: account.eid, role: account.role, name: account.name, email: account.email,
          country: account.country, preferences: { language: "ar", theme: "dark" },
        }, false),
      );
      if (account.role === "merchant") state.merchants.push({
        id: account.eid, profileUid: account.uid, name: account.name, country: account.country,
        status: "active", cat: "restaurants", city: account.kind === "libya" ? "Tripoli" : "Algiers",
        address: "Sandbox test fixture", topupBalance: 0, payoutBalance: 0, payoutDebt: 0,
        reservedWithdrawalBalance: 0, createdAt: Date.now(),
      });
    }
    state.audit.unshift({
      id: `audit_${randomUUID()}`, action: "navio_sandbox_fixture_created",
      merchantIds: accounts.filter(a => a.role === "merchant").map(a => a.eid), at: Date.now(),
    });
    return { result: null, extraWrites: writes };
  });
  const output = path.resolve(artifact, "../../generated-artifacts/navio-sandbox-fixture.json");
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify({ suffix, accounts }, null, 2), { mode: 0o600 });
  console.log("Created isolated test accounts. Credentials saved only in generated-artifacts/navio-sandbox-fixture.json.");
} finally {
  await pool.end();
}
