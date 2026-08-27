import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getPaymentByOrderId: vi.fn(),
  log: vi.fn(),
  markAttention: vi.fn(),
  reconcileCapture: vi.fn(),
  reconcileRefund: vi.fn(),
  recordEvent: vi.fn(),
  verifyWebhook: vi.fn(),
}));

vi.mock("@/lib/logger", () => ({ log: mocks.log, reportError: vi.fn() }));
vi.mock("@/lib/payments", () => ({
  getPaymentProvider: () => ({ verifyWebhook: mocks.verifyWebhook }),
}));
vi.mock("@/lib/payments/service", () => ({
  reconcileCapturedProviderPayment: mocks.reconcileCapture,
  reconcileProcessedRefund: mocks.reconcileRefund,
}));
vi.mock("@/lib/payments/store", () => ({
  getPaymentByOrderId: mocks.getPaymentByOrderId,
  markRazorpayPaymentAttention: mocks.markAttention,
  recordRazorpayPaymentEvent: mocks.recordEvent,
}));
vi.mock("@/lib/payments/webhook", () => ({ webhookPayloadHash: () => "payload-hash" }));

import { POST } from "@/app/api/webhooks/razorpay/route";

const storedPayment = {
  id: "7fc7ba4c-cb3f-421e-a2a0-e436f5c05975",
  providerOrderId: "order_webhook_test",
  providerPaymentId: null,
};

const capturedEvent = {
  event: "payment.captured",
  payload: {
    payment: {
      entity: {
        id: "pay_webhook_test",
        order_id: storedPayment.providerOrderId,
        amount: 50_000,
        currency: "INR",
        status: "captured",
      },
    },
  },
};

const authorizedEvent = {
  event: "payment.authorized",
  payload: {
    payment: {
      entity: {
        id: "pay_webhook_test",
        order_id: storedPayment.providerOrderId,
        amount: 50_000,
        currency: "INR",
        status: "authorized",
      },
    },
  },
};

function request(event = capturedEvent, eventId = "evt_webhook_test"): Request {
  return new Request("https://bestboli.test/api/webhooks/razorpay", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-razorpay-event-id": eventId,
      "x-razorpay-signature": "test-signature",
    },
    body: JSON.stringify(event),
  });
}

describe("Razorpay webhook route security and idempotency", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyWebhook.mockReturnValue(true);
    mocks.recordEvent.mockResolvedValue({
      duplicate: false,
      processing_status: "received",
      needs_attention: false,
    });
    mocks.getPaymentByOrderId.mockResolvedValue(storedPayment);
    mocks.reconcileCapture.mockResolvedValue({
      captured: true,
      providerStatus: "captured",
      needsAttention: false,
      fulfillment: { duplicate: false },
    });
  });

  it("rejects an invalid signature without parsing into the durable event path", async () => {
    mocks.verifyWebhook.mockReturnValue(false);

    const response = await POST(request());

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: "Invalid signature." });
    expect(mocks.recordEvent).not.toHaveBeenCalled();
    expect(mocks.getPaymentByOrderId).not.toHaveBeenCalled();
    expect(mocks.reconcileCapture).not.toHaveBeenCalled();
  });

  it("rejects a signed malformed JSON payload without entering the durable event path", async () => {
    const malformedRequest = new Request("https://bestboli.test/api/webhooks/razorpay", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-razorpay-event-id": "evt_malformed_json",
        "x-razorpay-signature": "test-signature",
      },
      body: "{not-json",
    });

    const response = await POST(malformedRequest);

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: "Invalid JSON payload." });
    expect(mocks.recordEvent).not.toHaveBeenCalled();
    expect(mocks.getPaymentByOrderId).not.toHaveBeenCalled();
    expect(mocks.reconcileCapture).not.toHaveBeenCalled();
  });

  it("acknowledges a signed unknown order as needs-attention without provider fulfillment", async () => {
    mocks.recordEvent.mockResolvedValue({
      duplicate: false,
      processing_status: "needs_attention",
      needs_attention: true,
      reason: "unknown_provider_order",
    });

    const response = await POST(request());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      received: true,
      duplicate: false,
      needsAttention: true,
    });
    expect(mocks.getPaymentByOrderId).not.toHaveBeenCalled();
    expect(mocks.reconcileCapture).not.toHaveBeenCalled();
  });

  it("processes an identical captured event only on the first delivery", async () => {
    mocks.recordEvent
      .mockResolvedValueOnce({ duplicate: false, processing_status: "received", needs_attention: false })
      .mockResolvedValueOnce({ duplicate: true, processing_status: "processed", needs_attention: false });

    const first = await POST(request());
    const replay = await POST(request());

    expect(first.status).toBe(200);
    expect(replay.status).toBe(200);
    await expect(replay.json()).resolves.toEqual({
      received: true,
      duplicate: true,
      needsAttention: false,
    });
    expect(mocks.getPaymentByOrderId).toHaveBeenCalledTimes(1);
    expect(mocks.reconcileCapture).toHaveBeenCalledTimes(1);
    expect(mocks.reconcileCapture).toHaveBeenCalledWith(expect.objectContaining({
      providerOrderId: storedPayment.providerOrderId,
      providerPaymentId: "pay_webhook_test",
      providerEventId: "evt_webhook_test",
      eventType: "payment.captured",
    }));
  });

  it("rechecks provider state for a fresh authorized event already durably processed", async () => {
    mocks.recordEvent
      .mockResolvedValueOnce({ duplicate: false, processing_status: "processed", needs_attention: false })
      .mockResolvedValueOnce({ duplicate: false, processing_status: "received", needs_attention: false });

    const response = await POST(request(authorizedEvent, "evt_authorized_test"));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ received: true });
    expect(mocks.getPaymentByOrderId).toHaveBeenCalledWith(storedPayment.providerOrderId);
    expect(mocks.recordEvent).toHaveBeenNthCalledWith(2, expect.objectContaining({
      providerEventId: "reconcile:evt_authorized_test",
      eventType: "reconciliation.captured",
      providerOrderId: storedPayment.providerOrderId,
      providerPaymentId: "pay_webhook_test",
      providerStatus: "authorized",
    }));
    expect(mocks.reconcileCapture).toHaveBeenCalledWith(expect.objectContaining({
      providerOrderId: storedPayment.providerOrderId,
      providerPaymentId: "pay_webhook_test",
      providerEventId: "reconcile:evt_authorized_test",
      eventType: "reconciliation.captured",
    }));
  });

  it("acknowledges a duplicate processed authorized event without another provider recheck", async () => {
    mocks.recordEvent.mockResolvedValue({ duplicate: true, processing_status: "processed", needs_attention: false });

    const response = await POST(request(authorizedEvent, "evt_authorized_duplicate"));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ received: true, duplicate: true, needsAttention: false });
    expect(mocks.getPaymentByOrderId).not.toHaveBeenCalled();
    expect(mocks.reconcileCapture).not.toHaveBeenCalled();
    expect(mocks.recordEvent).toHaveBeenCalledTimes(1);
  });

  it("acknowledges an ignored authorized event without a provider recheck", async () => {
    mocks.recordEvent.mockResolvedValue({ duplicate: false, processing_status: "ignored", needs_attention: false });

    const response = await POST(request(authorizedEvent, "evt_authorized_ignored"));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ received: true, duplicate: false, needsAttention: false });
    expect(mocks.getPaymentByOrderId).not.toHaveBeenCalled();
    expect(mocks.reconcileCapture).not.toHaveBeenCalled();
    expect(mocks.recordEvent).toHaveBeenCalledTimes(1);
  });
});
