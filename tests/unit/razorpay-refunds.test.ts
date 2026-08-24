import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  fulfillRazorpayCapturedPayment: vi.fn(),
  fetchPayment: vi.fn(),
  getPaymentByOrderId: vi.fn(),
  log: vi.fn(),
  markRazorpayPaymentAttention: vi.fn(),
  reconcileRazorpayFailedRefund: vi.fn(),
  reconcileRazorpayRefund: vi.fn(),
  recordRazorpayPaymentEvent: vi.fn(),
  verifyProcessedRefund: vi.fn(),
}));

vi.mock("@/lib/logger", () => ({ log: mocks.log, reportError: vi.fn() }));
vi.mock("@/lib/payments", () => ({
  getPaymentProvider: () => ({
    name: "razorpay",
    verifyWebhook: () => true,
    fetchPayment: mocks.fetchPayment,
    verifyProcessedRefund: mocks.verifyProcessedRefund,
  }),
}));
vi.mock("@/lib/payments/store", () => ({
  fulfillRazorpayCapturedPayment: mocks.fulfillRazorpayCapturedPayment,
  getPaymentByOrderId: mocks.getPaymentByOrderId,
  markRazorpayPaymentAttention: mocks.markRazorpayPaymentAttention,
  reconcileRazorpayFailedRefund: mocks.reconcileRazorpayFailedRefund,
  reconcileRazorpayRefund: mocks.reconcileRazorpayRefund,
  recordRazorpayPaymentEvent: mocks.recordRazorpayPaymentEvent,
}));
vi.mock("@/lib/payments/webhook", () => ({
  webhookPayloadHash: () => "payload-hash",
}));

import { POST } from "@/app/api/webhooks/razorpay/route";
import { razorpayProvider } from "@/lib/payments/razorpay";

const storedPayment = {
  id: "c8f86d45-5fe4-43f9-a62d-14f881b7103f",
  listingId: "be8a17f9-d317-48ed-b50e-4c4e5e37c19b",
  provider: "razorpay",
  providerOrderId: "order_refund_test",
  providerPaymentId: "pay_refund_test",
  currency: "INR",
  amount: 10_000,
  targetTotal: 10_000,
  status: "captured",
  createdAt: "2026-08-24T00:00:00.000Z",
  capturedAt: "2026-08-24T00:01:00.000Z",
};

function webhookRequest(event: Record<string, unknown>, eventId = "evt_refund_test"): Request {
  return new Request("https://bestboli.test/api/webhooks/razorpay", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-razorpay-event-id": eventId,
      "x-razorpay-signature": "verified-by-test-double",
    },
    body: JSON.stringify(event),
  });
}

function refundEvent(input: {
  refundAmount?: number;
  amountRefunded?: number;
  refundStatus?: "partial" | "full";
  refundPaymentId?: string;
} = {}): Record<string, unknown> {
  const refundAmount = input.refundAmount ?? 3_000;
  const amountRefunded = input.amountRefunded ?? refundAmount;
  return {
    event: "refund.processed",
    payload: {
      refund: {
        entity: {
          id: "rfnd_refund_test",
          payment_id: input.refundPaymentId ?? storedPayment.providerPaymentId,
          amount: refundAmount,
          currency: "INR",
          status: "processed",
        },
      },
      payment: {
        entity: {
          id: storedPayment.providerPaymentId,
          order_id: storedPayment.providerOrderId,
          amount: storedPayment.amount,
          currency: "INR",
          amount_refunded: amountRefunded,
          refund_status: input.refundStatus ?? "partial",
        },
      },
    },
  };
}

function verifiedRefund(input: {
  refundAmount?: number;
  amountRefunded?: number;
  refundStatus?: "partial" | "full";
  paymentId?: string;
  status?: "processed" | "failed";
} = {}) {
  return {
    id: "rfnd_refund_test",
    paymentId: input.paymentId ?? storedPayment.providerPaymentId,
    amount: input.refundAmount ?? 3_000,
    currency: "INR",
    status: input.status ?? "processed",
    receipt: "RFR-REFUND-TEST",
    payment: {
      id: input.paymentId ?? storedPayment.providerPaymentId,
      orderId: storedPayment.providerOrderId,
      amount: storedPayment.amount,
      currency: "INR",
      amountRefunded: input.amountRefunded ?? 3_000,
      refundStatus: input.refundStatus ?? "partial",
    },
  };
}

describe("Razorpay refund webhook reconciliation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getPaymentByOrderId.mockResolvedValue(storedPayment);
    mocks.recordRazorpayPaymentEvent.mockResolvedValue({ duplicate: false, processing_status: "received", needs_attention: false });
    mocks.reconcileRazorpayRefund.mockResolvedValue({ duplicate: false });
    mocks.reconcileRazorpayFailedRefund.mockResolvedValue({ duplicate: false, status: "failed" });
    mocks.markRazorpayPaymentAttention.mockResolvedValue({ needs_attention: true });
    mocks.fulfillRazorpayCapturedPayment.mockResolvedValue({ duplicate: false, new_total: storedPayment.amount });
  });

  it("reconciles an interim partial refund by its verified delta", async () => {
    mocks.verifyProcessedRefund.mockResolvedValue(verifiedRefund());

    const response = await POST(webhookRequest(refundEvent()));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ received: true });
    expect(mocks.verifyProcessedRefund).toHaveBeenCalledWith("rfnd_refund_test", storedPayment.providerPaymentId);
    expect(mocks.reconcileRazorpayRefund).toHaveBeenCalledWith({
      paymentId: storedPayment.id,
      providerOrderId: storedPayment.providerOrderId,
      providerPaymentId: storedPayment.providerPaymentId,
      providerRefundId: "rfnd_refund_test",
      refundAmount: 3_000,
      cumulativeRefundAmount: 3_000,
      currency: "INR",
      requestReference: "RFR-REFUND-TEST",
      providerEventId: "evt_refund_test",
      payloadHash: "payload-hash",
    });
  });

  it("reconciles exactly once the refetched payment is fully refunded, including cumulative partial refunds", async () => {
    mocks.verifyProcessedRefund.mockResolvedValue(verifiedRefund({ refundAmount: 7_000, amountRefunded: 10_000, refundStatus: "full" }));

    const response = await POST(webhookRequest(refundEvent({ refundAmount: 7_000, amountRefunded: 10_000, refundStatus: "full" })));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ received: true });
    expect(mocks.reconcileRazorpayRefund).toHaveBeenCalledWith(expect.objectContaining({
      paymentId: storedPayment.id,
      providerRefundId: "rfnd_refund_test",
      refundAmount: 7_000,
      cumulativeRefundAmount: 10_000,
      providerEventId: "evt_refund_test",
      payloadHash: "payload-hash",
    }));
  });

  it("accepts a delayed partial-refund webhook when the provider cumulative total has advanced", async () => {
    mocks.verifyProcessedRefund.mockResolvedValue(verifiedRefund({ refundAmount: 3_000, amountRefunded: 7_000, refundStatus: "partial" }));

    const response = await POST(webhookRequest(refundEvent({ refundAmount: 3_000, amountRefunded: 3_000, refundStatus: "partial" })));

    expect(response.status).toBe(200);
    expect(mocks.reconcileRazorpayRefund).toHaveBeenCalledWith(expect.objectContaining({
      refundAmount: 3_000,
      cumulativeRefundAmount: 7_000,
    }));
  });

  it("records a provider-verified failed refund without changing ranking", async () => {
    mocks.verifyProcessedRefund.mockResolvedValue(verifiedRefund({ status: "failed", amountRefunded: 0, refundStatus: "partial" }));
    const event = refundEvent({ amountRefunded: 0 });
    event.event = "refund.failed";
    const payload = event.payload as { refund: { entity: Record<string, unknown> } };
    payload.refund.entity.status = "failed";

    const response = await POST(webhookRequest(event, "evt_refund_failed"));

    expect(response.status).toBe(200);
    expect(mocks.reconcileRazorpayFailedRefund).toHaveBeenCalledWith({
      paymentId: storedPayment.id,
      providerOrderId: storedPayment.providerOrderId,
      providerPaymentId: storedPayment.providerPaymentId,
      providerRefundId: "rfnd_refund_test",
      refundAmount: 3_000,
      currency: "INR",
      requestReference: "RFR-REFUND-TEST",
      providerEventId: "evt_refund_failed",
      payloadHash: "payload-hash",
    });
    expect(mocks.reconcileRazorpayRefund).not.toHaveBeenCalled();
  });

  it("rejects a signed event when the refetched refund amount does not match the webhook", async () => {
    mocks.verifyProcessedRefund.mockResolvedValue(verifiedRefund({ refundAmount: 2_999 }));

    const response = await POST(webhookRequest(refundEvent({ refundAmount: 3_000 })));

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: "Request failed." });
    expect(mocks.reconcileRazorpayRefund).not.toHaveBeenCalled();
    expect(mocks.markRazorpayPaymentAttention).toHaveBeenCalledWith(expect.objectContaining({
      paymentId: storedPayment.id,
      reason: "refund_verification_mismatch",
    }));
  });

  it("rejects a signed event when the refetched refund belongs to another payment", async () => {
    mocks.verifyProcessedRefund.mockResolvedValue(verifiedRefund({ paymentId: "pay_different" }));

    const response = await POST(webhookRequest(refundEvent()));

    expect(response.status).toBe(500);
    expect(mocks.reconcileRazorpayRefund).not.toHaveBeenCalled();
    expect(mocks.markRazorpayPaymentAttention).toHaveBeenCalledWith(expect.objectContaining({
      paymentId: storedPayment.id,
      reason: "refund_verification_mismatch",
    }));
  });

  it("rejects inconsistent provider aggregates instead of acknowledging them as partial", async () => {
    mocks.verifyProcessedRefund.mockResolvedValue(verifiedRefund({ amountRefunded: 10_000, refundStatus: "partial" }));

    const response = await POST(webhookRequest(refundEvent({ amountRefunded: 10_000, refundStatus: "partial" })));

    expect(response.status).toBe(500);
    expect(mocks.reconcileRazorpayRefund).not.toHaveBeenCalled();
  });

  it("rejects refund and stored-payment identifier mismatches before provider reconciliation", async () => {
    const response = await POST(webhookRequest(refundEvent({ refundPaymentId: "pay_different" })));

    expect(response.status).toBe(200);
    expect(mocks.verifyProcessedRefund).not.toHaveBeenCalled();
    expect(mocks.reconcileRazorpayRefund).not.toHaveBeenCalled();
    expect(mocks.markRazorpayPaymentAttention).toHaveBeenCalledWith(expect.objectContaining({
      paymentId: storedPayment.id,
      reason: "webhook_refund_details_invalid",
    }));
  });

  it("flags a signed capture when Razorpay refetch returns a mismatched amount", async () => {
    mocks.fetchPayment.mockResolvedValue({
      id: storedPayment.providerPaymentId,
      orderId: storedPayment.providerOrderId,
      amount: storedPayment.amount - 1,
      currency: storedPayment.currency,
      status: "captured",
      captured: true,
      amountRefunded: 0,
      refundStatus: null,
      errorCode: null,
      errorDescription: null,
    });

    const response = await POST(webhookRequest({
      event: "payment.captured",
      payload: { payment: { entity: { id: storedPayment.providerPaymentId, order_id: storedPayment.providerOrderId } } },
    }, "evt_capture_mismatch"));

    expect(response.status).toBe(200);
    expect(mocks.fulfillRazorpayCapturedPayment).not.toHaveBeenCalled();
    expect(mocks.markRazorpayPaymentAttention).toHaveBeenCalledWith(expect.objectContaining({
      paymentId: storedPayment.id,
      reason: "provider_amount_mismatch",
    }));
  });

  it("preserves verified payment capture fulfillment", async () => {
    mocks.fetchPayment.mockResolvedValue({
      id: storedPayment.providerPaymentId,
      orderId: storedPayment.providerOrderId,
      amount: storedPayment.amount,
      currency: storedPayment.currency,
      status: "captured",
      captured: true,
      amountRefunded: 0,
      refundStatus: null,
      errorCode: null,
      errorDescription: null,
    });

    const response = await POST(webhookRequest({
      event: "payment.captured",
      payload: { payment: { entity: { id: storedPayment.providerPaymentId, order_id: storedPayment.providerOrderId } } },
    }, "evt_capture_test"));

    expect(response.status).toBe(200);
    expect(mocks.fulfillRazorpayCapturedPayment).toHaveBeenCalledWith({
      paymentId: storedPayment.id,
      providerOrderId: storedPayment.providerOrderId,
      providerPaymentId: storedPayment.providerPaymentId,
      amount: storedPayment.amount,
      currency: storedPayment.currency,
      providerEventId: "evt_capture_test",
      eventType: "payment.captured",
      payloadHash: "payload-hash",
    });
  });
});

describe("Razorpay refund provider verification", () => {
  beforeEach(() => {
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_key");
    vi.stubEnv("RAZORPAY_KEY_SECRET", "test-secret");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("refetches the refund and its correlated payment from Razorpay", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({
        id: "rfnd_provider_test",
        payment_id: "pay_provider_test",
        amount: 4_000,
        currency: "INR",
        status: "processed",
      }))
      .mockResolvedValueOnce(Response.json({
        id: "pay_provider_test",
        order_id: "order_provider_test",
        amount: 10_000,
        currency: "INR",
        amount_refunded: 10_000,
        refund_status: "full",
      }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(razorpayProvider.verifyProcessedRefund("rfnd_provider_test")).resolves.toEqual({
      id: "rfnd_provider_test",
      paymentId: "pay_provider_test",
      amount: 4_000,
      currency: "INR",
      status: "processed",
      receipt: null,
      payment: {
        id: "pay_provider_test",
        orderId: "order_provider_test",
        amount: 10_000,
        currency: "INR",
        amountRefunded: 10_000,
        refundStatus: "full",
      },
    });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "https://api.razorpay.com/v1/refunds/rfnd_provider_test",
      "https://api.razorpay.com/v1/payments/pay_provider_test",
    ]);
  });

  it("fails closed if Razorpay returns a different refund identifier", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
      id: "rfnd_different",
      payment_id: "pay_provider_test",
      amount: 4_000,
      currency: "INR",
      status: "processed",
    })));

    await expect(razorpayProvider.verifyProcessedRefund("rfnd_provider_test")).rejects.toThrow(/different refund identifier/i);
  });

  it("uses the durable request reference as both refund receipt and idempotency header", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ id: "rfnd_provider_test", status: "pending" }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(razorpayProvider.requestRefund("pay_provider_test", 4_000, {
      idempotencyKey: "RFR-PROVIDER-TEST",
      receipt: "RFR-PROVIDER-TEST",
      notes: { internal_payment_id: "payment-test" },
    })).resolves.toEqual({ id: "rfnd_provider_test", status: "pending" });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(new Headers(init.headers).get("x-refund-idempotency")).toBe("RFR-PROVIDER-TEST");
    expect(JSON.parse(String(init.body))).toMatchObject({
      amount: 4_000,
      receipt: "RFR-PROVIDER-TEST",
      notes: { internal_payment_id: "payment-test" },
      speed: "normal",
    });
  });
});
