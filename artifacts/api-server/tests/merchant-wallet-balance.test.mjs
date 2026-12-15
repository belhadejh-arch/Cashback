import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";

const result = await build({
  entryPoints: [new URL("../src/lib/commission-ledger.ts", import.meta.url).pathname],
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
});
const {
  creditMerchantWallet,
  checkMerchantInvoiceFunding,
  debitMerchantWallet,
  getMerchantWalletBalance,
  migrateMerchantWalletBalances,
  setMerchantWalletBalance,
  settleMerchantCommissionObligations,
} = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`);

test("legacy funded and QR balances migrate once into one wallet", () => {
  const merchant = { topupBalance: 97.6, payoutBalance: 1.5 };
  assert.equal(getMerchantWalletBalance(merchant), 99.1);
  assert.equal(setMerchantWalletBalance(merchant, getMerchantWalletBalance(merchant)), 99.1);
  assert.equal(merchant.walletBalance, 99.1);
  assert.equal(merchant.topupBalance, 0);
  assert.equal(merchant.payoutBalance, 0);
  assert.equal(getMerchantWalletBalance(merchant), 99.1);
});

test("state normalization merges existing balances idempotently", () => {
  const merchants = [
    { id: "legacy", topupBalance: 97.6, payoutBalance: 1.5 },
    { id: "already-unified", walletBalance: 8.25, topupBalance: 100, payoutBalance: 50 },
  ];
  migrateMerchantWalletBalances(merchants);
  assert.deepEqual(merchants.map((merchant) => merchant.walletBalance), [99.1, 8.25]);
  assert.deepEqual(merchants.map((merchant) => [merchant.topupBalance, merchant.payoutBalance]), [[0, 0], [0, 0]]);
  migrateMerchantWalletBalances(merchants);
  assert.deepEqual(merchants.map((merchant) => merchant.walletBalance), [99.1, 8.25]);
});

test("new credits repay reversal debt once before increasing the spendable wallet", () => {
  const merchant = { walletBalance: 20, payoutDebt: 15 };
  assert.deepEqual(creditMerchantWallet(merchant, 10), { balance: 20, debtSettled: 10 });
  assert.equal(merchant.payoutDebt, 5);
  assert.equal(creditMerchantWallet(merchant, 10).balance, 25);
  assert.equal(merchant.payoutDebt, 0);
});

test("reversals debit the unified wallet and preserve an unpaid shortfall as debt", () => {
  const merchant = { topupBalance: 15, payoutBalance: 10, payoutDebt: 2 };
  assert.deepEqual(debitMerchantWallet(merchant, 30, true), {
    balance: 0,
    debited: 25,
    debtAdded: 5,
  });
  assert.equal(merchant.walletBalance, 0);
  assert.equal(merchant.topupBalance, 0);
  assert.equal(merchant.payoutBalance, 0);
  assert.equal(merchant.payoutDebt, 7);
});

test("commission settlements deduct from the same unified wallet", () => {
  const merchant = { id: "merchant-a", walletBalance: 40, topupBalance: 0, payoutBalance: 0 };
  const state = {
    merchantCommissionLedger: [{
      id: "commission-1", merchantId: "merchant-a",
      rewardOutstanding: 10, platformCommissionOutstanding: 15, createdAt: 1,
    }],
    merchantCommissionSettlements: [],
  };
  assert.deepEqual(settleMerchantCommissionObligations(state, merchant, "qr-payment-1"), {
    amount: 25,
    rewardAmount: 10,
    platformCommissionAmount: 15,
  });
  assert.equal(merchant.walletBalance, 15);
  assert.equal(merchant.topupBalance, 0);
  assert.equal(merchant.payoutBalance, 0);
  assert.equal(state.merchantCommissionSettlements[0].source, "merchant_wallet");
  assert.equal(state.merchantCommissionSettlements[0].sourceId, "qr-payment-1");
});

test("invoice funding reserves prior commission debt and reversal debt before approval", () => {
  const merchant = { id: "merchant-a", walletBalance: 100, payoutDebt: 5 };
  const state = {
    merchantCommissionLedger: [{
      id: "commission-prior",
      merchantId: "merchant-a",
      rewardOutstanding: 20,
      platformCommissionOutstanding: 10,
    }],
  };
  assert.deepEqual(checkMerchantInvoiceFunding(state, merchant, 65), {
    walletBalance: 100,
    commissionDue: 30,
    payoutDebt: 5,
    availableBalance: 65,
    requiredAmount: 65,
    sufficient: true,
  });
  assert.equal(checkMerchantInvoiceFunding(state, merchant, 65.01).sufficient, false);
  assert.equal(checkMerchantInvoiceFunding(state, { ...merchant, walletBalance: 0 }, 1).sufficient, false);
});
