export type MerchantWalletEntry = {
  id: string;
  wallet: "received" | "funded";
  kind: string;
  direction: "credit" | "debit" | "pending" | "void";
  amount: number;
  status: string;
  createdAt: unknown;
  reference: string;
};

type Row = Record<string, unknown>;

const rows = (value: unknown): Row[] =>
  Array.isArray(value) ? value.filter((item): item is Row => !!item && typeof item === "object") : [];
const text = (value: unknown): string => typeof value === "string" || typeof value === "number" ? String(value) : "";
const first = (row: Row, ...keys: string[]): unknown =>
  keys.map((key) => row[key]).find((value) => value !== undefined && value !== null);
const amount = (value: unknown): number => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
};
const statusOf = (row: Row): string => text(first(row, "status", "state", "decision") ?? "pending").toLowerCase();
const belongsToMerchant = (row: Row, merchantId: string): boolean =>
  text(first(row, "merchantId", "mid", "shopId")) === merchantId;
const timeValue = (value: unknown): number => {
  if (typeof value === "number" || (typeof value === "string" && /^\d+$/.test(value))) {
    const parsed = Number(value);
    return parsed < 10_000_000_000 ? parsed * 1000 : parsed;
  }
  const parsed = Date.parse(text(value));
  return Number.isFinite(parsed) ? parsed : 0;
};
const eventTime = (row: Row, ...keys: string[]): unknown => first(row, ...keys);

export function buildMerchantWalletLedgers(input: {
  merchantId: string;
  topups?: unknown;
  qrPayments?: unknown;
  withdrawals?: unknown;
  commissionSettlements?: unknown;
}): { received: MerchantWalletEntry[]; funded: MerchantWalletEntry[] } {
  const received: MerchantWalletEntry[] = [];
  const funded: MerchantWalletEntry[] = [];
  const add = (target: MerchantWalletEntry[], entry: MerchantWalletEntry) => target.push(entry);

  for (const topup of rows(input.topups).filter((row) => belongsToMerchant(row, input.merchantId))) {
    const status = statusOf(topup);
    const confirmed = ["approved", "accepted", "paid", "funded", "done", "completed"].includes(status);
    const failed = ["rejected", "failed", "expired", "cancelled", "canceled"].includes(status);
    add(funded, {
      id: `topup:${text(topup.id)}`,
      wallet: "funded",
      kind: "topup",
      direction: confirmed ? "credit" : failed ? "void" : "pending",
      amount: amount(topup.amount),
      status,
      createdAt: eventTime(topup, "createdAt", "created", "at"),
      reference: text(first(topup, "reference", "paymentRef", "transactionId", "id")),
    });
  }

  for (const settlement of rows(input.commissionSettlements).filter((row) =>
    belongsToMerchant(row, input.merchantId) && text(row.source) === "merchant_topup_balance",
  )) {
    add(funded, {
      id: `settlement:${text(settlement.id)}`,
      wallet: "funded",
      kind: "commission_settlement",
      direction: "debit",
      amount: amount(settlement.amount ?? (amount(settlement.rewardAmount) + amount(settlement.platformCommissionAmount))),
      status: "settled",
      createdAt: eventTime(settlement, "at", "createdAt"),
      reference: text(first(settlement, "sourceId", "commissionEntryId", "id")),
    });
  }

  for (const payment of rows(input.qrPayments).filter((row) => belongsToMerchant(row, input.merchantId))) {
    const status = statusOf(payment);
    const reversed = ["reversed", "reversal", "refunded"].includes(status) || Boolean(payment.reversalReason);
    if (!["done", "approved", "reversed", "reversal", "refunded"].includes(status) && !reversed) continue;
    const paymentId = text(first(payment, "id", "reference"));
    const paymentAmount = amount(payment.amount);
    const createdAt = eventTime(payment, "at", "createdAt", "created");
    add(received, {
      id: `qr:${paymentId}:credit`,
      wallet: "received",
      kind: "qr_payment",
      direction: "credit",
      amount: paymentAmount,
      status: reversed ? "reversed" : status,
      createdAt,
      reference: text(first(payment, "reference", "id")),
    });
    if (reversed) {
      add(received, {
        id: `qr:${paymentId}:reversal`,
        wallet: "received",
        kind: "qr_reversal",
        direction: "debit",
        amount: paymentAmount,
        status: "reversed",
        createdAt: eventTime(payment, "reversedAt", "refundedAt", "updatedAt") ?? createdAt,
        reference: text(first(payment, "reference", "id")),
      });
    }
  }

  for (const withdrawal of rows(input.withdrawals).filter((row) => belongsToMerchant(row, input.merchantId))) {
    const status = statusOf(withdrawal);
    const id = text(withdrawal.id);
    const createdAt = eventTime(withdrawal, "createdAt", "created", "at");
    add(received, {
      id: `withdrawal:${id}:reserve`,
      wallet: "received",
      kind: status === "paid" ? "withdrawal_paid" : "withdrawal_reserved",
      direction: "debit",
      amount: amount(withdrawal.amount),
      status,
      createdAt,
      reference: text(first(withdrawal, "reference", "transferReference", "id")),
    });
    if (status === "rejected") {
      add(received, {
        id: `withdrawal:${id}:refund`,
        wallet: "received",
        kind: "withdrawal_refund",
        direction: "credit",
        amount: amount(withdrawal.amount),
        status,
        createdAt: eventTime(withdrawal, "updatedAt", "reviewedAt") ?? createdAt,
        reference: text(first(withdrawal, "reference", "id")),
      });
    }
  }

  const newestFirst = (a: MerchantWalletEntry, b: MerchantWalletEntry) =>
    timeValue(b.createdAt) - timeValue(a.createdAt);
  received.sort(newestFirst);
  funded.sort(newestFirst);
  return { received, funded };
}
