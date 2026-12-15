import { randomUUID } from "node:crypto";
import { addCashbackNotification } from "./cashback-notifications";
import { creditMerchantWallet, settleMerchantCommissionObligations } from "./commission-ledger";
import type { OneClickPaymentSnapshot } from "./oneclick";

type OneClickLedgerState = {
  merchantTopups?: any[];
  merchants?: any[];
  merchantCommissionLedger?: any[];
  merchantCommissionSettlements?: any[];
  audit?: any[];
  notes?: any[];
  settings?: { notificationsEnabled?: boolean };
};

export function applyOneClickVerification(
  state: OneClickLedgerState,
  input: {
    topupId: string;
    merchantId: string;
    paymentRef: string;
    payment: OneClickPaymentSnapshot;
    expectedSandbox: boolean;
    now?: number;
  },
): {
  id: string;
  reference: string;
  paymentRef: string;
  status: "pending" | "paid" | "failed" | "expired" | "cancelled";
  amount: number;
  currency: string;
  credited: boolean;
  mismatch?: boolean;
} | null {
  const topup = (state.merchantTopups ?? []).find(
    (entry) =>
      entry.id === input.topupId &&
      entry.merchantId === input.merchantId &&
      entry.paymentMethodId === "oneclick-navio",
  );
  if (!topup || topup.paymentRef !== input.paymentRef) return null;

  const now = input.now ?? Date.now();
  const amount = Number(topup.amount);
  const currency = String(topup.currency ?? "");
  if (!Number.isFinite(amount) || amount < 1000 || currency !== "DZD") {
    throw new Error("INVALID_STORED_ONECLICK_AMOUNT");
  }
  const localStatus = String(topup.status ?? "pending").toLowerCase();
  const audit = (action: string, details: Record<string, unknown> = {}) => {
    state.audit ??= [];
    state.audit.unshift({
      id: `audit_${randomUUID().replaceAll("-", "").slice(0, 18)}`,
      action,
      requestId: topup.id,
      merchantId: topup.merchantId,
      paymentRef: input.paymentRef,
      amount,
      currency,
      status: topup.status,
      at: now,
      ...details,
    });
  };

  if (localStatus === "paid") {
    audit("merchant_topup_oneclick_rechecked_paid", { credited: false });
    return {
      id: topup.id,
      reference: String(topup.reference ?? ""),
      paymentRef: input.paymentRef,
      status: "paid",
      amount,
      currency,
      credited: false,
    };
  }
  if (localStatus !== "pending") {
    audit("merchant_topup_oneclick_rechecked_terminal", { credited: false });
    return {
      id: topup.id,
      reference: String(topup.reference ?? ""),
      paymentRef: input.paymentRef,
      status: localStatus as "failed" | "expired" | "cancelled",
      amount,
      currency,
      credited: false,
    };
  }

  const payment = input.payment;
  if (
    payment.paymentRef !== input.paymentRef ||
    (payment.status === "confirmed" &&
      (payment.amount !== amount ||
        payment.currency !== "DZD" ||
        currency !== "DZD" ||
        payment.isSandbox !== input.expectedSandbox))
  ) {
    audit("merchant_topup_oneclick_verification_mismatch", {
      providerStatus: payment.status,
      providerAmount: payment.amount ?? null,
      providerCurrency: payment.currency ?? null,
      providerSandbox: payment.isSandbox ?? null,
    });
    return {
      id: topup.id,
      reference: String(topup.reference ?? ""),
      paymentRef: input.paymentRef,
      status: "pending",
      amount,
      currency,
      credited: false,
      mismatch: true,
    };
  }

  if (payment.status === "pending") {
    audit("merchant_topup_oneclick_status_checked", { providerStatus: "pending" });
    return {
      id: topup.id,
      reference: String(topup.reference ?? ""),
      paymentRef: input.paymentRef,
      status: "pending",
      amount,
      currency,
      credited: false,
    };
  }
  if (payment.status === "failed" || payment.status === "expired" || payment.status === "cancelled") {
    topup.status = payment.status;
    topup.updatedAt = now;
    topup.failureReason = payment.status;
    audit("merchant_topup_oneclick_payment_failed", {
      providerStatus: payment.status,
      credited: false,
    });
    return {
      id: topup.id,
      reference: String(topup.reference ?? ""),
      paymentRef: input.paymentRef,
      status: payment.status,
      amount,
      currency,
      credited: false,
    };
  }

  const merchant = (state.merchants ?? []).find((entry) => entry.id === input.merchantId);
  if (!merchant || merchant.status !== "active" ||
      !["algeria", "dz", "الجزائر", "algérie"].includes(String(merchant.country ?? "").toLowerCase())) {
    audit("merchant_topup_oneclick_credit_blocked", {
      providerStatus: "confirmed",
      reason: "MERCHANT_NOT_ELIGIBLE",
      credited: false,
    });
    return {
      id: topup.id,
      reference: String(topup.reference ?? ""),
      paymentRef: input.paymentRef,
      status: "pending",
      amount,
      currency,
      credited: false,
      mismatch: true,
    };
  }

  topup.status = "paid";
  topup.paidAt = now;
  topup.providerCreatedAt = payment.createdDate ?? null;
  topup.updatedAt = now;
  const walletCredit = creditMerchantWallet(merchant, amount);
  const settlement = merchant.balanceFrozen === true
    ? { amount: 0, rewardAmount: 0, platformCommissionAmount: 0 }
    : settleMerchantCommissionObligations(state, merchant, topup.id);
  topup.payoutDebtSettled = walletCredit.debtSettled;
  topup.commissionSettlementAmount = settlement.amount;
  topup.commissionRewardSettled = settlement.rewardAmount;
  topup.commissionPlatformSettled = settlement.platformCommissionAmount;
  topup.availableWalletBalance = merchant.walletBalance;
  topup.availableFundedBalance = merchant.walletBalance;

  addCashbackNotification(state as any, merchant.id, "merchant.topup.approved", {
    amount,
    currency,
    requestId: topup.id,
  });
  audit("merchant_topup_oneclick_paid", {
    providerStatus: "confirmed",
    paidAt: now,
    providerCreatedAt: payment.createdDate ?? null,
    commissionSettlementAmount: settlement.amount,
    credited: true,
  });
  return {
    id: topup.id,
    reference: String(topup.reference ?? ""),
    paymentRef: input.paymentRef,
    status: "paid",
    amount,
    currency,
    credited: true,
  };
}
