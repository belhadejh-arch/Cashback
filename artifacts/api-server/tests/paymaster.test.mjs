import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { build } from "esbuild";

async function bundledModule(entry, databaseStub = false) {
  const result = await build({
    entryPoints: [new URL(entry, import.meta.url).pathname],
    bundle: true,
    platform: "node",
    format: "esm",
    write: false,
    plugins: databaseStub ? [{
      name: "paymaster-pure-unit-stubs",
      setup(builder) {
        builder.onResolve({ filter: /^\.\/cashback-neon$/ }, () => ({ path: "stub", namespace: "paymaster-test" }));
        builder.onLoad({ filter: /.*/, namespace: "paymaster-test" }, () => ({
          contents: `export class CashbackError extends Error {
            constructor(status, code) { super(code); this.status = status; this.code = code; }
          }`,
        }));
      },
    }] : [],
  });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`);
}

const {
  getPayMasterPayment,
} = await bundledModule("../src/lib/paymaster.ts", true);
const { applyPayMasterVerification } = await bundledModule("../src/lib/paymaster-ledger.ts");
const fakePaymentId = "unit-payment-4721";
const fakeMerchantId = "unit-merchant-85";
const order = {
  id: "top_unit123",
  reference: "PM-UNIT-ORDER-15",
  merchantId: "libyan-shop",
  merchantUid: "unit-user",
  providerMerchantId: fakeMerchantId,
  paymentMethodId: "paymaster-card",
  paymentRef: fakePaymentId,
  paymentUrl: "https://psp.paymaster.ly/cpay/unit",
  country: "Libya",
  amount: 12.5,
  currency: "LYD",
  status: "pending",
};
const settledPayment = {
  status: "settled",
  paymentId: fakePaymentId,
  merchantId: fakeMerchantId,
  orderNo: order.reference,
  amount: 12.5,
  currency: "LYD",
  testMode: false,
};
function newState() {
  return {
    merchantTopups: [{ ...order }],
    merchants: [{ id: order.merchantId, country: "Libya", status: "active", topupBalance: 7, payoutBalance: 55 }],
    merchantCommissionLedger: [],
    merchantCommissionSettlements: [],
    audit: [],
    notes: [],
    settings: { notificationsEnabled: false },
  };
}

test("PayMaster provider rejection returns only sanitized diagnostics and accepts raw or prefixed tokens", async () => {
  const originalFetch = globalThis.fetch;
  const originalToken = process.env.PAYMASTER_API_TOKEN;
  const originalMerchant = process.env.PAYMASTER_MERCHANT_ID;
  try {
    process.env.PAYMASTER_API_TOKEN = "Bearer unit-test-token";
    process.env.PAYMASTER_MERCHANT_ID = fakeMerchantId;
    globalThis.fetch = async (_url, options) => {
      assert.equal(options.headers.Authorization, "Bearer unit-test-token");
      return Response.json({
        code: "validation_error",
        message: "Token unit-test-token rejected for unit-merchant-85.",
        errors: ["Check the payment operation."],
      }, { status: 400 });
    };
    await assert.rejects(
      getPayMasterPayment(fakePaymentId),
      (error) => {
        assert.equal(error.code, "PAYMASTER_REQUEST_REJECTED");
        assert.equal(error.providerHttpStatus, 400);
        assert.equal(error.providerCode, "validation_error");
        assert.equal(error.providerDetail, "Token [redacted] rejected for [redacted]. · Check the payment operation.");
        assert.equal(error.message, "PAYMASTER_REQUEST_REJECTED");
        return true;
      },
    );
  } finally {
    globalThis.fetch = originalFetch;
    if (originalToken === undefined) delete process.env.PAYMASTER_API_TOKEN;
    else process.env.PAYMASTER_API_TOKEN = originalToken;
    if (originalMerchant === undefined) delete process.env.PAYMASTER_MERCHANT_ID;
    else process.env.PAYMASTER_MERCHANT_ID = originalMerchant;
  }
});

test("payment verification reads provider state and retains server-verified fields", async () => {
  const originalFetch = globalThis.fetch;
  const originalToken = process.env.PAYMASTER_API_TOKEN;
  const originalMerchant = process.env.PAYMASTER_MERCHANT_ID;
  try {
    process.env.PAYMASTER_API_TOKEN = "test-placeholder-token";
    process.env.PAYMASTER_MERCHANT_ID = fakeMerchantId;
    let requestUrl = "";
    globalThis.fetch = async (url) => {
      requestUrl = String(url);
      return Response.json({
        id: fakePaymentId, status: "Settled", merchantId: fakeMerchantId, testMode: false,
        amount: { value: "12.50", currency: "LYD" },
        invoice: { orderNo: order.reference },
      });
    };
    assert.deepEqual(await getPayMasterPayment(fakePaymentId), settledPayment);
    assert.equal(requestUrl, `https://psp.paymaster.ly/api/v2/payments/${fakePaymentId}`);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalToken === undefined) delete process.env.PAYMASTER_API_TOKEN;
    else process.env.PAYMASTER_API_TOKEN = originalToken;
    if (originalMerchant === undefined) delete process.env.PAYMASTER_MERCHANT_ID;
    else process.env.PAYMASTER_MERCHANT_ID = originalMerchant;
  }
});

test("a settled LYD payment credits a Libyan merchant's unified wallet once", () => {
  const state = newState();
  assert.equal(applyPayMasterVerification(state, { orderId: order.id, merchantId: order.merchantId, payment: settledPayment }).credited, true);
  assert.equal(state.merchants[0].walletBalance, 74.5);
  assert.equal(state.merchants[0].topupBalance, 0);
  assert.equal(state.merchants[0].payoutBalance, 0);
  assert.equal(state.merchantTopups[0].status, "paid");
  assert.ok(state.merchantTopups[0].paidAt);
  for (let i = 0; i < 5; i++) {
    assert.equal(applyPayMasterVerification(state, { orderId: order.id, merchantId: order.merchantId, payment: settledPayment }).credited, false);
  }
  assert.equal(state.merchants[0].walletBalance, 74.5);
  assert.equal(state.audit.filter((item) => item.action === "merchant_topup_paymaster_paid").length, 1);
});

for (const [label, patch] of [
  ["wrong amount", { amount: 12.49 }],
  ["wrong currency", { currency: "DZD" }],
  ["sandbox charge", { testMode: true }],
  ["wrong merchant account", { merchantId: "another-merchant" }],
  ["wrong order reference", { orderNo: "different-reference" }],
]) {
  test(`${label} is never credited`, () => {
    const state = newState();
    const result = applyPayMasterVerification(state, {
      orderId: order.id, merchantId: order.merchantId, payment: { ...settledPayment, ...patch },
    });
    assert.equal(result.mismatch, true);
    assert.equal(state.merchantTopups[0].status, "pending");
    assert.equal(state.merchants[0].topupBalance, 7);
  });
}
test("inactive or non-Libyan merchants cannot receive PayMaster balance credit", () => {
  for (const patch of [{ country: "Algeria" }, { status: "suspended" }]) {
    const state = newState();
    Object.assign(state.merchants[0], patch);
    assert.equal(applyPayMasterVerification(state, {
      orderId: order.id, merchantId: order.merchantId, payment: settledPayment,
    }).mismatch, true);
    assert.equal(state.merchants[0].topupBalance, 7);
  }
});
test("a callback using another provider payment ID cannot select or credit this order", () => {
  const state = newState();
  const result = applyPayMasterVerification(state, {
    orderId: order.id,
    merchantId: order.merchantId,
    payment: { ...settledPayment, paymentId: "another-payment" },
  });
  assert.equal(result, null);
  assert.equal(state.merchantTopups[0].status, "pending");
  assert.equal(state.merchants[0].topupBalance, 7);
});

for (const [providerStatus, localStatus] of [["pending", "pending"], ["failed", "failed"], ["cancelled", "cancelled"]]) {
  test(`${providerStatus} PayMaster payment never credits funds`, () => {
    const state = newState();
    const result = applyPayMasterVerification(state, {
      orderId: order.id, merchantId: order.merchantId,
      payment: { ...settledPayment, status: providerStatus },
    });
    assert.equal(result.status, localStatus);
    assert.equal(result.credited, false);
    assert.equal(state.merchants[0].topupBalance, 7);
  });
}

test("Libyan merchants use manual funding only; historical PayMaster orders remain verifiable", async () => {
  const routes = await readFile(new URL("../src/routes/cashback-merchant.ts", import.meta.url), "utf8");
  assert.match(routes, /\["oneclick-navio", "paymaster-card"\]\.includes\(parsed\.data\.paymentMethodId\)/);
  assert.match(routes, /\["oneclick-navio", "paymaster-card", "chargily"\]\.includes\(request\.paymentMethodId\)/);
  const ui = await readFile(new URL("../../cashback-app/src/components/merchant-workspace/MerchantWorkspace.tsx", import.meta.url), "utf8");
  assert.match(ui, /!?\['oneclick-navio', 'paymaster-card', 'chargily'\]\.includes\(str\(r\.id\)\)/);
  assert.doesNotMatch(ui, /PayMasterTopup/);
  assert.doesNotMatch(ui, /payerReference:'Payer reference'|payerReference:'Référence du payeur'|payerReference:'مرجع الدافع'/);
  assert.doesNotMatch(ui, /CCP/);
  assert.match(ui, /mw-topup-proof-box/);
  assert.match(ui, /انسخ رقم الحساب وتوجّه إلى محفظة الدفع الخاصة بك/);
  assert.match(ui, /onSubmit=\{requestTopup\}/);
  assert.match(ui, /merchantCountry === 'Algeria' && <><NavioTopup/);
  const admin = await readFile(new URL("../../cashback-app/src/components/merchant-workspace/MerchantAdminPanel.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(admin, /CCP/);
  assert.match(admin, /!\['oneclick-navio','paymaster-card','chargily'\]\.includes\(text\(r\.paymentMethodId\)\)/);
  assert.match(admin, /paymasterConfirmedTotal/);
  assert.match(admin, /paymasterFailedOrders\.length/);
  const paymasterRoute = await readFile(new URL("../src/routes/paymaster.ts", import.meta.url), "utf8");
  assert.match(paymasterRoute, /PAYMASTER_DISABLED/);
  assert.match(paymasterRoute, /\/topups\/:id\/verify/);
  assert.match(paymasterRoute, /\/notifications/);
  assert.match(admin, /providerErrorCode','lastError'/);
});
