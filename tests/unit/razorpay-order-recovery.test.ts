import { beforeEach, describe, expect, it, vi } from "vitest";
import { PaymentProviderRequestError } from "@/lib/payments/provider";

const mocks = vi.hoisted(() => ({
  attachOrder: vi.fn(),
  createAttempt: vi.fn(),
  createOrder: vi.fn(),
  fetchOrdersByReceipt: vi.fn(),
  markAttention: vi.fn(),
}));

vi.mock("@/lib/payments", () => ({
  getPaymentProvider: () => ({
    name: "razorpay",
    createOrder: mocks.createOrder,
    fetchOrdersByReceipt: mocks.fetchOrdersByReceipt,
  }),
}));
vi.mock("@/lib/payments/env", () => ({
  getRazorpayPublicConfig: () => ({ keyId: "rzp_test_recovery", publicKeyId: "rzp_test_recovery", mode: "test", isTest: true }),
}));
vi.mock("@/lib/payments/store", () => ({
  attachRazorpayOrder: mocks.attachOrder,
  createRazorpayPaymentAttempt: mocks.createAttempt,
  expireRazorpayPaymentAttempt: vi.fn(),
  fulfillRazorpayCapturedPayment: vi.fn(),
  getPaymentById: vi.fn(),
  getPaymentByOrderId: vi.fn(),
  markRazorpayPaymentAttention: mocks.markAttention,
  reconcileRazorpayFailedRefund: vi.fn(),
  reconcileRazorpayRefund: vi.fn(),
  recordRazorpayPaymentEvent: vi.fn(),
}));

import { createOrReusePaymentOrderForPendingBid } from "@/lib/payments/service";

const attempt = {
  duplicate: false,
  paymentId: "7851f3dd-2dd3-41a2-9ed0-4c589278e0cc",
  pendingBidId: "9bc79ab5-a18f-4d41-83bd-27bd780a1956",
  internalReference: "BID-RECOVER1",
  amount: 50_000,
  currency: "INR",
  currentTotal: 0,
  targetTotal: 50_000,
  estimatedRank: 1,
  status: "pending",
  providerOrderId: null,
  expiresAt: "2026-08-25T00:00:00.000Z",
  needsAttention: false,
  attentionReason: null,
  listingId: "40c95514-a9a8-438d-aa9f-f2884795c0eb",
  listingType: "website",
};

const recoveredOrder = {
  id: "order_recovered01",
  amount: attempt.amount,
  amountPaid: 0,
  amountDue: attempt.amount,
  currency: attempt.currency,
  receipt: attempt.internalReference,
  status: "created",
};

describe("Razorpay order recovery by receipt", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.createAttempt.mockResolvedValue(attempt);
    mocks.createOrder.mockRejectedValue(new PaymentProviderRequestError("timeout", true));
    mocks.fetchOrdersByReceipt.mockResolvedValue([recoveredOrder]);
    mocks.attachOrder.mockResolvedValue({ provider_order_id: recoveredOrder.id, needs_attention: false });
    mocks.markAttention.mockResolvedValue({ needs_attention: true });
  });

  it("recovers an order created behind an ambiguous provider response", async () => {
    await expect(createOrReusePaymentOrderForPendingBid({ pendingBidId: attempt.pendingBidId })).resolves.toMatchObject({
      paymentId: attempt.paymentId,
      orderId: recoveredOrder.id,
      amount: attempt.amount,
      currency: "INR",
      isTest: true,
      isSimulated: false,
    });
    expect(mocks.fetchOrdersByReceipt).toHaveBeenCalledWith(attempt.internalReference);
    expect(mocks.attachOrder).toHaveBeenCalledWith(expect.objectContaining({ providerOrderId: recoveredOrder.id }));
    expect(mocks.markAttention).not.toHaveBeenCalled();
  });

  it("recovers a previously flagged ambiguous attempt without creating another order", async () => {
    mocks.createAttempt.mockResolvedValue({ ...attempt, needsAttention: true, attentionReason: "order_creation_ambiguous" });

    const result = await createOrReusePaymentOrderForPendingBid({ pendingBidId: attempt.pendingBidId });

    expect(result).toMatchObject({ orderId: recoveredOrder.id, isTest: true, isSimulated: false });
    expect(mocks.createOrder).not.toHaveBeenCalled();
  });

  it("keeps an unresolved ambiguous attempt blocked instead of creating a second order", async () => {
    mocks.fetchOrdersByReceipt.mockResolvedValue([]);

    await expect(createOrReusePaymentOrderForPendingBid({ pendingBidId: attempt.pendingBidId })).rejects.toThrow(/uncertain/i);
    expect(mocks.markAttention).toHaveBeenCalledWith(expect.objectContaining({
      paymentId: attempt.paymentId,
      reason: "order_creation_ambiguous",
    }));
  });
});
