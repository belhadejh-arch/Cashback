import { date, index, jsonb, numeric, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { cashbackCustomers } from "./cashback-users";
import { cashbackInvoices } from "./cashback-invoices";
import { cashbackMerchants } from "./cashback-merchants";

export const cashbackInvoiceDuplicateAttempts = pgTable("invoice_duplicate_attempts", {
  id: text("id").primaryKey(),
  originalInvoiceId: text("original_invoice_id").notNull()
    .references(() => cashbackInvoices.id, { onDelete: "restrict" }),
  customerId: text("customer_id").notNull()
    .references(() => cashbackCustomers.id, { onDelete: "restrict" }),
  merchantId: text("merchant_id").notNull()
    .references(() => cashbackMerchants.id, { onDelete: "restrict" }),
  invoiceNumber: text("invoice_number"),
  normalizedInvoiceNumber: text("normalized_invoice_number"),
  invoiceDate: date("invoice_date"),
  amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
  currency: text("currency").notNull(),
  imagePath: text("image_path"),
  imageHash: text("image_hash"),
  status: text("status").notNull().default("rejected"),
  reason: text("reason").notNull(),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  record: jsonb("record").$type<Record<string, unknown>>().notNull().default({}),
}, (table) => [
  index("invoice_duplicate_attempts_original_idx").on(table.originalInvoiceId, table.receivedAt),
  index("invoice_duplicate_attempts_merchant_number_idx")
    .on(table.merchantId, table.normalizedInvoiceNumber, table.receivedAt),
]);
