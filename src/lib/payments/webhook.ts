import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { getRazorpayWebhookSecret } from "@/lib/payments/env";

export function verifyRazorpayWebhook(body: string, signature: string | null, secret?: string): boolean {
  const signingSecret = secret ?? getRazorpayWebhookSecret();
  if (!signature || !signingSecret || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = createHmac("sha256", signingSecret).update(body).digest("hex");
  const received = Buffer.from(signature, "hex");
  const calculated = Buffer.from(expected, "hex");
  return received.length === calculated.length && timingSafeEqual(received, calculated);
}

export function webhookPayloadHash(body: string): string {
  return createHmac("sha256", process.env.WEBHOOK_PAYLOAD_HASH_KEY || process.env.RAZORPAY_WEBHOOK_SECRET || "development-only")
    .update(body)
    .digest("hex");
}
