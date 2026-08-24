import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { getRazorpayServerConfig } from "@/lib/payments/env";
import type {
  CreateOrderInput,
  PaymentProvider,
  ProviderOrder,
  ProviderOrderDetails,
  ProviderPayment,
  VerifiedPayment,
  VerifiedRefund,
} from "@/lib/payments/provider";
import { PaymentProviderRequestError } from "@/lib/payments/provider";
import { getRazorpayWebhookSecret } from "@/lib/payments/env";

function credentials() {
  const { keyId, keySecret } = getRazorpayServerConfig({ requireApiSecret: true });
  return { keyId, keySecret, authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}` };
}

async function razorpayRequest(path: string, init: RequestInit): Promise<Record<string, unknown>> {
  const { authorization } = credentials();
  let response: Response;
  try {
    response = await fetch(`https://api.razorpay.com/v1${path}`, {
      ...init,
      headers: { Authorization: authorization, "Content-Type": "application/json", ...(init.headers || {}) },
      cache: "no-store",
      signal: AbortSignal.timeout(2_000),
    });
  } catch {
    throw new PaymentProviderRequestError("Payment provider request did not complete.", true);
  }
  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) throw new PaymentProviderRequestError(
    `Payment provider rejected the request (${response.status}).`,
    response.status >= 500 || [408, 409, 429].includes(response.status),
    response.status,
  );
  return payload;
}

function requiredString(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) throw new Error(`Payment provider returned an invalid ${field}.`);
  return value;
}

function safeAmount(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new Error(`Payment provider returned an invalid ${field}.`);
  }
  return value;
}

function nullableString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function parsePayment(payload: Record<string, unknown>): ProviderPayment {
  const status = nullableString(payload.status) || (payload.captured === true ? "captured" : "unknown");
  return {
    id: requiredString(payload.id, "payment identifier"),
    orderId: requiredString(payload.order_id, "payment order identifier"),
    amount: safeAmount(payload.amount, "payment amount"),
    currency: requiredString(payload.currency, "payment currency"),
    status,
    captured: payload.captured === true && status === "captured",
    amountRefunded: safeAmount(payload.amount_refunded ?? 0, "refunded payment amount"),
    refundStatus: nullableString(payload.refund_status),
    errorCode: nullableString(payload.error_code),
    errorDescription: nullableString(payload.error_description),
  };
}

function parseOrder(payload: Record<string, unknown>): ProviderOrderDetails {
  return {
    id: requiredString(payload.id, "order identifier"),
    amount: safeAmount(payload.amount, "order amount"),
    amountPaid: safeAmount(payload.amount_paid, "paid order amount"),
    amountDue: safeAmount(payload.amount_due, "due order amount"),
    currency: requiredString(payload.currency, "order currency"),
    receipt: requiredString(payload.receipt, "order receipt"),
    status: requiredString(payload.status, "order status"),
  };
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function signaturesMatch(expected: string, received: string): boolean {
  if (!/^[a-f0-9]{64}$/i.test(received)) return false;
  const left = Buffer.from(expected, "hex");
  const right = Buffer.from(received, "hex");
  return left.length === right.length && timingSafeEqual(left, right);
}

export const razorpayProvider: PaymentProvider = {
  name: "razorpay",
  async createOrder(input: CreateOrderInput): Promise<ProviderOrder> {
    const payload = await razorpayRequest("/orders", {
      method: "POST",
      body: JSON.stringify({ amount: input.amount, currency: input.currency, receipt: input.receipt, notes: input.notes }),
    });
    try {
      return {
        id: requiredString(payload.id, "order identifier"),
        amount: safeAmount(payload.amount, "order amount"),
        currency: requiredString(payload.currency, "order currency"),
        publicKey: credentials().keyId,
      };
    } catch {
      throw new PaymentProviderRequestError("Payment provider returned an invalid order response.", true, 200);
    }
  },
  async fetchOrder(orderId: string): Promise<ProviderOrderDetails> {
    const payload = await razorpayRequest(`/orders/${encodeURIComponent(orderId)}`, { method: "GET" });
    return parseOrder(payload);
  },
  async fetchOrdersByReceipt(receipt: string): Promise<ProviderOrderDetails[]> {
    const query = new URLSearchParams({ receipt, count: "2" });
    const payload = await razorpayRequest(`/orders?${query.toString()}`, { method: "GET" });
    if (!Array.isArray(payload.items)) throw new Error("Payment provider returned an invalid order list.");
    return payload.items.slice(0, 2).map((item) => parseOrder(object(item)));
  },
  async fetchPayment(paymentId: string): Promise<ProviderPayment> {
    return parsePayment(await razorpayRequest(`/payments/${encodeURIComponent(paymentId)}`, { method: "GET" }));
  },
  async fetchOrderPayments(orderId: string): Promise<ProviderPayment[]> {
    const payload = await razorpayRequest(`/orders/${encodeURIComponent(orderId)}/payments`, { method: "GET" });
    if (!Array.isArray(payload.items)) throw new Error("Payment provider returned an invalid order payment list.");
    return payload.items.slice(0, 20).map((item) => parsePayment(object(item)));
  },
  verifyCheckoutSignature(orderId: string, paymentId: string, signature: string): boolean {
    const { keySecret } = credentials();
    const expected = createHmac("sha256", keySecret).update(`${orderId}|${paymentId}`).digest("hex");
    return signaturesMatch(expected, signature);
  },
  verifyWebhook(rawBody: string, signature: string | null): boolean {
    if (!signature) return false;
    const expected = createHmac("sha256", getRazorpayWebhookSecret()).update(rawBody).digest("hex");
    return signaturesMatch(expected, signature);
  },
  async verifyCapturedPayment(paymentId: string): Promise<VerifiedPayment> {
    const payment = await this.fetchPayment(paymentId);
    return {
      id: payment.id, orderId: payment.orderId, amount: payment.amount, currency: payment.currency, captured: payment.captured,
    };
  },
  async verifyProcessedRefund(refundId: string, expectedPaymentId?: string): Promise<VerifiedRefund> {
    const [refund, expectedPayment] = await Promise.all([
      razorpayRequest(`/refunds/${encodeURIComponent(refundId)}`, { method: "GET" }),
      expectedPaymentId ? this.fetchPayment(expectedPaymentId) : Promise.resolve(null),
    ]);
    const fetchedRefundId = requiredString(refund.id, "refund identifier");
    const paymentId = requiredString(refund.payment_id, "refund payment identifier");
    if (fetchedRefundId !== refundId) throw new Error("Payment provider returned a different refund identifier.");

    const payment = expectedPayment || await this.fetchPayment(paymentId);
    return {
      id: fetchedRefundId,
      paymentId,
      amount: safeAmount(refund.amount, "refund amount"),
      currency: requiredString(refund.currency, "refund currency"),
      status: requiredString(refund.status, "refund status"),
      receipt: nullableString(refund.receipt),
      payment: {
        id: payment.id,
        orderId: payment.orderId,
        amount: payment.amount,
        currency: payment.currency,
        amountRefunded: payment.amountRefunded,
        refundStatus: payment.refundStatus,
      },
    };
  },
  async requestRefund(paymentId, amount, input) {
    const payload = await razorpayRequest(`/payments/${encodeURIComponent(paymentId)}/refund`, {
      method: "POST",
      headers: { "X-Refund-Idempotency": input.idempotencyKey },
      body: JSON.stringify({ amount, notes: input.notes, receipt: input.receipt, speed: "normal" }),
    });
    try {
      return { id: requiredString(payload.id, "refund identifier"), status: requiredString(payload.status, "refund status") };
    } catch {
      throw new PaymentProviderRequestError("Payment provider returned an invalid refund response.", true, 200);
    }
  },
};
