import type { PaymentProvider } from "@/lib/payments/provider";
import { razorpayProvider } from "@/lib/payments/razorpay";
import { testProvider } from "@/lib/payments/test-provider";
import { isProductionPaymentDeployment } from "@/lib/payments/env";

export function getPaymentProvider(): PaymentProvider {
  const production = isProductionPaymentDeployment();
  const configured = process.env.PAYMENT_PROVIDER || (production ? "razorpay" : "test");
  if (configured === "test") {
    if (production) throw new Error("Production payment provider is not configured.");
    return testProvider;
  }
  if (configured !== "razorpay") throw new Error("Unsupported payment provider.");
  return razorpayProvider;
}
