import type { PaymentProvider } from "@/lib/payments/provider";
import { razorpayProvider } from "@/lib/payments/razorpay";
import { testProvider } from "@/lib/payments/test-provider";

export function getPaymentProvider(): PaymentProvider {
  const configured = process.env.PAYMENT_PROVIDER || (process.env.NODE_ENV === "production" ? "razorpay" : "test");
  if (configured === "test") {
    if (process.env.NODE_ENV === "production") throw new Error("Production payment provider is not configured.");
    return testProvider;
  }
  if (configured !== "razorpay") throw new Error("Unsupported payment provider.");
  return razorpayProvider;
}
