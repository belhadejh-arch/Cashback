import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { test } from "node:test";
import { zipFunctions } from "@netlify/zip-it-and-ship-it";
import { BlobsServer } from "@netlify/blobs/server";
import { setEnvironmentContext } from "@netlify/blobs";

const artifact = fileURLToPath(new URL("../", import.meta.url));
const externals = ["@google-cloud/storage", "pg", "pino", "pino-http"];
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aKnkAAAAASUVORK5CYII=", "base64");

test("Netlify packages the API and preserves account sessions and private binary uploads", { timeout: 120_000 }, async (t) => {
  const output = path.join(artifact, "dist/netlify-check");
  await rm(output, { recursive: true, force: true });
  const [bundle] = await zipFunctions(path.join(artifact, "dist/netlify"), output, {
    archiveFormat: "none", basePath: artifact,
    config: { "*": { nodeBundler: "esbuild", externalNodeModules: externals } },
  });
  assert.equal(bundle.runtimeAPIVersion, 2);
  const entry = pathToFileURL(path.join(bundle.path, "dist/netlify/cashback.mjs")).href;

  await t.test("missing production configuration returns JSON 503, not HTML or a crash", () => {
    const check = spawnSync(process.execPath, ["--input-type=module", "-e", `
      const {default: handler} = await import(${JSON.stringify(entry)});
      const r = await handler(new Request("https://test.invalid/api/cashback/health"), {});
      if(r.status !== 503 || (await r.json()).error !== "BACKEND_NOT_CONFIGURED") process.exit(1);
    `], { env: { ...process.env, NODE_ENV: "production", NEON_DATABASE_URL: "" } });
    assert.equal(check.status, 0, check.stderr.toString());
  });

  if (!process.env.NEON_DEV_DATABASE_URL) {
    t.diagnostic("Development Neon is not configured; skipped database-backed account tests.");
    return;
  }
  // Never run these account-creation tests against the production database.
  process.env.NODE_ENV = "development";
  process.env.LOG_LEVEL = "silent";
  const mediaDirectory = await mkdtemp(path.join(artifact, "dist/blobs-test-"));
  const mediaServer = new BlobsServer({ directory: mediaDirectory, logger() {} });
  const address = await mediaServer.start();
  setEnvironmentContext({
    siteID: "local-netlify-test", token: randomBytes(24).toString("hex"),
    edgeURL: `http://127.0.0.1:${address.port}`,
    uncachedEdgeURL: `http://127.0.0.1:${address.port}`,
  });
  const { default: handler } = await import(entry);
  const call = (route, method = "GET", data, cookie) => handler(new Request(`https://test.invalid${route}`, {
    method,
    headers: { ...(data && !Buffer.isBuffer(data) ? { "content-type": "application/json" } : {}),
      ...(Buffer.isBuffer(data) ? { "content-type": "image/png" } : {}),
      ...(cookie ? { cookie } : {}) },
    ...(data === undefined ? {} : { body: Buffer.isBuffer(data) ? data : JSON.stringify(data) }),
  }), { ip: "127.0.0.1", requestId: "netlify-runtime-regression" });
  const suffix = randomUUID().replaceAll("-", "").slice(0, 12);
  const password = randomBytes(24).toString("base64url");
  let customerCookie, merchantCookie;
  try {
    await t.test("health, rewritten paths and unauthenticated session", async () => {
      assert.equal((await call("/api/cashback/health")).status, 200);
      assert.equal((await call("/.netlify/functions/cashback/cashback/health")).status, 200);
      assert.equal((await call("/api/cashback/session")).status, 401);
    });
    await t.test("customer signup, login, cookie restoration and wrong-password rejection", async () => {
      const email = `netlify-customer-${suffix}@example.test`;
      const registration = await call("/api/cashback/register", "POST", {
        name: `Netlify Customer ${suffix}`, email, password, role: "customer", country: "Algeria",
      });
      assert.equal(registration.status, 201, await registration.clone().text());
      const cookieHeader = registration.headers.get("set-cookie");
      assert.match(cookieHeader, /HttpOnly/i);
      assert.match(cookieHeader, /SameSite=Lax/i);
      assert.match(cookieHeader, /Path=\//i);
      customerCookie = cookieHeader.split(";")[0];
      const session = await call("/api/cashback/session", "GET", undefined, customerCookie);
      assert.equal(session.status, 200);
      assert.equal((await session.json()).profile.role, "customer");
      const login = await call("/api/cashback/auth/login", "POST", { identifier: email, password, role: "customer" });
      assert.equal(login.status, 200);
      customerCookie = login.headers.get("set-cookie").split(";")[0];
      assert.equal((await call("/api/cashback/auth/login", "POST", { identifier: email, password: "incorrect-password", role: "customer" })).status, 401);
    });
    await t.test("merchant signup and login retain the pending application state", async () => {
      const email = `netlify-merchant-${suffix}@example.test`;
      const response = await call("/api/cashback/register", "POST", {
        name: `Netlify Merchant ${suffix}`, email, password, role: "merchant",
        phone: `077${Date.now().toString().slice(-7)}`, country: "Algeria", city: "غرداية",
        address: "Netlify integration test", mapsUrl: "https://maps.google.com/?q=Ghardaia",
        category: "restaurants", logoData: `data:image/png;base64,${png.toString("base64")}`,
      });
      assert.equal(response.status, 201, await response.clone().text());
      const login = await call("/api/cashback/auth/login", "POST", { identifier: email, password, role: "merchant" });
      assert.equal(login.status, 200);
      merchantCookie = login.headers.get("set-cookie").split(";")[0];
      const session = await call("/api/cashback/session", "GET", undefined, merchantCookie);
      assert.equal(session.status, 200);
      assert.equal((await session.json()).profile.role, "merchant");
      assert.equal((await call("/api/cashback/auth/login", "POST", { identifier: email, password, role: "customer" })).status, 403);
    });
    await t.test("private upload survives separate calls, checks ownership and cannot be replayed", async () => {
      const response = await call("/api/cashback/profile/photo/upload-url", "POST", {
        contentType: "image/png", size: png.length,
      }, customerCookie);
      assert.equal(response.status, 201, await response.clone().text());
      const upload = await response.json();
      assert.equal((await call(upload.uploadURL, "PUT", png, merchantCookie)).status, 403);
      assert.equal((await call(upload.uploadURL, "PUT", png, customerCookie)).status, 201);
      assert.equal((await call(upload.uploadURL, "PUT", png, customerCookie)).status, 404);
      assert.equal((await call("/api/cashback/profile/photo", "PATCH", {
        uploadId: upload.uploadId, objectPath: upload.objectPath,
      }, customerCookie)).status, 200);
      const image = await call("/api/cashback/profile/photo", "GET", undefined, customerCookie);
      assert.equal(image.status, 200);
      assert.equal(image.headers.get("content-type"), "image/png");
      assert.deepEqual(Buffer.from(await image.arrayBuffer()), png);
    });
    await t.test("logout expires the session and prevents further access", async () => {
      const response = await call("/api/cashback/auth/logout", "POST", {}, customerCookie);
      assert.equal(response.status, 200);
      assert.match(response.headers.get("set-cookie"), /Expires=/i);
      assert.equal((await call("/api/cashback/session", "GET", undefined, customerCookie)).status, 401);
    });
  } finally {
    await mediaServer.stop();
    await rm(mediaDirectory, { recursive: true, force: true });
  }
});
