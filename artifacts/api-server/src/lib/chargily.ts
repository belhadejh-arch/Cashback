import { createHmac, timingSafeEqual } from "node:crypto";
import { CashbackError } from "./cashback-neon";

export async function createChargilyCheckout(
  amount: number,
  currency: string,
  successUrl: string,
  failureUrl: string,
  metadata: Record<string, string>,
): Promise<{ id: string; checkout_url: string; status: string }> {
  const secretKey = process.env.CHARGILY_SECRET_KEY;
  if (!secretKey) {
    throw new CashbackError(500, "CHARGILY_NOT_CONFIGURED");
  }

  const response = await fetch("https://pay.chargily.net/api/v2/checkouts", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: Math.round(amount),
      currency: currency.toLowerCase(),
      success_url: successUrl,
      failure_url: failureUrl,
      metadata,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    throw new CashbackError(502, `CHARGILY_CHECKOUT_FAILED: ${errorText}`);
  }

  const data = (await response.json()) as any;
  if (!data?.checkout_url) {
    throw new CashbackError(502, "CHARGILY_INVALID_RESPONSE");
  }

  return {
    id: data.id,
    checkout_url: data.checkout_url,
    status: data.status ?? "pending",
  };
}

export function verifyChargilySignature(
  signatureHeader: string | undefined,
  rawBody: Buffer | string,
): boolean {
  const secretKey = process.env.CHARGILY_SECRET_KEY;
  if (!secretKey || !signatureHeader) return false;

  try {
    const computedHmac = createHmac("sha256", secretKey)
      .update(rawBody)
      .digest("hex");

    const sigBuffer = Buffer.from(signatureHeader.trim(), "utf-8");
    const hmacBuffer = Buffer.from(computedHmac, "utf-8");

    if (sigBuffer.length !== hmacBuffer.length) return false;
    return timingSafeEqual(sigBuffer, hmacBuffer);
  } catch {
    return false;
  }
}
