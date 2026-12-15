import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { build } from "esbuild";

async function bundledModule(entry, stubDatabase = false) {
  const result = await build({
    entryPoints: [new URL(entry, import.meta.url).pathname],
    bundle: true, platform: "node", format: "esm", write: false,
    plugins: stubDatabase ? [{
      name: "no-database-for-provider-unit-tests",
      setup(builder) {
        builder.onResolve({ filter: /^\.\/cashback-neon$/ }, () => ({ path: "errors", namespace: "unit" }));
        builder.onLoad({ filter: /.*/, namespace: "unit" }, () => ({
          contents: `export class CashbackError extends Error {
            constructor(status, code) { super(code); this.status = status; this.code = code; }
          }`,
        }));
      },
    }] : [],
  });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`);
}
const { applyOneClickVerification } = await bundledModule("../src/lib/oneclick-ledger.ts");
const { createOneClickPaymentLink, checkOneClickPayment, getOneClickMode } = await bundledModule("../src/lib/oneclick.ts", true);
const { navioConfigurationError } = await bundledModule("../../cashback-app/src/lib/navio-configuration-error.ts");
const paymentRef = "OCPL-ABC123-DEF4";
const order = {
  id: "top_test", reference: "NAV-TEST", merchantId: "merchant_dz",
  paymentMethodId: "oneclick-navio", paymentRef, currency: "DZD", amount: 1000,
  mode: "test", isSandbox: true, status: "pending", createdAt: Date.now(),
};
const freshState = () => ({
  settings: { notificationsEnabled: true },
  merchantTopups: [{ ...order }],
  merchants: [{ id: "merchant_dz", status: "active", country: "Algeria", topupBalance: 25, payoutBalance: 90 }],
  audit: [], notes: [], merchantCommissionLedger: [], merchantCommissionSettlements: [],
});
const confirmed = { paymentRef, status: "confirmed", amount: 1000, currency: "DZD", isSandbox: true };
const apply = (state, payment = confirmed, extra = {}) => applyOneClickVerification(state, {
  topupId: order.id, merchantId: order.merchantId, paymentRef, expectedSandbox: true, payment, ...extra,
});

test("1,000 DZD confirmed top-up credits once into the unified merchant wallet", () => {
  const state = freshState();
  assert.equal(apply(state).credited, true);
  assert.equal(state.merchants[0].walletBalance, 1115);
  assert.equal(state.merchants[0].topupBalance, 0);
  assert.equal(state.merchants[0].payoutBalance, 0);
  assert.equal(state.merchantTopups[0].status, "paid");
  for (let i = 0; i < 10; i++) assert.equal(apply(state).credited, false);
  assert.equal(state.merchants[0].walletBalance, 1115);
  assert.equal(state.audit.filter(row => row.action === "merchant_topup_oneclick_paid").length, 1);
});
for (const status of ["pending", "failed", "expired", "cancelled"]) {
  test(`${status} never credits the merchant`, () => {
    const state = freshState();
    const result = apply(state, { paymentRef, status });
    assert.equal(result.credited, false);
    assert.equal(result.status, status);
    assert.equal(state.merchants[0].topupBalance, 25);
  });
}
for (const patch of [
  { amount: 999 }, { currency: "LYD" }, { paymentRef: "OCPL-OTHER1-OTHER" },
  { isSandbox: false }, { amount: undefined }, { currency: undefined },
]) {
  test(`mismatched provider detail blocks credit: ${JSON.stringify(patch)}`, () => {
    const state = freshState();
    assert.equal(apply(state, { ...confirmed, ...patch }).mismatch, true);
    assert.equal(state.merchantTopups[0].status, "pending");
    assert.equal(state.merchants[0].topupBalance, 25);
  });
}
test("wrong merchant/order cannot apply the payment; manual orders stay untouched", () => {
  const state = freshState();
  assert.equal(apply(state, confirmed, { merchantId: "another_merchant" }), null);
  state.merchantTopups[0].paymentMethodId = "manual-bank";
  assert.equal(apply(state), null);
  assert.equal(state.merchants[0].topupBalance, 25);
});
test("Libyan and suspended merchants cannot receive Navio credits", () => {
  for (const patch of [{ country: "Libya" }, { status: "suspended" }]) {
    const state = freshState();
    Object.assign(state.merchants[0], patch);
    assert.equal(apply(state).credited, false);
    assert.equal(state.merchants[0].topupBalance, 25);
  }
});
test("existing reward-first debt settlement is preserved without duplicate settlement", () => {
  const state = freshState();
  state.merchantCommissionLedger.push({
    id: "commission1", merchantId: "merchant_dz", rewardOutstanding: 40,
    platformCommissionOutstanding: 20, createdAt: 1,
  });
  apply(state);
  assert.equal(state.merchants[0].walletBalance, 1055);
  assert.equal(state.merchantTopups[0].commissionSettlementAmount, 60);
  assert.equal(state.merchantCommissionSettlements.length, 1);
  apply(state);
  assert.equal(state.merchants[0].walletBalance, 1055);
  assert.equal(state.merchantCommissionSettlements.length, 1);
});
test("provider adapter uses official authentication, endpoints, amounts and strict status verification", async (t) => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.ONECLICK_API_KEY;
  const originalMode = process.env.ONECLICK_MODE;
  const calls = [];
  process.env.ONECLICK_API_KEY = `unit-test-only-${randomUUID()}`;
  process.env.ONECLICK_MODE = "test";
  let statusPayload = {
    success: true,
    data: { status: "CONFIRMED", paymentRef, transactionDetails: { amount: 1000, currency: "DZD", isSandbox: true } },
  };
  let statusCode = 200;
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    assert.equal(options.headers["X-Access-Token"], process.env.ONECLICK_API_KEY);
    assert.equal(options.headers.Authorization, undefined);
    if (url.endsWith("/v3/validate")) return Response.json({
      success: true, data: { apiKey: { type: "SANDBOX", isEnabled: true } },
    });
    if (url.endsWith("/v3/ocpay/createLink")) return Response.json({
      success: true,
      data: {
        paymentRef, paymentUrl: `https://pay.ocdz.link/pay/${paymentRef}`,
        paymentLink: { ref: paymentRef, isSandbox: true, productInfo: { amount: 1000 } },
      },
    });
    return Response.json(statusPayload, { status: statusCode });
  };
  try {
    await t.test("create sends DZD amount and a saved-order redirect", async () => {
      const link = await createOneClickPaymentLink({
        amount: 1000, title: "CASH BACK NAV-TEST", description: "Merchant top-up",
        redirectUrl: "https://example.test/merchant/topups?navioOrder=top_test",
      });
      assert.equal(link.paymentRef, paymentRef);
      const sent = JSON.parse(calls[1].options.body);
      assert.equal(sent.productInfo.amount, 1000);
      assert.equal(sent.feeMode, "NO_FEE");
      assert.equal(sent.redirectUrl, "https://example.test/merchant/topups?navioOrder=top_test");
      assert.equal(calls[1].url, "https://api.oneclickdz.com/v3/ocpay/createLink");
    });
    await t.test("confirmation uses checkPayment and preserves verified amount/currency", async () => {
      const snapshot = await checkOneClickPayment(paymentRef);
      assert.equal(snapshot.status, "confirmed");
      assert.equal(snapshot.amount, 1000);
      assert.equal(snapshot.currency, "DZD");
      assert.equal(calls.at(-1).url, `https://api.oneclickdz.com/v3/ocpay/checkPayment/${paymentRef}`);
    });
    await t.test("missing transaction details cannot confirm", async () => {
      statusPayload = { success: true, data: { status: "CONFIRMED", paymentRef } };
      await assert.rejects(checkOneClickPayment(paymentRef), /ONECLICK_PAYMENT_DETAILS_INVALID/);
    });
    await t.test("unknown provider status remains pending", async () => {
      statusPayload = { success: true, data: { status: "NEW_UNKNOWN_STATE", paymentRef } };
      assert.equal((await checkOneClickPayment(paymentRef)).status, "pending");
    });
    await t.test("official expired error never confirms", async () => {
      statusPayload = { success: false, error: { code: "PAYMENT_EXPIRED" } };
      statusCode = 410;
      assert.equal((await checkOneClickPayment(paymentRef)).status, "expired");
    });
    await t.test("test mode refuses a production key", async () => {
      process.env.ONECLICK_API_KEY = `unit-test-only-${randomUUID()}`;
      globalThis.fetch = async () => Response.json({
        success: true, data: { apiKey: { type: "PRODUCTION", isEnabled: true } },
      });
      await assert.rejects(checkOneClickPayment(paymentRef), /ONECLICK_KEY_MODE_MISMATCH/);
    });
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.ONECLICK_API_KEY;
    else process.env.ONECLICK_API_KEY = originalKey;
    if (originalMode === undefined) delete process.env.ONECLICK_MODE;
    else process.env.ONECLICK_MODE = originalMode;
  }
});
test("manual admin approval cannot bypass gateway verification and Libya form remains wired", async () => {
  const routes = await readFile(new URL("../src/routes/cashback-merchant.ts", import.meta.url), "utf8");
  assert.match(routes, /GATEWAY_PAYMENT_REQUIRES_VERIFICATION/);
  assert.match(routes, /CreateCashbackMerchantTopupBody\.safeParse\(req\.body\)/);
  const ui = await readFile(new URL("../../cashback-app/src/components/merchant-workspace/MerchantWorkspace.tsx", import.meta.url), "utf8");
  assert.match(ui, /merchantCountry === 'Algeria' &&.*NavioTopup/);
  assert.match(ui, /onSubmit=\{requestTopup\}/);
  assert.doesNotMatch(ui, /params\.get\('topup'\) === 'success'/);
});
test("Navio amounts are whole DZD, not fractional DZD", async () => {
  const { CreateOneClickMerchantTopupBody } = await bundledModule(
    "../../../lib/api-zod/src/generated/api.ts",
  );
  assert.equal(CreateOneClickMerchantTopupBody.safeParse({ amount: 1000 }).success, true);
  for (const amount of [999, 1000.5, 500001, -1000]) {
    assert.equal(CreateOneClickMerchantTopupBody.safeParse({ amount }).success, false);
  }
});
test("Netlify defaults to Production with a key-only configuration and refuses Sandbox", async () => {
  const original = {
    key: process.env.ONECLICK_API_KEY,
    mode: process.env.ONECLICK_MODE,
    runtime: process.env.CASHBACK_RUNTIME,
  };
  try {
    process.env.ONECLICK_API_KEY = `unit-test-only-${randomUUID()}`;
    process.env.CASHBACK_RUNTIME = "netlify";
    delete process.env.ONECLICK_MODE;
    assert.equal(getOneClickMode(), "production");
    process.env.ONECLICK_MODE = "test";
    assert.throws(getOneClickMode, /ONECLICK_PRODUCTION_REQUIRED/);
  } finally {
    for (const [name, value] of [
      ["ONECLICK_API_KEY", original.key],
      ["ONECLICK_MODE", original.mode],
      ["CASHBACK_RUNTIME", original.runtime],
    ]) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});
test("creation and verification share strict, normalized payment-mode settings", () => {
  const originalMode = process.env.ONECLICK_MODE;
  const originalRuntime = process.env.CASHBACK_RUNTIME;
  try {
    process.env.CASHBACK_RUNTIME = "netlify";
    for (const [configured, expected] of [[" PRODUCTION ", "production"], [" Production ", "production"]]) {
      process.env.ONECLICK_MODE = configured;
      assert.equal(getOneClickMode(), expected);
    }
    process.env.ONECLICK_MODE = "live";
    assert.throws(getOneClickMode, /ONECLICK_MODE_INVALID/);
    process.env.ONECLICK_MODE = " ";
    assert.equal(getOneClickMode(), "production");
  } finally {
    if (originalMode === undefined) delete process.env.ONECLICK_MODE;
    else process.env.ONECLICK_MODE = originalMode;
    if (originalRuntime === undefined) delete process.env.CASHBACK_RUNTIME;
    else process.env.CASHBACK_RUNTIME = originalRuntime;
  }
});
test("Navio configuration failures identify the missing setting in every language without exposing diagnostics", () => {
  for (const code of [
    "ONECLICK_NOT_CONFIGURED", "ONECLICK_MODE_REQUIRED", "ONECLICK_MODE_INVALID",
    "ONECLICK_KEY_MODE_MISMATCH", "ONECLICK_PRODUCTION_KEY_REQUIRED", "ONECLICK_PRODUCTION_REQUIRED", "ONECLICK_APP_URL_REQUIRED",
    "ONECLICK_APP_URL_INVALID", "ONECLICK_ORDER_MODE_MISMATCH",
  ]) {
    for (const language of ["ar", "en", "fr"]) {
      const message = navioConfigurationError({ data: { error: code, detail: "private-provider-detail" } }, language);
      assert.ok(message.includes(code));
      assert.ok(!message.includes("private-provider-detail"));
    }
  }
  for (const code of ["__proto__", "toString", "UNKNOWN_PROVIDER_DETAIL"]) {
    assert.equal(navioConfigurationError({ data: { error: code } }, "ar"), null);
  }
});
