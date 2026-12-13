import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";

const result = await build({
  entryPoints: [new URL("../../cashback-app/src/components/merchant-workspace/merchant-wallet-ledger.ts", import.meta.url).pathname],
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
});
const { buildMerchantWalletLedgers } = await import(
  `data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`,
);

test("wallet ledgers keep confirmed top-ups and QR receipts separate", () => {
  const ledgers = buildMerchantWalletLedgers({
    merchantId: "merchant-a",
    topups: [
      { id: "funded-1", merchantId: "merchant-a", amount: 1000, status: "paid", createdAt: 1000 },
      { id: "pending-1", merchantId: "merchant-a", amount: 500, status: "pending", createdAt: 2000 },
      { id: "other-merchant", merchantId: "merchant-b", amount: 9000, status: "paid" },
    ],
    commissionSettlements: [
      { id: "settlement-1", merchantId: "merchant-a", source: "merchant_topup_balance", amount: 100, at: 3000 },
      { id: "other-settlement", merchantId: "merchant-b", source: "merchant_topup_balance", amount: 900, at: 3000 },
    ],
    qrPayments: [
      { id: "qr-1", mid: "merchant-a", amount: 250, status: "done", at: 4000 },
      { id: "qr-2", mid: "merchant-a", amount: 20, status: "reversed", at: 5000, reversedAt: 6000 },
      { id: "other-qr", mid: "merchant-b", amount: 9000, status: "done" },
    ],
    withdrawals: [
      { id: "withdrawal-paid", merchantId: "merchant-a", amount: 50, status: "paid", createdAt: 7000 },
      { id: "withdrawal-rejected", merchantId: "merchant-a", amount: 10, status: "rejected", createdAt: 8000, updatedAt: 9000 },
    ],
  });

  assert.equal(ledgers.funded.filter((entry) => entry.direction === "credit").reduce((sum, entry) => sum + entry.amount, 0), 1000);
  assert.equal(ledgers.funded.filter((entry) => entry.direction === "debit").reduce((sum, entry) => sum + entry.amount, 0), 100);
  assert.equal(ledgers.funded.some((entry) => entry.direction === "pending"), true);
  assert.equal(ledgers.received.filter((entry) => entry.kind === "qr_payment").reduce((sum, entry) => sum + entry.amount, 0), 270);
  assert.equal(ledgers.received.filter((entry) => entry.direction === "credit").reduce((sum, entry) => sum + entry.amount, 0), 280);
  assert.equal(ledgers.received.filter((entry) => entry.direction === "debit").reduce((sum, entry) => sum + entry.amount, 0), 80);
  assert.equal(ledgers.received.filter((entry) => entry.kind === "withdrawal_refund").reduce((sum, entry) => sum + entry.amount, 0), 10);
  assert.equal(ledgers.funded.some((entry) => entry.reference === "other-merchant"), false);
  assert.equal(ledgers.received.some((entry) => entry.reference === "other-qr"), false);
  assert.equal(ledgers.funded.every((entry) => entry.wallet === "funded"), true);
  assert.equal(ledgers.received.every((entry) => entry.wallet === "received"), true);
});

test("reversals and rejected top-ups remain visible without becoming positive wallet credits", () => {
  const ledgers = buildMerchantWalletLedgers({
    merchantId: "merchant-a",
    topups: [{ id: "rejected", merchantId: "merchant-a", amount: 1000, status: "rejected" }],
    qrPayments: [{ id: "reversed", mid: "merchant-a", amount: 75, status: "reversed", at: 1000, reversedAt: 2000 }],
  });
  assert.equal(ledgers.funded[0].direction, "void");
  assert.equal(ledgers.funded.filter((entry) => entry.direction === "credit").length, 0);
  assert.deepEqual(ledgers.received.map((entry) => entry.direction), ["debit", "credit"]);
  assert.equal(ledgers.received.reduce((sum, entry) => sum + (entry.direction === "credit" ? entry.amount : -entry.amount), 0), 0);
});
