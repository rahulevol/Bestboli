import { beforeEach, describe, expect, it, vi } from "vitest";
import { PaymentProviderRequestError } from "@/lib/payments/provider";

const mocks = vi.hoisted(() => ({
  claim: vi.fn(),
  getPayment: vi.fn(),
  requestRefund: vi.fn(),
  update: vi.fn(),
  log: vi.fn(),
}));

vi.mock("@/lib/admin-auth", () => ({ getAdminMutationIdentity: () => "admin:test" }));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: () => Promise.resolve(null) }));
vi.mock("@/lib/logger", () => ({ log: mocks.log, reportError: vi.fn() }));
vi.mock("@/lib/payments", () => ({
  getPaymentProvider: () => ({ requestRefund: mocks.requestRefund }),
}));
vi.mock("@/lib/payments/store", () => ({
  claimRazorpayRefundRequest: mocks.claim,
  getPaymentById: mocks.getPayment,
  updateRazorpayRefundRequest: mocks.update,
}));

import { POST } from "@/app/api/admin/payments/[id]/refund/route";

const payment = {
  id: "f28af815-bcd6-4f02-a64e-742c258bdbee",
  provider: "razorpay",
  providerPaymentId: "pay_admin_refund",
  status: "captured",
  amount: 10_000,
  refundAmount: 2_000,
};

function request(): Request {
  return new Request(`https://bestboli.test/api/admin/payments/${payment.id}/refund`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  });
}

function params() {
  return { params: Promise.resolve({ id: payment.id }) };
}

function claim(overrides: Record<string, unknown> = {}) {
  return {
    duplicate: false,
    request_id: "895340ae-17f7-436a-bbfe-a2422f3653f7",
    request_reference: "REF-ADMIN01",
    requested_amount: 8_000,
    provider_refund_id: null,
    status: "claimed",
    ...overrides,
  };
}

describe("admin Razorpay refund orchestration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getPayment.mockResolvedValue(payment);
    mocks.claim.mockResolvedValue(claim());
    mocks.requestRefund.mockResolvedValue({ id: "rfnd_admin01", status: "pending" });
    mocks.update.mockResolvedValue({ status: "pending" });
  });

  it("claims first, calls Razorpay once, and durably attaches the refund id", async () => {
    const response = await POST(request(), params());

    expect(response.status).toBe(200);
    expect(mocks.claim).toHaveBeenCalledWith({ paymentId: payment.id, requestedAmount: 8_000, reason: "Administrator requested by admin:test" });
    expect(mocks.requestRefund).toHaveBeenCalledWith(payment.providerPaymentId, 8_000, {
      idempotencyKey: "REF-ADMIN01",
      receipt: "REF-ADMIN01",
      notes: {
        internal_payment_id: payment.id,
        refund_request: "REF-ADMIN01",
        reason: "administrator_requested",
      },
    });
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({
      requestId: "895340ae-17f7-436a-bbfe-a2422f3653f7",
      providerRefundId: "rfnd_admin01",
      status: "pending",
    }));
  });

  it("does not call Razorpay again for a duplicate active claim", async () => {
    mocks.claim.mockResolvedValue(claim({ duplicate: true, provider_refund_id: "rfnd_existing", status: "pending" }));

    const response = await POST(request(), params());

    expect(response.status).toBe(202);
    expect(mocks.requestRefund).not.toHaveBeenCalled();
    await expect(response.json()).resolves.toMatchObject({ duplicate: true, providerRefundId: "rfnd_existing" });
  });

  it("safely resumes an ambiguous claim with the same provider idempotency key", async () => {
    mocks.claim.mockResolvedValue(claim({ duplicate: true, provider_refund_id: null, status: "ambiguous" }));

    const response = await POST(request(), params());

    expect(response.status).toBe(200);
    expect(mocks.requestRefund).toHaveBeenCalledTimes(1);
    expect(mocks.requestRefund).toHaveBeenCalledWith(payment.providerPaymentId, 8_000, expect.objectContaining({
      idempotencyKey: "REF-ADMIN01",
      receipt: "REF-ADMIN01",
    }));
  });

  it("marks an uncertain provider response ambiguous so retries cannot duplicate it", async () => {
    mocks.requestRefund.mockRejectedValue(new PaymentProviderRequestError("timeout", true));

    const response = await POST(request(), params());

    expect(response.status).toBe(500);
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({
      status: "ambiguous",
      errorMessage: expect.stringContaining("do not retry automatically"),
    }));
  });

  it("marks a definitive Razorpay rejection failed", async () => {
    mocks.requestRefund.mockRejectedValue(new PaymentProviderRequestError("bad request", false, 400));

    const response = await POST(request(), params());

    expect(response.status).toBe(500);
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({
      status: "failed",
      errorMessage: "Razorpay rejected the refund request.",
    }));
  });

  it("retains an accepted provider refund id when the first database attachment fails", async () => {
    mocks.update
      .mockRejectedValueOnce(new Error("database unavailable"))
      .mockResolvedValueOnce({ status: "ambiguous" });

    const response = await POST(request(), params());

    expect(response.status).toBe(500);
    expect(mocks.requestRefund).toHaveBeenCalledTimes(1);
    expect(mocks.update).toHaveBeenNthCalledWith(2, expect.objectContaining({
      providerRefundId: "rfnd_admin01",
      status: "ambiguous",
      errorMessage: expect.stringContaining("accepted the refund"),
    }));
  });
});
