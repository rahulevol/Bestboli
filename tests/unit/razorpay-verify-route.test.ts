import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  fetchPayment: vi.fn(),
  fulfill: vi.fn(),
  getPaymentById: vi.fn(),
  getPaymentByOrderId: vi.fn(),
  log: vi.fn(),
  markAttention: vi.fn(),
  recordEvent: vi.fn(),
  verifyCheckoutSignature: vi.fn(),
}));

vi.mock("@/lib/logger", () => ({ log: mocks.log, reportError: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: () => Promise.resolve(null) }));
vi.mock("@/lib/payments", () => ({
  getPaymentProvider: () => ({
    name: "razorpay",
    fetchPayment: mocks.fetchPayment,
    verifyCheckoutSignature: mocks.verifyCheckoutSignature,
  }),
}));
vi.mock("@/lib/payments/store", () => ({
  attachRazorpayOrder: vi.fn(),
  createRazorpayPaymentAttempt: vi.fn(),
  expireRazorpayPaymentAttempt: vi.fn(),
  fulfillRazorpayCapturedPayment: mocks.fulfill,
  getPaymentById: mocks.getPaymentById,
  getPaymentByOrderId: mocks.getPaymentByOrderId,
  markRazorpayPaymentAttention: mocks.markAttention,
  reconcileRazorpayRefund: vi.fn(),
  recordRazorpayPaymentEvent: mocks.recordEvent,
}));

import { POST } from "@/app/api/payments/verify/route";

const storedPayment = {
  id: "809e8bd7-1d0c-4d94-8c2c-dc859bdce0a3",
  listingId: "253fbb8c-ed80-4db4-97b6-e8cbbf74fe52",
  provider: "razorpay",
  providerOrderId: "order_checkout_expected",
  providerPaymentId: null,
  currency: "INR",
  amount: 100_000,
  targetTotal: 100_000,
  status: "pending",
  providerStatus: "created",
  failureReason: null,
  createdAt: "2026-08-24T00:00:00.000Z",
  capturedAt: null,
  pendingBidId: "c14fd34f-8405-4393-91eb-3238669327d0",
  internalReference: "BID-CHECKOUT01",
  updatedAt: "2026-08-24T00:00:00.000Z",
  rawMetadata: {},
  refundAmount: 0,
  needsAttention: false,
  attentionReason: null,
  expiresAt: "2026-08-24T00:30:00.000Z",
};

function request(overrides: Record<string, unknown> = {}): Request {
  return new Request("https://bestboli.test/api/payments/verify", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      paymentId: storedPayment.id,
      razorpay_payment_id: "pay_checkout_expected",
      razorpay_order_id: storedPayment.providerOrderId,
      razorpay_signature: "a".repeat(64),
      ...overrides,
    }),
  });
}

function providerPayment(overrides: Record<string, unknown> = {}) {
  return {
    id: "pay_checkout_expected",
    orderId: storedPayment.providerOrderId,
    amount: storedPayment.amount,
    currency: storedPayment.currency,
    status: "captured",
    captured: true,
    amountRefunded: 0,
    refundStatus: null,
    errorCode: null,
    errorDescription: null,
    ...overrides,
  };
}

describe("Razorpay checkout verification route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getPaymentById.mockResolvedValue(storedPayment);
    mocks.verifyCheckoutSignature.mockReturnValue(true);
    mocks.fetchPayment.mockResolvedValue(providerPayment());
    mocks.recordEvent.mockResolvedValue({ duplicate: false, processing_status: "received" });
    mocks.markAttention.mockResolvedValue({ needs_attention: true });
    mocks.fulfill.mockResolvedValue({
      duplicate: false,
      new_total: storedPayment.amount,
      rank: 4,
      category_rank: 2,
      visible: true,
    });
  });

  it("rejects a forged checkout signature before provider lookup or fulfillment", async () => {
    mocks.verifyCheckoutSignature.mockReturnValue(false);

    const response = await POST(request({ razorpay_signature: "b".repeat(64) }));

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: "Invalid payment signature." });
    expect(mocks.fetchPayment).not.toHaveBeenCalled();
    expect(mocks.recordEvent).not.toHaveBeenCalled();
    expect(mocks.fulfill).not.toHaveBeenCalled();
  });

  it("rejects a client-swapped Razorpay order before checking the signature", async () => {
    const response = await POST(request({ razorpay_order_id: "order_checkout_attacker" }));

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: "Payment order does not match the stored order." });
    expect(mocks.verifyCheckoutSignature).not.toHaveBeenCalled();
    expect(mocks.fetchPayment).not.toHaveBeenCalled();
    expect(mocks.fulfill).not.toHaveBeenCalled();
  });

  it("rejects client-supplied financial fields instead of forwarding them", async () => {
    const response = await POST(request({ amount: 1, currency: "USD" }));

    expect(response.status).toBe(400);
    expect(mocks.getPaymentById).not.toHaveBeenCalled();
    expect(mocks.verifyCheckoutSignature).not.toHaveBeenCalled();
    expect(mocks.fetchPayment).not.toHaveBeenCalled();
    expect(mocks.fulfill).not.toHaveBeenCalled();
  });

  it("flags a captured provider payment whose amount differs from the stored order", async () => {
    mocks.fetchPayment.mockResolvedValue(providerPayment({ amount: storedPayment.amount - 1 }));

    const response = await POST(request());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      status: "processing",
      captured: false,
      needsAttention: true,
    });
    expect(mocks.markAttention).toHaveBeenCalledWith(expect.objectContaining({
      paymentId: storedPayment.id,
      reason: "provider_amount_mismatch",
    }));
    expect(mocks.fulfill).not.toHaveBeenCalled();
  });

  it("does not fulfill a signature-valid payment until Razorpay reports capture", async () => {
    mocks.fetchPayment.mockResolvedValue(providerPayment({ status: "authorized", captured: false }));

    const response = await POST(request());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      status: "processing",
      captured: false,
      needsAttention: false,
    });
    expect(mocks.fulfill).not.toHaveBeenCalled();
  });

  it("returns only the server fulfillment result after verified provider capture", async () => {
    const response = await POST(request());

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toMatchObject({
      paymentId: storedPayment.id,
      status: "captured",
      captured: true,
      newTotal: storedPayment.amount,
      confirmedCurrentRank: 4,
      categoryRank: 2,
    });
    expect(mocks.fulfill).toHaveBeenCalledTimes(1);
  });
});
