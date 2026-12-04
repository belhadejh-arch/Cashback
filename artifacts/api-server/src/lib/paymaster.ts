import { CashbackError } from "./cashback-neon";

const API_BASE = "https://psp.paymaster.ly";

export class PayMasterRequestError extends CashbackError {
  constructor(
    status: number,
    code: string,
    readonly providerHttpStatus: number,
    readonly providerCode: string | undefined,
    readonly providerDetail: string | undefined,
  ) {
    super(status, code);
    this.name = "PayMasterRequestError";
  }
}

function safeProviderDetail(body: any, secrets: string[]): string | undefined {
  const details = [
    ...(typeof body?.message === "string" ? [body.message] : []),
    ...(Array.isArray(body?.errors) ? body.errors.filter((item: unknown): item is string => typeof item === "string") : []),
  ].map((item) => {
    let safe = item.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
    for (const secret of secrets.filter((value) => value.length >= 4)) {
      safe = safe.split(secret).join("[redacted]");
    }
    return safe.slice(0, 240);
  }).filter(Boolean);
  return details.length ? [...new Set(details)].slice(0, 3).join(" · ").slice(0, 500) : undefined;
}

export function isDefinitivePayMasterRejection(error: unknown): error is PayMasterRequestError {
  return error instanceof PayMasterRequestError &&
    error.providerHttpStatus >= 400 && error.providerHttpStatus < 500;
}

export type PayMasterSnapshot = {
  status: "settled" | "pending" | "failed" | "cancelled";
  paymentId: string;
  merchantId: string;
  orderNo: string;
  amount?: number;
  currency?: string;
  testMode?: boolean;
};

type PayMasterPayment = {
  id?: string | number;
  status?: string;
  merchantId?: string;
  testMode?: boolean;
  amount?: { value?: number | string; currency?: string };
  invoice?: { orderNo?: string };
};

function credentials() {
  const token = process.env.PAYMASTER_API_TOKEN?.trim().replace(/^Bearer\s+/i, "");
  const merchantId = process.env.PAYMASTER_MERCHANT_ID?.trim();
  if (!token || !merchantId) throw new CashbackError(503, "PAYMASTER_NOT_CONFIGURED");
  if (token.length > 8192 || merchantId.length > 200 || /[\r\n]/.test(token + merchantId)) {
    throw new CashbackError(503, "PAYMASTER_CONFIGURATION_INVALID");
  }
  return { token, merchantId };
}

function configuredPaymentMethod(): string {
  const method = process.env.Payment_Method?.trim();
  if (!method) throw new CashbackError(503, "PAYMASTER_NOT_CONFIGURED");
  if (method !== ["Bank", "Card"].join("")) {
    throw new CashbackError(503, "PAYMASTER_CONFIGURATION_INVALID");
  }
  return method;
}

export function assertPayMasterConfigured(): void {
  credentials();
  configuredPaymentMethod();
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { token, merchantId } = credentials();
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...(init.headers ?? {}),
      },
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new CashbackError(502, "PAYMASTER_UNAVAILABLE");
  }
  let body: any;
  try {
    body = await response.json();
  } catch {
    throw new CashbackError(502, "PAYMASTER_INVALID_RESPONSE");
  }
  if (!response.ok) {
    const providerCode = typeof body?.code === "string" &&
      /^[a-zA-Z0-9_.-]{1,64}$/.test(body.code) ? body.code : undefined;
    const credentialsRejected = response.status === 401 || response.status === 403;
    const retryable = response.status >= 500;
    throw new PayMasterRequestError(
      credentialsRejected ? 503 : 502,
      credentialsRejected ? "PAYMASTER_CREDENTIALS_REJECTED" :
        retryable ? "PAYMASTER_UNAVAILABLE" : "PAYMASTER_REQUEST_REJECTED",
      response.status,
      providerCode,
      safeProviderDetail(body, [token, merchantId]),
    );
  }
  return body as T;
}

export function isPayMasterCheckoutUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      (url.hostname === "psp.paymaster.ly" || url.hostname.endsWith(".psp.paymaster.ly")) &&
      !url.username && !url.password;
  } catch {
    return false;
  }
}

export async function createPayMasterInvoice(input: {
  orderNo: string;
  description: string;
  amount: number;
  returnUrl: string;
  callbackUrl: string;
}): Promise<{ paymentId: string; checkoutUrl: string }> {
  const { merchantId } = credentials();
  const paymentMethod = configuredPaymentMethod();
  if (!Number.isSafeInteger(Math.round(input.amount * 100)) || input.amount <= 0) {
    throw new CashbackError(400, "INVALID_TOPUP_AMOUNT");
  }
  const result = await request<{ paymentId?: string | number; url?: string }>("/api/v2/invoices", {
    method: "POST",
    headers: { "Idempotency-Key": input.orderNo },
    body: JSON.stringify({
      merchantId,
      invoice: {
        description: input.description.slice(0, 120),
        orderNo: input.orderNo,
        expires: new Date(Date.now() + 30 * 60_000).toISOString(),
      },
      amount: { value: input.amount, currency: "LYD" },
      testMode: false,
      paymentMethod,
      protocol: { returnUrl: input.returnUrl },
      callbackUrl: input.callbackUrl,
    }),
  });
  const paymentId = String(result.paymentId ?? "");
  if (!paymentId || paymentId.length > 128 || !isPayMasterCheckoutUrl(result.url)) {
    throw new CashbackError(502, "PAYMASTER_INVALID_RESPONSE");
  }
  return { paymentId, checkoutUrl: result.url };
}

export async function getPayMasterPayment(paymentId: string): Promise<PayMasterSnapshot> {
  const { merchantId } = credentials();
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(paymentId)) {
    throw new CashbackError(400, "PAYMASTER_INVALID_PAYMENT_ID");
  }
  const result = await request<PayMasterPayment>(
    `/api/v2/payments/${encodeURIComponent(paymentId)}`,
  );
  const returnedId = String(result.id ?? "");
  const status = String(result.status ?? "").toLowerCase();
  const numericAmount = Number(result.amount?.value);
  return {
    status: status === "settled" ? "settled" :
      status === "cancelled" ? "cancelled" :
        status === "rejected" ? "failed" : "pending",
    paymentId: returnedId,
    merchantId: String(result.merchantId ?? ""),
    orderNo: String(result.invoice?.orderNo ?? ""),
    ...(Number.isFinite(numericAmount) ? { amount: Math.round(numericAmount * 100) / 100 } : {}),
    currency: typeof result.amount?.currency === "string"
      ? result.amount.currency.toUpperCase() : undefined,
    testMode: typeof result.testMode === "boolean" ? result.testMode : undefined,
  };
}
