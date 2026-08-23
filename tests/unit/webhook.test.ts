import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyRazorpayWebhook } from "@/lib/payments/webhook";

describe("Razorpay webhook signatures", () => {
  it("accepts the exact HMAC and rejects tampering", () => {
    const body = JSON.stringify({ event: "payment.captured", amount: 500 });
    const secret = "test-webhook-secret";
    const signature = createHmac("sha256", secret).update(body).digest("hex");
    expect(verifyRazorpayWebhook(body, signature, secret)).toBe(true);
    expect(verifyRazorpayWebhook(`${body} `, signature, secret)).toBe(false);
    expect(verifyRazorpayWebhook(body, "bad", secret)).toBe(false);
  });
});
