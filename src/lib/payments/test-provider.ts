import { randomUUID } from "node:crypto";
import type { PaymentProvider } from "@/lib/payments/provider";
import { isProductionPaymentDeployment } from "@/lib/payments/env";

const orders = new Map<string, { amount: number; currency: string; receipt: string }>();

export const testProvider: PaymentProvider = {
  name: "test",
  async createOrder(input) {
    if (isProductionPaymentDeployment()) throw new Error("Test payments are disabled in production.");
    const id = `order_test_${randomUUID()}`;
    orders.set(id, { amount: input.amount, currency: input.currency, receipt: input.receipt });
    return { id, amount: input.amount, currency: input.currency, publicKey: "rzp_test_best_boli" };
  },
  async fetchOrder(orderId) {
    if (isProductionPaymentDeployment()) throw new Error("Test payments are disabled in production.");
    const order = orders.get(orderId);
    if (!order) throw new Error("Test payment order was not found.");
    return { id: orderId, amount: order.amount, amountPaid: 0, amountDue: order.amount, currency: order.currency, receipt: order.receipt, status: "created" };
  },
  async fetchOrdersByReceipt(receipt) {
    if (isProductionPaymentDeployment()) throw new Error("Test payments are disabled in production.");
    return [...orders.entries()]
      .filter(([, order]) => order.receipt === receipt)
      .map(([id, order]) => ({
        id,
        amount: order.amount,
        amountPaid: 0,
        amountDue: order.amount,
        currency: order.currency,
        receipt: order.receipt,
        status: "created",
      }));
  },
  async fetchPayment(paymentId) {
    if (isProductionPaymentDeployment()) throw new Error("Test payments are disabled in production.");
    return { id: paymentId, orderId: "test-order", amount: 0, currency: process.env.BID_CURRENCY || "INR", status: "captured", captured: true, amountRefunded: 0, refundStatus: null, errorCode: null, errorDescription: null };
  },
  async fetchOrderPayments() {
    if (isProductionPaymentDeployment()) throw new Error("Test payments are disabled in production.");
    return [];
  },
  verifyCheckoutSignature() {
    return !isProductionPaymentDeployment();
  },
  verifyWebhook() {
    return !isProductionPaymentDeployment();
  },
  async verifyCapturedPayment(paymentId) {
    if (isProductionPaymentDeployment()) throw new Error("Test payments are disabled in production.");
    return { id: paymentId, orderId: "test-order", amount: 0, currency: process.env.BID_CURRENCY || "INR", captured: true };
  },
  async verifyProcessedRefund() {
    throw new Error("Test payments do not support Razorpay refund verification.");
  },
  async requestRefund(paymentId) {
    if (isProductionPaymentDeployment()) throw new Error("Test payments are disabled in production.");
    return { id: `rfnd_${paymentId}`, status: "processed" };
  },
};
