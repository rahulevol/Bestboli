import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getListingById: vi.fn(),
  getListingStats: vi.fn(),
  getPaymentById: vi.fn(),
  getPendingBidById: vi.fn(),
  log: vi.fn(),
  reconcilePendingPayment: vi.fn(),
}));

vi.mock("@/lib/logger", () => ({ log: mocks.log, reportError: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: () => Promise.resolve(null) }));
vi.mock("@/lib/data/public-repository", () => ({
  getListingById: mocks.getListingById,
  getListingStats: mocks.getListingStats,
}));
vi.mock("@/lib/payments/store", () => ({ getPaymentById: mocks.getPaymentById }));
vi.mock("@/lib/payments/service", () => ({ reconcilePendingPayment: mocks.reconcilePendingPayment }));
vi.mock("@/lib/marketplace/submissions", () => ({ getPendingBidById: mocks.getPendingBidById }));

import { GET } from "@/app/api/payments/[id]/status/route";

const paymentId = "0e8948d5-248e-437c-9466-705b34f4e7e9";
const pendingPayment = {
  id: paymentId,
  listingId: "74e36909-9e1c-43ce-a6c1-20b5ae26807b",
  provider: "razorpay",
  providerOrderId: "order_status_secret",
  providerPaymentId: "pay_status_secret",
  currency: "INR",
  amount: 25_000,
  targetTotal: 75_000,
  status: "pending",
  providerStatus: "created",
  failureReason: null,
  createdAt: "2026-08-24T00:00:00.000Z",
  capturedAt: null,
  pendingBidId: "f68fc604-82aa-4876-87b3-a74297912d26",
  internalReference: "BID-STATUS-SECRET",
  updatedAt: "2026-08-24T00:00:00.000Z",
  rawMetadata: { provider_payload: "must-not-leak" },
  refundAmount: 0,
  needsAttention: true,
  attentionReason: "operator-only-attention-reason",
  expiresAt: "2026-08-24T00:30:00.000Z",
};

function request(): Request {
  return new Request(`https://bestboli.test/api/payments/${paymentId}/status`);
}

function context() {
  return { params: Promise.resolve({ id: paymentId }) };
}

describe("public payment status route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getPaymentById.mockResolvedValue(pendingPayment);
    mocks.reconcilePendingPayment.mockResolvedValue(null);
    mocks.getPendingBidById.mockResolvedValue(null);
  });

  it("maps a retryable provider failure to customer-facing failed state without leaking ledger details", async () => {
    mocks.getPaymentById.mockResolvedValue({
      ...pendingPayment,
      providerStatus: "failed",
      failureReason: "upi_pin_attempts_exceeded",
    });

    const response = await GET(request(), context());
    const payload = await response.json();
    const serialized = JSON.stringify(payload);

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(payload).toMatchObject({
      id: paymentId,
      status: "failed",
      amount: pendingPayment.amount,
      currency: "INR",
      needsAttention: true,
    });
    for (const privateValue of [
      pendingPayment.providerOrderId,
      pendingPayment.providerPaymentId,
      pendingPayment.internalReference,
      "upi_pin_attempts_exceeded",
      "must-not-leak",
      pendingPayment.attentionReason,
    ]) {
      expect(serialized).not.toContain(privateValue);
    }
  });

  it("returns the stored safe state when provider reconciliation is temporarily unavailable", async () => {
    mocks.getPaymentById.mockResolvedValue({ ...pendingPayment, needsAttention: false, attentionReason: null });
    mocks.reconcilePendingPayment.mockRejectedValue(new Error("Razorpay Basic secret-internal-timeout"));

    const response = await GET(request(), context());
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload).toMatchObject({
      id: paymentId,
      status: "pending",
      amount: pendingPayment.amount,
      needsAttention: false,
    });
    expect(JSON.stringify(payload)).not.toContain("secret-internal-timeout");
    expect(mocks.log).toHaveBeenCalledWith("warn", "payment_status_reconciliation_failed", {
      paymentId,
      reason: "Razorpay Basic secret-internal-timeout",
    });
  });
});
