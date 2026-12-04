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
  createPayMasterInvoice,
  getPayMasterPayment,
  isPayMasterCheckoutUrl,
  assertPayMasterConfigured,
  isDefinitivePayMasterRejection,
  PayMasterRequestError,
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

test("only HTTPS links on the official PayMaster payment domain are accepted", () => {
  assert.equal(isPayMasterCheckoutUrl("https://psp.paymaster.ly/cpay/unit"), true);
  assert.equal(isPayMasterCheckoutUrl("https://secure.psp.paymaster.ly/cpay/unit"), true);
  for (const value of [
    "http://psp.paymaster.ly/cpay/unit",
    "https://evil.example/cpay/unit",
    "https://psp.paymaster.ly.evil.example/cpay/unit",
    "https://user@psp.paymaster.ly/cpay/unit",
    "invalid",
  ]) assert.equal(isPayMasterCheckoutUrl(value), false);
});

test("invoice request follows PayMaster Libya contract and returns its hosted card link", async () => {
  const originalFetch = globalThis.fetch;
  const originalToken = process.env.PAYMASTER_API_TOKEN;
  const originalMerchant = process.env.PAYMASTER_MERCHANT_ID;
  const originalPaymentMethod = process.env.Payment_Method;
  const calls = [];
  try {
    process.env.PAYMASTER_API_TOKEN = "test-placeholder-token";
    process.env.PAYMASTER_MERCHANT_ID = fakeMerchantId;
    process.env.Payment_Method = ["Bank", "Card"].join("");
    globalThis.fetch = async (url, options) => {
      calls.push({ url: String(url), options });
      return Response.json({ paymentId: fakePaymentId, url: "https://psp.paymaster.ly/cpay/unit" });
    };
    const result = await createPayMasterInvoice({
      orderNo: order.reference,
      description: "merchant funds",
      amount: 12.5,
      returnUrl: "https://cashback.example/merchant/topups?paymasterOrder=top_unit123",
      callbackUrl: "https://cashback.example/api/cashback/merchant/paymaster/notifications",
    });
    assert.deepEqual(result, { paymentId: fakePaymentId, checkoutUrl: "https://psp.paymaster.ly/cpay/unit" });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://psp.paymaster.ly/api/v2/invoices");
    assert.equal(calls[0].options.headers.Authorization, "Bearer test-placeholder-token");
    assert.equal(calls[0].options.headers["Idempotency-Key"], order.reference);
    const body = JSON.parse(calls[0].options.body);
    assert.equal(body.merchantId, fakeMerchantId);
    assert.equal(body.amount.value, 12.5);
    assert.equal(body.amount.currency, "LYD");
    assert.equal(body.paymentMethod, ["Bank", "Card"].join(""));
    assert.equal(body.testMode, false);
    assert.equal(body.invoice.orderNo, order.reference);
    assert.equal(body.invoice.expires > new Date().toISOString(), true);
    assert.equal(body.protocol.returnUrl.includes("paymasterOrder=top_unit123"), true);
    assert.ok(body.callbackUrl.endsWith("/paymaster/notifications"));
  } finally {
    globalThis.fetch = originalFetch;
    if (originalToken === undefined) delete process.env.PAYMASTER_API_TOKEN;
    else process.env.PAYMASTER_API_TOKEN = originalToken;
    if (originalMerchant === undefined) delete process.env.PAYMASTER_MERCHANT_ID;
    else process.env.PAYMASTER_MERCHANT_ID = originalMerchant;
    if (originalPaymentMethod === undefined) delete process.env.Payment_Method;
    else process.env.Payment_Method = originalPaymentMethod;
  }
});
test("missing PayMaster credentials fail closed before a payment request", () => {
  const originalToken = process.env.PAYMASTER_API_TOKEN;
  const originalMerchant = process.env.PAYMASTER_MERCHANT_ID;
  try {
    delete process.env.PAYMASTER_API_TOKEN;
    delete process.env.PAYMASTER_MERCHANT_ID;
    assert.throws(assertPayMasterConfigured, /PAYMASTER_NOT_CONFIGURED/);
  } finally {
    if (originalToken === undefined) delete process.env.PAYMASTER_API_TOKEN;
    else process.env.PAYMASTER_API_TOKEN = originalToken;
    if (originalMerchant === undefined) delete process.env.PAYMASTER_MERCHANT_ID;
    else process.env.PAYMASTER_MERCHANT_ID = originalMerchant;
  }
});

test("missing or unsupported PayMaster payment method fails closed", () => {
  const originalToken = process.env.PAYMASTER_API_TOKEN;
  const originalMerchant = process.env.PAYMASTER_MERCHANT_ID;
  const originalPaymentMethod = process.env.Payment_Method;
  try {
    process.env.PAYMASTER_API_TOKEN = "test-placeholder-token";
    process.env.PAYMASTER_MERCHANT_ID = fakeMerchantId;
    delete process.env.Payment_Method;
    assert.throws(assertPayMasterConfigured, /PAYMASTER_NOT_CONFIGURED/);
    process.env.Payment_Method = "unsupported";
    assert.throws(assertPayMasterConfigured, /PAYMASTER_CONFIGURATION_INVALID/);
  } finally {
    if (originalToken === undefined) delete process.env.PAYMASTER_API_TOKEN;
    else process.env.PAYMASTER_API_TOKEN = originalToken;
    if (originalMerchant === undefined) delete process.env.PAYMASTER_MERCHANT_ID;
    else process.env.PAYMASTER_MERCHANT_ID = originalMerchant;
    if (originalPaymentMethod === undefined) delete process.env.Payment_Method;
    else process.env.Payment_Method = originalPaymentMethod;
  }
});

test("PayMaster provider rejection returns only sanitized diagnostics and accepts raw or prefixed tokens", async () => {
  const originalFetch = globalThis.fetch;
  const originalToken = process.env.PAYMASTER_API_TOKEN;
  const originalMerchant = process.env.PAYMASTER_MERCHANT_ID;
  const originalPaymentMethod = process.env.Payment_Method;
  try {
    process.env.PAYMASTER_API_TOKEN = "Bearer unit-test-token";
    process.env.PAYMASTER_MERCHANT_ID = fakeMerchantId;
    process.env.Payment_Method = ["Bank", "Card"].join("");
    globalThis.fetch = async (_url, options) => {
      assert.equal(options.headers.Authorization, "Bearer unit-test-token");
      return Response.json({
        code: "validation_error",
        message: "Token unit-test-token rejected for unit-merchant-85.",
        errors: ["Check the payment operation."],
      }, { status: 400 });
    };
    await assert.rejects(
      createPayMasterInvoice({
        orderNo: order.reference, description: "unit test", amount: 12.5,
        returnUrl: "https://cashback.example/merchant/topups",
        callbackUrl: "https://cashback.example/api/cashback/merchant/paymaster/notifications",
      }),
      (error) => {
        assert.equal(error.code, "PAYMASTER_REQUEST_REJECTED");
        assert.equal(error.providerHttpStatus, 400);
        assert.equal(error.providerCode, "validation_error");
        assert.equal(error.providerDetail, "Token [redacted] rejected for [redacted]. · Check the payment operation.");
        assert.equal(error.message, "PAYMASTER_REQUEST_REJECTED");
        assert.equal(isDefinitivePayMasterRejection(error), true);
        return true;
      },
    );
    const retryable = new PayMasterRequestError(502, "PAYMASTER_UNAVAILABLE", 503, "service_unavailable");
    assert.equal(isDefinitivePayMasterRejection(retryable), false);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalToken === undefined) delete process.env.PAYMASTER_API_TOKEN;
    else process.env.PAYMASTER_API_TOKEN = originalToken;
    if (originalMerchant === undefined) delete process.env.PAYMASTER_MERCHANT_ID;
    else process.env.PAYMASTER_MERCHANT_ID = originalMerchant;
    if (originalPaymentMethod === undefined) delete process.env.Payment_Method;
    else process.env.Payment_Method = originalPaymentMethod;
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

test("a settled LYD payment credits a Libyan merchant once and records the provider reference", () => {
  const state = newState();
  assert.equal(applyPayMasterVerification(state, { orderId: order.id, merchantId: order.merchantId, payment: settledPayment }).credited, true);
  assert.equal(state.merchants[0].topupBalance, 19.5);
  assert.equal(state.merchants[0].payoutBalance, 55);
  assert.equal(state.merchantTopups[0].status, "paid");
  assert.ok(state.merchantTopups[0].paidAt);
  for (let i = 0; i < 5; i++) {
    assert.equal(applyPayMasterVerification(state, { orderId: order.id, merchantId: order.merchantId, payment: settledPayment }).credited, false);
  }
  assert.equal(state.merchants[0].topupBalance, 19.5);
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

test("PayMaster card orders cannot be created or approved through the manual funding routes", async () => {
  const routes = await readFile(new URL("../src/routes/cashback-merchant.ts", import.meta.url), "utf8");
  assert.match(routes, /\["oneclick-navio", "paymaster-card"\]\.includes\(parsed\.data\.paymentMethodId\)/);
  assert.match(routes, /\["oneclick-navio", "paymaster-card", "chargily"\]\.includes\(request\.paymentMethodId\)/);
  const ui = await readFile(new URL("../../cashback-app/src/components/merchant-workspace/MerchantWorkspace.tsx", import.meta.url), "utf8");
  assert.match(ui, /!?\['oneclick-navio', 'paymaster-card', 'chargily'\]\.includes\(str\(r\.id\)\)/);
  assert.match(ui, /merchantCountry === 'Libya' && <><PayMasterTopup/);
  assert.match(ui, /onSubmit=\{requestTopup\}/);
  assert.match(ui, /merchantCountry === 'Algeria' && <><NavioTopup/);
  const admin = await readFile(new URL("../../cashback-app/src/components/merchant-workspace/MerchantAdminPanel.tsx", import.meta.url), "utf8");
  assert.match(admin, /!\['oneclick-navio','paymaster-card','chargily'\]\.includes\(text\(r\.paymentMethodId\)\)/);
  assert.match(admin, /paymasterConfirmedTotal/);
  assert.match(admin, /paymasterFailedOrders\.length/);
  const paymasterRoute = await readFile(new URL("../src/routes/paymaster.ts", import.meta.url), "utf8");
  assert.match(paymasterRoute, /providerErrorCode/);
  assert.match(paymasterRoute, /isDefinitivePayMasterRejection\(error\)/);
  assert.match(admin, /providerErrorCode','lastError'/);
  const paymasterUi = await readFile(new URL("../../cashback-app/src/components/merchant-workspace/PayMasterTopup.tsx", import.meta.url), "utf8");
  assert.match(paymasterUi, /order\.providerErrorCode \?\? order\.lastError/);
});
