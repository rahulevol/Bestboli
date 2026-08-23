import { createHmac, timingSafeEqual } from "node:crypto";

export function verifyRazorpayWebhook(body: string, signature: string | null, secret = process.env.RAZORPAY_WEBHOOK_SECRET): boolean {
  if (!signature || !secret) return false;
  const expected = createHmac("sha256", secret).update(body).digest("hex");
  const received = Buffer.from(signature, "utf8");
  const calculated = Buffer.from(expected, "utf8");
  return received.length === calculated.length && timingSafeEqual(received, calculated);
}

export function webhookPayloadHash(body: string): string {
  return createHmac("sha256", process.env.WEBHOOK_PAYLOAD_HASH_KEY || process.env.RAZORPAY_WEBHOOK_SECRET || "development-only")
    .update(body)
    .digest("hex");
}
