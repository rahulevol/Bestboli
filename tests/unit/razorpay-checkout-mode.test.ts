import { describe, expect, it } from "vitest";
import { parseRazorpayCheckoutDetails } from "@/components/razorpay-bid-checkout";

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
