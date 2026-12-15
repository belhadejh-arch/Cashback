import { randomUUID } from "node:crypto";
import { addCashbackNotification } from "./cashback-notifications";
import { creditMerchantWallet, settleMerchantCommissionObligations } from "./commission-ledger";
import type { PayMasterSnapshot } from "./paymaster";

export function applyPayMasterVerification(
  state: Record<string, any>,
  input: { orderId: string; merchantId: string; payment: PayMasterSnapshot; now?: number },
) {
  const order = (state.merchantTopups ?? []).find((item: any) =>
    item.id === input.orderId &&
    item.merchantId === input.merchantId &&
    item.paymentMethodId === "paymaster-card",
  );
  if (!order || order.paymentRef !== input.payment.paymentId) return null;
  const amount = Number(order.amount);
  if (!Number.isSafeInteger(Math.round(amount * 100)) || amount <= 0 || order.currency !== "LYD") {
    throw new Error("INVALID_STORED_PAYMASTER_ORDER");
  }
  const now = input.now ?? Date.now();
  const audit = (action: string, details: Record<string, unknown> = {}) => {
    state.audit ??= [];
    state.audit.unshift({
      id: `audit_${randomUUID().replaceAll("-", "").slice(0, 18)}`,
      action,
      requestId: order.id,
      merchantId: order.merchantId,
      paymentRef: order.paymentRef,
      amount,
      currency: "LYD",
      status: order.status,
      at: now,
      ...details,
    });
  };
  if (String(order.status).toLowerCase() === "paid") {
    audit("merchant_topup_paymaster_rechecked_paid", { credited: false });
    return { id: order.id, reference: order.reference, paymentRef: order.paymentRef, status: "paid", amount, currency: "LYD", credited: false };
  }
  if (String(order.status).toLowerCase() !== "pending") {
    const status = String(order.status).toLowerCase() === "cancelled" ? "cancelled" : "failed";
    audit("merchant_topup_paymaster_rechecked_terminal", { credited: false });
    return { id: order.id, reference: order.reference, paymentRef: order.paymentRef, status, amount, currency: "LYD", credited: false };
  }

  const payment = input.payment;
  const merchant = (state.merchants ?? []).find((item: any) => item.id === order.merchantId);
  if (
    !merchant ||
    merchant.country !== "Libya" ||
    merchant.status !== "active" ||
    payment.merchantId !== order.providerMerchantId ||
    payment.orderNo !== order.reference ||
    payment.paymentId !== order.paymentRef ||
    payment.currency !== "LYD" ||
    payment.amount !== amount ||
    payment.testMode !== false
  ) {
    audit("merchant_topup_paymaster_verification_mismatch", { providerStatus: payment.status });
    return { id: order.id, reference: order.reference, paymentRef: order.paymentRef, status: "pending", amount, currency: "LYD", credited: false, mismatch: true };
  }

  if (payment.status === "pending") {
    audit("merchant_topup_paymaster_status_checked", { providerStatus: payment.status });
    return { id: order.id, reference: order.reference, paymentRef: order.paymentRef, status: "pending", amount, currency: "LYD", credited: false };
  }
  if (payment.status === "failed" || payment.status === "cancelled") {
    order.status = payment.status;
    order.updatedAt = now;
    audit("merchant_topup_paymaster_payment_terminal", { providerStatus: payment.status });
    return { id: order.id, reference: order.reference, paymentRef: order.paymentRef, status: payment.status, amount, currency: "LYD", credited: false };
  }

  order.status = "paid";
  order.paidAt = now;
  order.updatedAt = now;
  order.completedAt = now;
  order.paymentMethodName = "PayMaster · Bank card";
  const walletCredit = creditMerchantWallet(merchant, amount);
  const settlement = merchant.balanceFrozen === true
    ? { amount: 0, rewardAmount: 0, platformCommissionAmount: 0 }
    : settleMerchantCommissionObligations(state, merchant, order.id);
  order.payoutDebtSettled = walletCredit.debtSettled;
  order.commissionSettlementAmount = settlement.amount;
  order.commissionRewardSettled = settlement.rewardAmount;
  order.commissionPlatformSettled = settlement.platformCommissionAmount;
  order.availableWalletBalance = merchant.walletBalance;
  order.availableFundedBalance = merchant.walletBalance;
  addCashbackNotification(state, merchant.id, "merchant.topup.approved", {
    amount, currency: "LYD", requestId: order.id,
  });
  addCashbackNotification(state, "admin", "admin.topup.paymaster_paid", {
    merchant: merchant.name, merchantId: merchant.id, amount, currency: "LYD",
    requestId: order.id, paymentRef: order.paymentRef,
  });
  audit("merchant_topup_paymaster_paid", { providerStatus: "settled", credited: true });
  return { id: order.id, reference: order.reference, paymentRef: order.paymentRef, status: "paid", amount, currency: "LYD", credited: true };
}
