import { randomUUID } from "node:crypto";
import { Router, type IRouter } from "express";
import {
  CreateOneClickMerchantTopupBody,
  VerifyOneClickMerchantTopupParams,
} from "@workspace/api-zod";
import {
  authenticateRequest,
  CashbackError,
  getState,
  mutateCashbackState,
  type CashbackProfile,
} from "../lib/cashback-neon";
import { createOneClickPaymentLink, checkOneClickPayment } from "../lib/oneclick";
import { applyOneClickVerification } from "../lib/oneclick-ledger";

const router: IRouter = Router();
const provider = "oneclick-navio";

function eligibleMerchant(state: any, profile: CashbackProfile) {
  if (profile.role !== "merchant") throw new CashbackError(403, "MERCHANT_REQUIRED");
  const merchant = (state.merchants ?? []).find((row: any) => row.id === profile.eid);
  if (!merchant || merchant.status !== "active") {
    throw new CashbackError(403, "MERCHANT_NOT_ACTIVE");
  }
  if (!["algeria", "dz", "الجزائر", "algérie"].includes(String(merchant.country ?? "").toLowerCase())) {
    throw new CashbackError(403, "NOT_ALGERIAN_MERCHANT");
  }
  return merchant;
}

function assertAmount(state: any, amount: number) {
  const minimum = Math.max(1000, Number(state.settings?.minimumTopupDzd ?? 1000));
  const configuredMax = state.settings?.maxTopupAmountDzd;
  const maximum = Math.min(500_000, configuredMax == null ? 500_000 : Number(configuredMax));
  if (!Number.isFinite(minimum) || !Number.isFinite(maximum) || maximum < minimum) {
    throw new CashbackError(503, "INVALID_TOPUP_LIMIT");
  }
  if (!Number.isSafeInteger(amount)) {
    throw new CashbackError(400, "INVALID_TOPUP_AMOUNT");
  }
  if (amount < minimum) {
    throw new CashbackError(400, "TOPUP_BELOW_MINIMUM");
  }
  if (amount > maximum) throw new CashbackError(400, "TOPUP_EXCEEDS_ADMIN_LIMIT");
}

function audit(state: any, action: string, topup: any, details: Record<string, unknown> = {}) {
  state.audit ??= [];
  state.audit.unshift({
    id: `audit_${randomUUID()}`,
    action,
    requestId: topup.id,
    merchantId: topup.merchantId,
    amount: topup.amount,
    currency: topup.currency,
    paymentRef: topup.paymentRef ?? null,
    at: Date.now(),
    ...details,
  });
}

function errorResponse(req: any, res: any, error: unknown) {
  if (error instanceof CashbackError) {
    return res.status(error.status).json({ error: error.code });
  }
  req.log.error({ event: "oneclick_request_failed" }, "OneClick request failed");
  return res.status(500).json({ error: "INTERNAL_ERROR" });
}

// Same application and same Netlify Function; no additional server or datastore.
router.post("/cashback/merchant/oneclick/topups", async (req, res) => {
  let orderId: string | undefined;
  let owner: CashbackProfile | undefined;
  try {
    owner = await authenticateRequest(req);
    const parsed = CreateOneClickMerchantTopupBody.safeParse(req.body);
    if (!parsed.success) throw new CashbackError(400, "INVALID_TOPUP_AMOUNT");
    if (!process.env.ONECLICK_API_KEY) throw new CashbackError(503, "ONECLICK_NOT_CONFIGURED");
    if (process.env.CASHBACK_RUNTIME === "netlify" && !process.env.ONECLICK_MODE?.trim()) {
      throw new CashbackError(503, "ONECLICK_MODE_REQUIRED");
    }
    const mode = process.env.ONECLICK_MODE ?? "test";
    if (!["test", "production"].includes(mode)) throw new CashbackError(503, "ONECLICK_MODE_INVALID");
    const amount = parsed.data.amount;
    // Never accept a redirect target from a browser request or Origin header.
    const configuredOrigin = process.env.ONECLICK_APP_URL ||
      (process.env.CASHBACK_RUNTIME === "netlify" ? process.env.DEPLOY_PRIME_URL || process.env.URL : undefined) ||
      (process.env.NODE_ENV !== "production" && process.env.REPLIT_DEV_DOMAIN
        ? `https://${process.env.REPLIT_DEV_DOMAIN}` : undefined);
    if (!configuredOrigin) throw new CashbackError(503, "ONECLICK_APP_URL_REQUIRED");
    let origin: URL;
    try {
      origin = new URL(configuredOrigin);
    } catch {
      throw new CashbackError(503, "ONECLICK_APP_URL_INVALID");
    }
    if (origin.protocol !== "https:" || origin.username || origin.password || origin.search || origin.hash) {
      throw new CashbackError(503, "ONECLICK_APP_URL_INVALID");
    }
    const profile = owner;
    const id = `top_${randomUUID().replaceAll("-", "")}`;
    const reference = `NAV-${randomUUID().replaceAll("-", "").toUpperCase()}`;
    const redirect = new URL(`${origin.pathname.replace(/\/$/, "")}/merchant/topups`, origin.origin);
    redirect.searchParams.set("navioOrder", id);
    // Persist the authoritative amount before the external call.
    const order = await mutateCashbackState((state) => {
      const merchant = eligibleMerchant(state, profile);
      assertAmount(state, amount);
      state.merchantTopups ??= [];
      // Avoid an unlimited number of abandoned checkouts.
      const recentPending = state.merchantTopups.filter((row: any) =>
        row.merchantId === merchant.id && row.paymentMethodId === provider &&
        row.status === "pending" && Number(row.createdAt) > Date.now() - 20 * 60_000);
      if (recentPending.length >= 5) throw new CashbackError(429, "ONECLICK_TOO_MANY_PENDING");
      const record = {
        id, reference, merchantId: merchant.id, merchantUid: profile.uid,
        merchantName: merchant.name, country: "Algeria", amount, currency: "DZD",
        paymentMethodId: provider, paymentMethodName: "OneClick Navio",
        mode, isSandbox: mode === "test", status: "pending",
        paymentRef: null, paymentUrl: null, createdAt: Date.now(),
      };
      state.merchantTopups.unshift(record);
      audit(state, "merchant_topup_oneclick_created", record);
      return { result: record };
    });
    orderId = id;
    // No automatic retry of createLink: a timeout may have created a remote link.
    const link = await createOneClickPaymentLink({
      amount: order.amount,
      title: `CASH BACK ${order.reference}`,
      description: `Merchant balance top-up ${order.reference}`,
      redirectUrl: redirect.toString(),
    });
    await mutateCashbackState((state) => {
      const saved = state.merchantTopups?.find((row: any) => row.id === id && row.merchantId === profile.eid);
      if (!saved || saved.status !== "pending") throw new CashbackError(409, "TOPUP_STATE_CHANGED");
      if (state.merchantTopups.some((row: any) => row.id !== id && row.paymentRef === link.paymentRef)) {
        throw new CashbackError(409, "ONECLICK_REFERENCE_REUSED");
      }
      saved.paymentRef = link.paymentRef;
      saved.paymentUrl = link.paymentUrl;
      saved.linkCreatedAt = Date.now();
      audit(state, "merchant_topup_oneclick_link_created", saved);
      return { result: null };
    });
    res.status(201).json({ id, reference, checkoutUrl: link.paymentUrl });
  } catch (error) {
    if (orderId && owner) {
      const id = orderId, merchantId = owner.eid;
      await mutateCashbackState((state) => {
        const order = state.merchantTopups?.find((row: any) => row.id === id && row.merchantId === merchantId);
        if (order && !order.paymentRef && order.status === "pending") {
          // Unknown external outcomes remain pending, never credited or retried silently.
          order.lastError = error instanceof CashbackError ? error.code : "ONECLICK_UNAVAILABLE";
          if (["ONECLICK_CREATE_REJECTED", "ONECLICK_KEY_MODE_MISMATCH"].includes(order.lastError)) {
            order.status = "failed";
            order.failureReason = order.lastError;
          }
          order.updatedAt = Date.now();
          audit(state, "merchant_topup_oneclick_link_unconfirmed", order, { error: order.lastError });
        }
        return { result: null };
      }).catch(() => req.log.error({ orderId: id }, "Could not record OneClick checkout failure"));
    }
    errorResponse(req, res, error);
  }
});

router.post("/cashback/merchant/oneclick/topups/:id/verify", async (req, res) => {
  try {
    const profile = await authenticateRequest(req);
    const params = VerifyOneClickMerchantTopupParams.safeParse(req.params);
    if (!params.success) throw new CashbackError(400, "INVALID_ID");
    const { state } = await getState();
    eligibleMerchant(state, profile);
    const order = (state.merchantTopups ?? []).find((row: any) =>
      row.id === params.data.id && row.merchantId === profile.eid &&
      row.paymentMethodId === provider);
    if (!order) throw new CashbackError(404, "TOPUP_NOT_FOUND");
    if (!order.paymentRef) throw new CashbackError(409, "ONECLICK_LINK_UNCONFIRMED");
    if (order.mode !== (process.env.ONECLICK_MODE ?? "test")) {
      throw new CashbackError(409, "ONECLICK_ORDER_MODE_MISMATCH");
    }
    // All values used for verification come from the saved order, not req.body.
    let payment;
    try {
      payment = await checkOneClickPayment(order.paymentRef);
    } catch (error) {
      await mutateCashbackState((current) => {
        audit(current, "merchant_topup_oneclick_check_unconfirmed", order, {
          error: error instanceof CashbackError ? error.code : "ONECLICK_UNAVAILABLE",
        });
        return { result: null };
      });
      throw error;
    }
    // mutateCashbackState uses BEGIN + FOR UPDATE + revision conflict retry.
    // Reference claim, paid marker and balance credit commit atomically.
    const result = await mutateCashbackState((current) => {
      const duplicate = (current.merchantTopups ?? []).find((row: any) =>
        row.id !== order.id && row.paymentRef === order.paymentRef);
      if (duplicate) throw new CashbackError(409, "ONECLICK_REFERENCE_REUSED");
      const verified = applyOneClickVerification(current, {
        topupId: order.id, merchantId: profile.eid, paymentRef: order.paymentRef,
        expectedSandbox: order.isSandbox === true, payment,
      });
      if (!verified) throw new CashbackError(404, "TOPUP_NOT_FOUND");
      return { result: verified };
    });
    if (result.mismatch) throw new CashbackError(409, "ONECLICK_VERIFICATION_MISMATCH");
    res.setHeader("Cache-Control", "no-store");
    res.json(result);
  } catch (error) {
    errorResponse(req, res, error);
  }
});

export default router;
