import { createHmac, timingSafeEqual } from "node:crypto";

// Verification only for historical Chargily orders; all new payments use Navio.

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
