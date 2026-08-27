import { describe, expect, it } from "vitest";
import { getPaymentSetupErrorMessage } from "@/lib/payment-ux";

describe("payment setup UX", () => {
  it("replaces rate-limit errors with clear no-charge guidance", () => {
    const message = getPaymentSetupErrorMessage(
      new Response(null, { status: 429 }),
      { error: "Too many requests. Please try again shortly." },
      "this listing checkout",
    );

    expect(message).not.toContain("Too many requests");
    expect(message).toContain("no payment was started");
  });

  it("does not expose payment-provider internals", () => {
    const message = getPaymentSetupErrorMessage(
      new Response(null, { status: 400 }),
      { error: "Razorpay provider signature failed with secret-internal-data" },
      "this listing checkout",
    );

    expect(message).not.toContain("Razorpay");
    expect(message).not.toContain("secret-internal-data");
    expect(message).toContain("contact support");
  });

  it("keeps actionable validation messages", () => {
    expect(getPaymentSetupErrorMessage(
      new Response(null, { status: 400 }),
      { error: "Choose a whole-INR target of at least ₹100." },
      "this move",
    )).toBe("Choose a whole-INR target of at least ₹100.");
  });
});
