export type InvoiceDuplicateReason =
  | "DUPLICATE_INVOICE_NUMBER"
  | "DUPLICATE_IMAGE"
  | "RECEIPT_UPLOAD_ALREADY_USED";

export type ExistingInvoiceRecord = {
  id: string;
  mid?: string;
  merchantId?: string;
  invoiceNumber?: string | null;
  normalizedInvoiceNumber?: string | null;
  imageHash?: string | null;
  ph?: string | null;
  uploadId?: string | null;
};

export type InvoiceDuplicateMatch = {
  originalInvoiceId: string;
  reason: InvoiceDuplicateReason;
};

/**
 * NFKC removes compatibility-width differences; case and whitespace are not
 * significant. Punctuation remains significant to avoid merging distinct IDs.
 */
export function normalizeInvoiceNumber(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value
    .normalize("NFKC")
    .toLocaleUpperCase("en-US")
    .replace(/[\s\u200B-\u200D\uFEFF]+/gu, "");
  return normalized || null;
}

export function findInvoiceDuplicate(
  existing: ExistingInvoiceRecord[],
  input: {
    merchantId: string;
    invoiceNumber?: string | null;
    normalizedInvoiceNumber?: string | null;
    imageHash: string;
    legacyImageHash: string;
    uploadId?: string | null;
  },
): InvoiceDuplicateMatch | null {
  if (input.uploadId) {
    const reusedUpload = existing.find((invoice) => invoice.uploadId === input.uploadId);
    if (reusedUpload) {
      return { originalInvoiceId: reusedUpload.id, reason: "RECEIPT_UPLOAD_ALREADY_USED" };
    }
  }

  const normalized = input.normalizedInvoiceNumber ?? normalizeInvoiceNumber(input.invoiceNumber);
  if (normalized) {
    const sameNumber = existing.find((invoice) =>
      String(invoice.mid ?? invoice.merchantId ?? "") === input.merchantId &&
      (invoice.normalizedInvoiceNumber ?? normalizeInvoiceNumber(invoice.invoiceNumber)) === normalized,
    );
    if (sameNumber) {
      return { originalInvoiceId: sameNumber.id, reason: "DUPLICATE_INVOICE_NUMBER" };
    }
  }

  const sameImage = existing.find((invoice) =>
    invoice.imageHash === input.imageHash ||
    invoice.imageHash === input.legacyImageHash ||
    invoice.ph === input.legacyImageHash,
  );
  if (sameImage) {
    return { originalInvoiceId: sameImage.id, reason: "DUPLICATE_IMAGE" };
  }
  return null;
}
