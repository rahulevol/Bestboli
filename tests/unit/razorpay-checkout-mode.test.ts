import { describe, expect, it } from "vitest";
import {
  getCheckoutServiceMessage,
  getRazorpayCheckoutGuidance,
  getRazorpayDisplayConfig,
  parseRazorpayCheckoutDetails,
} from "@/components/razorpay-bid-checkout";

const checkout = {
  paymentId: "payment-mode-test",
  orderId: "order-mode-test",
  currency: "INR",
  amount: 50_000,
  listing: { id: "listing-mode-test", displayName: "Mode Test", slug: "mode-test" },
};

describe("Razorpay checkout mode parsing", () => {
  it("opens genuine Razorpay Test Mode instead of the simulated capture endpoint", () => {
    const parsed = parseRazorpayCheckoutDetails({
      ...checkout,
      keyId: "rzp_test_preview_key",
      isTest: true,
      isSimulated: false,
    });

    expect(parsed).toMatchObject({ isTest: true, isSimulated: false, keyId: "rzp_test_preview_key" });
  });

  it("uses the development capture endpoint only for an explicitly simulated checkout", () => {
    const parsed = parseRazorpayCheckoutDetails({ ...checkout, isTest: true, isSimulated: true });
    expect(parsed).toMatchObject({ isTest: true, isSimulated: true, keyId: "" });
  });

  it("keeps legacy simulated-provider responses compatible", () => {
    expect(parseRazorpayCheckoutDetails({ ...checkout, isTest: true })).toMatchObject({ isSimulated: true });
  });

  it("treats a persisted Razorpay payment as a real checkout", () => {
    expect(parseRazorpayCheckoutDetails({
      ...checkout,
      keyId: "rzp_test_preview_key",
      isTest: false,
    })).toMatchObject({ isSimulated: false });
  });
});

describe("Razorpay checkout service messages", () => {
  it("turns rate-limit and availability responses into safe retry guidance", () => {
    expect(getCheckoutServiceMessage(429)).not.toContain("Too many requests");
    expect(getCheckoutServiceMessage(429)).toContain("Do not start a second payment");
    expect(getCheckoutServiceMessage(503)).toContain("payment record is safe");
  });

  it("never displays an unknown server response directly", () => {
    expect(getCheckoutServiceMessage(500)).toBe("We could not refresh the payment status just now. Please use the status link before attempting another payment.");
  });
});

describe("Razorpay checkout mode guidance", () => {
  it("directs genuine Razorpay Test Mode to sandbox UPI IDs", () => {
    const guidance = getRazorpayCheckoutGuidance({ isTest: true, isSimulated: false });

    expect(guidance).toMatchObject({
      label: "TEST",
      successUpiId: "success@razorpay",
      failureUpiId: "failure@razorpay",
    });
    expect(guidance.description).toContain("Do not approve a real UPI app");
  });

  it("keeps simulated and live guidance distinct from Razorpay sandbox IDs", () => {
    const simulated = getRazorpayCheckoutGuidance({ isTest: true, isSimulated: true });
    const live = getRazorpayCheckoutGuidance({ isTest: false, isSimulated: false });

    expect(simulated).toMatchObject({ title: "Simulated test payment", successUpiId: null });
    expect(live).toMatchObject({ label: "UPI", title: "UPI is shown first", successUpiId: null });
    expect(JSON.stringify([simulated, live])).not.toContain("success@razorpay");
  });

  it("removes deprecated UPI Collect only from Live Mode", () => {
    expect(getRazorpayDisplayConfig(false)).toMatchObject({
      sequence: ["upi"],
      hide: [{ method: "upi", flows: ["collect"] }],
    });
    expect(getRazorpayDisplayConfig(true)).not.toHaveProperty("hide");
  });
});
