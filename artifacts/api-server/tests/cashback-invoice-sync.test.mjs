import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";

const result = await build({
  entryPoints: [new URL("../src/lib/cashback-relational-sync.ts", import.meta.url).pathname],
  platform: "node",
  format: "esm",
  bundle: true,
  write: false,
});
const { syncCashbackInvoiceRecords } = await import(
  `data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`,
);

test("invoice sync persists rejected and cancelled invoices plus linked duplicate attempts", async () => {
  const statements = [];
  const client = {
    async query(sql, values = []) {
      statements.push({ sql, values });
      return { rows: [] };
    },
  };
  await syncCashbackInvoiceRecords(client, {
    customers: [{ id: "customer-a", name: "Customer A" }],
    merchants: [{ id: "merchant-a", name: "Merchant A", country: "Algeria" }],
    claims: [
      {
        id: "invoice-rejected", mid: "merchant-a", cid: "customer-a",
        invoiceNumber: " ab 123 ", date: "2026-12-01", amount: 1200,
        imageHash: "hash-a", status: "rejected", reason: "Unreadable",
        reviewedAt: 1_765_000_000_000, created: 1_764_000_000_000,
      },
      {
        id: "invoice-cancelled", mid: "merchant-a", cid: "customer-a",
        invoiceNumber: "C-9", date: "2026-12-02", amount: 500,
        imageHash: "hash-b", status: "cancelled", created: 1_764_100_000_000,
      },
      {
        id: "invoice-pending", mid: "merchant-a", cid: "customer-a",
        invoiceNumber: "P-4", date: "2026-12-04", amount: 800,
        imageHash: "hash-pending", status: "pending", created: 1_764_300_000_000,
      },
      {
        id: "invoice-approved", mid: "merchant-a", cid: "customer-a",
        invoiceNumber: "A-7", date: "2026-12-05", amount: 1400,
        cashback: 56, imageHash: "hash-approved", status: "approved",
        reviewedAt: 1_765_100_000_000, created: 1_764_400_000_000,
      },
    ],
    invoiceDuplicateAttempts: [{
      id: "duplicate-attempt", originalInvoiceId: "invoice-rejected",
      mid: "merchant-a", cid: "customer-a", invoiceNumber: "AB123",
      normalizedInvoiceNumber: "AB123", date: "2026-12-03", amount: 1200,
      imageHash: "hash-c", status: "rejected", reason: "DUPLICATE_INVOICE_NUMBER", created: 1_764_200_000_000,
    }],
  });

  const invoiceInsert = statements.find(({ sql }) => sql.includes("INSERT INTO invoices"));
  const verificationInsert = statements.find(({ sql }) => sql.includes("INSERT INTO invoice_verifications"));
  const attemptInsert = statements.find(({ sql }) => sql.includes("INSERT INTO invoice_duplicate_attempts"));
  assert.ok(invoiceInsert?.sql.includes("normalized_invoice_number"));
  assert.ok(invoiceInsert.values.includes("AB123"));
  assert.ok(invoiceInsert.values.includes("rejected"));
  assert.ok(invoiceInsert.values.includes("cancelled"));
  assert.ok(invoiceInsert.values.includes("pending"));
  assert.ok(invoiceInsert.values.includes("approved"));
  assert.ok(verificationInsert.values.includes("rejected"));
  assert.ok(verificationInsert.values.includes("cancelled"));
  assert.ok(verificationInsert.values.includes("approved"));
  assert.equal(verificationInsert.values.includes("pending"), false);
  assert.ok(attemptInsert.values.includes("invoice-rejected"));
  assert.ok(attemptInsert.values.includes("rejected"));
  assert.ok(attemptInsert.values.includes("DUPLICATE_INVOICE_NUMBER"));
});
