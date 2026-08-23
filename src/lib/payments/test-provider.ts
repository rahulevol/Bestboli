import { randomUUID } from "node:crypto";
import type { PaymentProvider } from "@/lib/payments/provider";

export const testProvider: PaymentProvider = {
  name: "test",
  async createOrder(input) {
    if (process.env.NODE_ENV === "production") throw new Error("Test payments are disabled in production.");
    return { id: `order_test_${randomUUID()}`, amount: input.amount, currency: input.currency, publicKey: "rzp_test_best_boli" };
  },
  async verifyCapturedPayment(paymentId) {
    if (process.env.NODE_ENV === "production") throw new Error("Test payments are disabled in production.");
    return { id: paymentId, orderId: "test-order", amount: 0, currency: process.env.BID_CURRENCY || "INR", captured: true };
  },
  async requestRefund(paymentId) {
    if (process.env.NODE_ENV === "production") throw new Error("Test payments are disabled in production.");
    return { id: `rfnd_${paymentId}`, status: "processed" };
  },
};
