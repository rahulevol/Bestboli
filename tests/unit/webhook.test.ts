import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { verifyRazorpayWebhook } from "@/lib/payments/webhook";
import { razorpayProvider } from "@/lib/payments/razorpay";

afterEach(() => vi.unstubAllEnvs());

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

describe("Razorpay checkout signatures", () => {
  it("uses the stored order identifier and payment identifier", () => {
    vi.stubEnv("RAZORPAY_MODE", "test");
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_signature_key");
    vi.stubEnv("RAZORPAY_KEY_SECRET", "checkout-secret");
    const paymentId = "pay_signature_test";
    const storedOrderId = "order_stored_test";
    const signature = createHmac("sha256", "checkout-secret").update(`${storedOrderId}|${paymentId}`).digest("hex");

    expect(razorpayProvider.verifyCheckoutSignature(storedOrderId, paymentId, signature)).toBe(true);
    expect(razorpayProvider.verifyCheckoutSignature("order_client_tampered", paymentId, signature)).toBe(false);
  });
});
