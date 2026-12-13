import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";

const result = await build({
  entryPoints: [new URL("../src/lib/invoice-deduplication.ts", import.meta.url).pathname],
  platform: "node",
  format: "esm",
  bundle: true,
  write: false,
});
const { findInvoiceDuplicate, normalizeInvoiceNumber } = await import(
  `data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`,
);

test("invoice numbers normalize compatibility width, case, and whitespace", () => {
  assert.equal(normalizeInvoiceNumber("  ab　- １２3 "), "AB-123");
  assert.equal(normalizeInvoiceNumber("   "), null);
});

test("invoice number duplicates are scoped to one merchant and include all statuses", () => {
  const claims = [
    { id: "old-rejected", mid: "store-a", invoiceNumber: " inv 42 ", status: "rejected" },
    { id: "other-store", mid: "store-b", invoiceNumber: "INV42", status: "approved" },
  ];
  assert.deepEqual(findInvoiceDuplicate(claims, {
    merchantId: "store-a",
    invoiceNumber: "INV42",
    imageHash: "new-image",
    legacyImageHash: "legacy-new-image",
  }), { originalInvoiceId: "old-rejected", reason: "DUPLICATE_INVOICE_NUMBER" });
  assert.equal(findInvoiceDuplicate(claims, {
    merchantId: "store-c",
    invoiceNumber: "INV42",
    imageHash: "new-image",
    legacyImageHash: "legacy-new-image",
  }), null);
});

test("the same image is blocked across merchants even when invoice numbers differ", () => {
  assert.deepEqual(findInvoiceDuplicate([
    { id: "original", mid: "store-a", invoiceNumber: "A-1", imageHash: "sha256-image" },
  ], {
    merchantId: "store-b",
    invoiceNumber: "B-1",
    imageHash: "sha256-image",
    legacyImageHash: "legacy-image",
  }), { originalInvoiceId: "original", reason: "DUPLICATE_IMAGE" });
});

test("an upload replay is logged against the original invoice before other match reasons", () => {
  assert.deepEqual(findInvoiceDuplicate([
    { id: "original", mid: "store-a", invoiceNumber: "INV-1", imageHash: "old-hash", uploadId: "upload-1" },
  ], {
    merchantId: "store-a",
    invoiceNumber: "INV-1",
    imageHash: "new-hash",
    legacyImageHash: "legacy-new-hash",
    uploadId: "upload-1",
  }), { originalInvoiceId: "original", reason: "RECEIPT_UPLOAD_ALREADY_USED" });
});

