import { createHash } from "node:crypto";
import { CashbackError } from "./cashback-neon";

const API_BASE = "https://api.oneclickdz.com";
const VALIDATION_TTL_MS = 60_000;

type OneClickMode = "test" | "production";
type OneClickResult = {
  success?: boolean;
  data?: Record<string, any>;
  error?: { code?: string };
};
export type OneClickPaymentStatus = "confirmed" | "pending" | "failed" | "expired" | "cancelled";
export type OneClickPaymentSnapshot = {
  status: OneClickPaymentStatus;
  paymentRef: string;
  amount?: number;
  currency?: string;
  isSandbox?: boolean;
  createdDate?: string;
};

let validatedKey:
  | { fingerprint: string; mode: OneClickMode; expiresAt: number }
  | undefined;

export function getOneClickMode(): OneClickMode {
  // Key-only deployments are live by default, never implicitly Sandbox.
  const configuredMode = process.env.ONECLICK_MODE?.trim().toLowerCase() || "production";
  if (configuredMode !== "test" && configuredMode !== "production") {
    throw new CashbackError(503, "ONECLICK_MODE_INVALID");
  }
  if (configuredMode !== "production" &&
      (process.env.CASHBACK_RUNTIME === "netlify" || process.env.NODE_ENV === "production")) {
    throw new CashbackError(503, "ONECLICK_PRODUCTION_REQUIRED");
  }
  return configuredMode;
}

function credentials(): { apiKey: string; mode: OneClickMode } {
  const apiKey = process.env.ONECLICK_API_KEY?.trim();
  if (!apiKey) throw new CashbackError(503, "ONECLICK_NOT_CONFIGURED");
  return { apiKey, mode: getOneClickMode() };
}

async function requestJson(path: string, init: RequestInit = {}): Promise<{
  response: Response;
  body: OneClickResult;
}> {
  const { apiKey } = credentials();
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        Accept: "application/json",
        "X-Access-Token": apiKey,
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new CashbackError(502, "ONECLICK_UNAVAILABLE");
  }
  let body: OneClickResult;
  try {
    body = await response.json() as OneClickResult;
  } catch {
    throw new CashbackError(502, "ONECLICK_INVALID_RESPONSE");
  }
  return { response, body };
}

async function ensureKeyMode(): Promise<OneClickMode> {
  const { apiKey, mode } = credentials();
  const fingerprint = createHash("sha256").update(apiKey).digest("hex");
  if (
    validatedKey?.fingerprint === fingerprint &&
    validatedKey.mode === mode &&
    validatedKey.expiresAt > Date.now()
  ) {
    return mode;
  }

  const { response, body } = await requestJson("/v3/validate");
  const keyInfo = body.data?.apiKey;
  const expectedType = mode === "test" ? "SANDBOX" : "PRODUCTION";
  if (response.ok && body.success === true && mode === "production" &&
      String(keyInfo?.type ?? "").toUpperCase() === "SANDBOX") {
    throw new CashbackError(503, "ONECLICK_PRODUCTION_KEY_REQUIRED");
  }
  if (
    !response.ok ||
    body.success !== true ||
    keyInfo?.isEnabled !== true ||
    String(keyInfo?.type ?? "").toUpperCase() !== expectedType
  ) {
    throw new CashbackError(503, "ONECLICK_KEY_MODE_MISMATCH");
  }
  validatedKey = { fingerprint, mode, expiresAt: Date.now() + VALIDATION_TTL_MS };
  return mode;
}

function isNavioPaymentUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      (url.hostname === "ocdz.link" || url.hostname.endsWith(".ocdz.link"));
  } catch {
    return false;
  }
}

export async function createOneClickPaymentLink(input: {
  amount: number;
  title: string;
  description: string;
  redirectUrl: string;
}): Promise<{ paymentUrl: string; paymentRef: string }> {
  const mode = await ensureKeyMode();
  const { response, body } = await requestJson("/v3/ocpay/createLink", {
    method: "POST",
    body: JSON.stringify({
      productInfo: {
        title: input.title,
        description: input.description,
        amount: input.amount,
      },
      feeMode: "NO_FEE",
      successMessage: "تم استلام الدفع، جارٍ التحقق من العملية.",
      redirectUrl: input.redirectUrl,
    }),
  });
  const data = body.data;
  if (!response.ok || body.success !== true) {
    throw new CashbackError(502, "ONECLICK_CREATE_REJECTED");
  }
  const paymentLink = data?.paymentLink;
  const paymentRef = String(data?.paymentRef ?? paymentLink?.ref ?? "");
  const amount = Number(paymentLink?.productInfo?.amount);
  if (
    !response.ok ||
    body.success !== true ||
    !/^OCPL-[A-Z0-9]+-[A-Z0-9]+$/i.test(paymentRef) ||
    !isNavioPaymentUrl(data?.paymentUrl) ||
    amount !== input.amount ||
    paymentLink?.isSandbox !== (mode === "test")
  ) {
    throw new CashbackError(502, "ONECLICK_CREATE_FAILED");
  }
  return { paymentUrl: data.paymentUrl, paymentRef };
}

export async function checkOneClickPayment(
  paymentRef: string,
): Promise<OneClickPaymentSnapshot> {
  const mode = await ensureKeyMode();
  if (!/^OCPL-[A-Z0-9]+-[A-Z0-9]+$/i.test(paymentRef)) {
    throw new CashbackError(400, "INVALID_PAYMENT_REFERENCE");
  }
  const { response, body } = await requestJson(
    `/v3/ocpay/checkPayment/${encodeURIComponent(paymentRef)}`,
  );

  if (body.error?.code === "PAYMENT_EXPIRED" || response.status === 410) {
    return { status: "expired", paymentRef };
  }
  if (body.error?.code === "PAYMENT_NOT_FOUND" || response.status === 404) {
    return { status: "failed", paymentRef };
  }
  if (!response.ok || body.success !== true || !body.data) {
    throw new CashbackError(502, "ONECLICK_CHECK_FAILED");
  }

  const data = body.data;
  if (data.paymentRef !== paymentRef) {
    throw new CashbackError(502, "ONECLICK_REFERENCE_MISMATCH");
  }
  const providerStatus = String(data.status ?? "").toUpperCase();
  const status: OneClickPaymentStatus =
    providerStatus === "CONFIRMED" ? "confirmed" :
    providerStatus === "PENDING" ? "pending" :
    providerStatus === "FAILED" ? "failed" :
    providerStatus === "CANCELLED" || providerStatus === "CANCELED" ? "cancelled" :
    "pending";
  const transaction = data.transactionDetails ?? {};
  if (status === "confirmed") {
    if (
      !Number.isFinite(Number(transaction.amount)) ||
      typeof transaction.currency !== "string" ||
      typeof transaction.isSandbox !== "boolean" ||
      transaction.isSandbox !== (mode === "test")
    ) {
      throw new CashbackError(502, "ONECLICK_PAYMENT_DETAILS_INVALID");
    }
  }
  return {
    status,
    paymentRef,
    ...(transaction.amount !== undefined ? { amount: Number(transaction.amount) } : {}),
    ...(typeof transaction.currency === "string" ? { currency: transaction.currency } : {}),
    ...(typeof transaction.isSandbox === "boolean" ? { isSandbox: transaction.isSandbox } : {}),
    ...(typeof transaction.createdDate === "string" ? { createdDate: transaction.createdDate } : {}),
  };
}
