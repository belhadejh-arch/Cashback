import { Router, type IRouter } from "express";
import { VerifyPayMasterMerchantTopupParams } from "@workspace/api-zod";
import {
  authenticateRequest,
  CashbackError,
  getState,
  mutateCashbackState,
  type CashbackProfile,
} from "../lib/cashback-neon";
import { getPayMasterPayment, PayMasterRequestError } from "../lib/paymaster";
import { applyPayMasterVerification } from "../lib/paymaster-ledger";

const router: IRouter = Router();
const PROVIDER = "paymaster-card";

function responseError(req: any, res: any, error: unknown): void {
  if (error instanceof PayMasterRequestError) {
    req.log.warn({
      event: "paymaster_verification_failed",
      providerHttpStatus: error.providerHttpStatus,
      providerCode: error.providerCode,
      providerDetail: error.providerDetail,
    }, "PayMaster payment verification failed");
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
  req.log.error({ event: "paymaster_verification_failed" }, "PayMaster verification failed");
  res.status(500).json({ error: "INTERNAL_ERROR" });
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

// New PayMaster invoices are disabled. Existing orders remain verifiable so
// historical or already-started payments are not lost.
router.post("/cashback/merchant/paymaster/topups", (_req, res) => {
  res.status(410).json({ error: "PAYMASTER_DISABLED" });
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

// Treat notifications as lookup hints; credit still requires a server-to-server GET.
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
