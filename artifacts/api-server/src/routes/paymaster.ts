import { randomUUID } from "node:crypto";
import { Router, type IRouter } from "express";
import {
  CreatePayMasterMerchantTopupBody,
  VerifyPayMasterMerchantTopupParams,
} from "@workspace/api-zod";
import {
  authenticateRequest,
  CashbackError,
  getState,
  mutateCashbackState,
  type AuthenticatedRequest,
  type CashbackProfile,
} from "../lib/cashback-neon";
import {
  createPayMasterInvoice,
  getPayMasterPayment,
  isPayMasterCheckoutUrl,
  assertPayMasterConfigured,
  PayMasterRequestError,
  isDefinitivePayMasterRejection,
} from "../lib/paymaster";
import { applyPayMasterVerification } from "../lib/paymaster-ledger";

const router: IRouter = Router();
const PROVIDER = "paymaster-card";

function responseError(req: any, res: any, error: unknown): void {
  if (error instanceof PayMasterRequestError) {
    req.log.warn({
      event: "paymaster_provider_rejected",
      providerHttpStatus: error.providerHttpStatus,
      providerCode: error.providerCode,
      providerDetail: error.providerDetail,
    }, "PayMaster rejected the invoice request");
    res.status(error.status).json({
      error: error.code,
      providerCode: error.providerCode,
      providerHttpStatus: error.providerHttpStatus,
      providerDetail: error.providerDetail,
    });
    return;
  }
  if (error instanceof CashbackError) {
    res.status(error.status).json({ error: error.code });
    return;
  }
  req.log.error({ event: "paymaster_topup_failed" }, "PayMaster top-up request failed");
  res.status(500).json({ error: "INTERNAL_ERROR" });
}

function appOrigin(): URL {
  const value =
    process.env.PAYMASTER_APP_URL ||
    process.env.ONECLICK_APP_URL ||
    process.env.DEPLOY_PRIME_URL ||
    process.env.URL ||
    (process.env.NODE_ENV !== "production" && process.env.REPLIT_DEV_DOMAIN
      ? `https://${process.env.REPLIT_DEV_DOMAIN}`
      : "");
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
      throw new Error("unsafe origin");
    }
    return url;
  } catch {
    throw new CashbackError(503, "PAYMASTER_APP_URL_INVALID");
  }
}

function requireLibyanMerchant(state: any, profile: CashbackProfile) {
  if (profile.role !== "merchant") throw new CashbackError(403, "MERCHANT_REQUIRED");
  const merchant = (state.merchants ?? []).find((row: any) => row.id === profile.eid);
  if (!merchant || merchant.status !== "active") {
    throw new CashbackError(403, "MERCHANT_NOT_ACTIVE");
  }
  if (String(merchant.country ?? "").toLowerCase() !== "libya") {
    throw new CashbackError(403, "PAYMASTER_LIBYA_ONLY");
  }
  return merchant;
}

async function verifyOrder(orderId: string, paymentIdHint?: string) {
  const { state } = await getState();
  const order = (state.merchantTopups ?? []).find(
    (entry: any) => entry.id === orderId && entry.paymentMethodId === PROVIDER,
  );
  if (!order || !order.paymentRef) throw new CashbackError(404, "PAYMASTER_ORDER_NOT_FOUND");
  if (paymentIdHint && String(order.paymentRef) !== paymentIdHint) {
    throw new CashbackError(404, "PAYMASTER_ORDER_NOT_FOUND");
  }
  const payment = await getPayMasterPayment(String(order.paymentRef));
  const result = await mutateCashbackState((next) => {
    const applied = applyPayMasterVerification(next, {
      orderId,
      merchantId: String(order.merchantId),
      payment,
    });
    if (!applied) throw new CashbackError(409, "PAYMASTER_ORDER_CHANGED");
    return { result: applied };
  });
  if (result.mismatch) throw new CashbackError(409, "PAYMASTER_VERIFICATION_MISMATCH");
  return result;
}

router.post("/cashback/merchant/paymaster/topups", async (req, res) => {
  let orderId: string | undefined;
  let profile: CashbackProfile | undefined;
  try {
    profile = await authenticateRequest(req);
    const parsed = CreatePayMasterMerchantTopupBody.safeParse(req.body);
    if (!parsed.success) throw new CashbackError(400, "INVALID_TOPUP_AMOUNT");
    const { state } = await getState();
    const merchant = requireLibyanMerchant(state, profile);
    assertPayMasterConfigured();
    const amount = Math.round(parsed.data.amount * 100) / 100;
    const minimum = Number(state.settings?.minimumTopupLyd ?? 10);
    const maximumRaw = state.settings?.maxTopupAmountLyd;
    const maximum = maximumRaw == null ? null : Number(maximumRaw);
    if (!Number.isFinite(amount) || !Number.isSafeInteger(Math.round(amount * 100))) {
      throw new CashbackError(400, "INVALID_TOPUP_AMOUNT");
    }
    if (!Number.isFinite(minimum) || minimum <= 0 || amount < minimum) {
      throw new CashbackError(400, "TOPUP_BELOW_MINIMUM");
    }
    if (maximum !== null && (!Number.isFinite(maximum) || maximum < minimum || amount > maximum)) {
      throw new CashbackError(400, "TOPUP_EXCEEDS_ADMIN_LIMIT");
    }
    const origin = appOrigin();
    orderId = `top_${randomUUID().replaceAll("-", "").slice(0, 20)}`;
    const reference = `PM-${randomUUID().replaceAll("-", "").slice(0, 18).toUpperCase()}`;

    await mutateCashbackState((current) => {
      const currentMerchant = requireLibyanMerchant(current, profile!);
      const currentMinimum = Number(current.settings?.minimumTopupLyd ?? 10);
      const currentMaximumRaw = current.settings?.maxTopupAmountLyd;
      const currentMaximum = currentMaximumRaw == null ? null : Number(currentMaximumRaw);
      if (amount < currentMinimum) throw new CashbackError(400, "TOPUP_BELOW_MINIMUM");
      if (currentMaximum !== null && (!Number.isFinite(currentMaximum) ||
        currentMaximum < currentMinimum || amount > currentMaximum)) {
        throw new CashbackError(400, "TOPUP_EXCEEDS_ADMIN_LIMIT");
      }
      const pendingLimit = 5;
      const pendingSince = Date.now() - 30 * 60_000;
      const pendingCount = (current.merchantTopups ?? []).filter((entry: any) =>
        entry.merchantId === currentMerchant.id &&
        entry.paymentMethodId === PROVIDER &&
        entry.status === "pending" &&
        Number(entry.createdAt) >= pendingSince,
      ).length;
      if (pendingCount >= pendingLimit) throw new CashbackError(429, "PAYMASTER_TOO_MANY_PENDING");
      if (Math.abs(Number(parsed.data.amount) - amount) > 0.000001) {
        throw new CashbackError(400, "INVALID_TOPUP_AMOUNT");
      }
      current.merchantTopups ??= [];
      const order = {
        id: orderId,
        reference,
        merchantId: currentMerchant.id,
        merchantUid: profile!.uid,
        country: "Libya",
        currency: "LYD",
        amount,
        paymentMethodId: PROVIDER,
        paymentMethodName: "PayMaster · Bank card",
        status: "pending",
        createdAt: Date.now(),
      };
      current.merchantTopups.unshift(order);
      current.audit ??= [];
      current.audit.unshift({
        id: `audit_${randomUUID().replaceAll("-", "").slice(0, 18)}`,
        action: "merchant_topup_paymaster_created",
        requestId: order.id,
        merchantId: order.merchantId,
        amount,
        currency: "LYD",
        at: Date.now(),
      });
      return { result: null };
    });

    const appPath = `${origin.pathname.replace(/\/$/, "")}/merchant/topups`;
    const checkout = await createPayMasterInvoice({
      orderNo: reference,
      description: `CASH BACK merchant balance top-up · ${reference}`,
      amount,
      returnUrl: new URL(`${appPath}?paymasterOrder=${encodeURIComponent(orderId)}`, origin.origin).href,
      callbackUrl: new URL("/api/cashback/merchant/paymaster/notifications", origin.origin).href,
    });
    if (!isPayMasterCheckoutUrl(checkout.checkoutUrl)) {
      throw new CashbackError(502, "PAYMASTER_INVALID_RESPONSE");
    }
    const completedOrderId = orderId;
    await mutateCashbackState((current) => {
      const order = current.merchantTopups?.find((entry: any) =>
        entry.id === completedOrderId && entry.paymentMethodId === PROVIDER);
      if (!order || order.status !== "pending") throw new CashbackError(409, "PAYMASTER_ORDER_CHANGED");
      order.paymentRef = checkout.paymentId;
      order.providerMerchantId = process.env.PAYMASTER_MERCHANT_ID!.trim();
      order.paymentUrl = checkout.checkoutUrl;
      order.updatedAt = Date.now();
      current.audit ??= [];
      current.audit.unshift({
        id: `audit_${randomUUID().replaceAll("-", "").slice(0, 18)}`,
        action: "merchant_topup_paymaster_checkout_created",
        requestId: order.id,
        merchantId: order.merchantId,
        paymentRef: checkout.paymentId,
        amount: order.amount,
        currency: "LYD",
        at: Date.now(),
      });
      return { result: null };
    });
    res.status(201).json({ id: completedOrderId, reference, checkoutUrl: checkout.checkoutUrl });
  } catch (error) {
    if (orderId) {
      const failedOrderId = orderId;
      await mutateCashbackState((current) => {
        const order = current.merchantTopups?.find((entry: any) =>
          entry.id === failedOrderId && entry.merchantId === profile?.eid &&
          entry.paymentMethodId === PROVIDER && !entry.paymentRef,
        );
        if (!order) return { result: null };
        // A network timeout is an unknown provider outcome; keep it uncredited and pending.
        const terminalProviderRejection = isDefinitivePayMasterRejection(error);
        const terminal = terminalProviderRejection || (error instanceof CashbackError &&
          ["PAYMASTER_CREDENTIALS_REJECTED", "PAYMASTER_CONFIGURATION_INVALID",
            "PAYMASTER_NOT_CONFIGURED"].includes(error.code));
        if (terminal) order.status = "failed";
        order.lastError = error instanceof CashbackError ? error.code : "PAYMASTER_UNAVAILABLE";
        if (error instanceof PayMasterRequestError) {
          order.providerHttpStatus = error.providerHttpStatus;
          if (error.providerCode) order.providerErrorCode = error.providerCode;
          if (error.providerDetail) order.providerDetail = error.providerDetail;
        }
        order.updatedAt = Date.now();
        current.audit ??= [];
        current.audit.unshift({
          id: `audit_${randomUUID().replaceAll("-", "").slice(0, 18)}`,
          action: "merchant_topup_paymaster_checkout_failed",
          requestId: order.id,
          merchantId: order.merchantId,
          amount: order.amount,
          currency: "LYD",
          error: order.lastError,
          ...(order.providerHttpStatus ? { providerHttpStatus: order.providerHttpStatus } : {}),
          ...(order.providerErrorCode ? { providerErrorCode: order.providerErrorCode } : {}),
          ...(order.providerDetail ? { providerDetail: order.providerDetail } : {}),
          at: Date.now(),
        });
        return { result: null };
      }).catch(() => req.log.error({ orderId: failedOrderId }, "Could not record PayMaster checkout failure"));
    }
    responseError(req, res, error);
  }
});

router.post("/cashback/merchant/paymaster/topups/:id/verify", async (req, res) => {
  try {
    const profile = await authenticateRequest(req);
    const parsed = VerifyPayMasterMerchantTopupParams.safeParse(req.params);
    if (!parsed.success) throw new CashbackError(400, "INVALID_ID");
    const { state } = await getState();
    requireLibyanMerchant(state, profile);
    const order = (state.merchantTopups ?? []).find((entry: any) =>
      entry.id === parsed.data.id && entry.merchantId === profile.eid &&
      entry.paymentMethodId === PROVIDER,
    );
    if (!order) throw new CashbackError(404, "PAYMASTER_ORDER_NOT_FOUND");
    res.json(await verifyOrder(order.id));
  } catch (error) {
    responseError(req, res, error);
  }
});

// PayMaster notifications are unsigned in the documented protocol. Treat the
// body only as a lookup hint; credit still requires a server-to-server GET.
router.post("/cashback/merchant/paymaster/notifications", async (req, res) => {
  try {
    const hintedPaymentId = String(req.body?.id ?? "");
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(hintedPaymentId)) {
      throw new CashbackError(400, "PAYMASTER_INVALID_PAYMENT_ID");
    }
    const { state } = await getState();
    const order = (state.merchantTopups ?? []).find((entry: any) =>
      entry.paymentMethodId === PROVIDER && String(entry.paymentRef ?? "") === hintedPaymentId,
    );
    if (!order) throw new CashbackError(404, "PAYMASTER_ORDER_NOT_FOUND");
    await verifyOrder(order.id, hintedPaymentId);
    res.status(200).json({ ok: true });
  } catch (error) {
    responseError(req, res, error);
  }
});

export default router;
