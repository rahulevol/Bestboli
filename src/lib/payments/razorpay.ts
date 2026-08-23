import type { CreateOrderInput, PaymentProvider, ProviderOrder, VerifiedPayment } from "@/lib/payments/provider";

function credentials() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) throw new Error("Razorpay is not configured.");
  return { keyId, keySecret, authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}` };
}

async function razorpayRequest(path: string, init: RequestInit): Promise<Record<string, unknown>> {
  const { authorization } = credentials();
  const response = await fetch(`https://api.razorpay.com/v1${path}`, {
    ...init,
    headers: { Authorization: authorization, "Content-Type": "application/json", ...(init.headers || {}) },
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) throw new Error(`Payment provider rejected the request (${response.status}).`);
  return payload;
}

export const razorpayProvider: PaymentProvider = {
  name: "razorpay",
  async createOrder(input: CreateOrderInput): Promise<ProviderOrder> {
    const payload = await razorpayRequest("/orders", {
      method: "POST",
      body: JSON.stringify({ amount: input.amount, currency: input.currency, receipt: input.receipt, notes: input.notes }),
    });
    return { id: String(payload.id), amount: Number(payload.amount), currency: String(payload.currency), publicKey: credentials().keyId };
  },
  async verifyCapturedPayment(paymentId: string): Promise<VerifiedPayment> {
    const payload = await razorpayRequest(`/payments/${encodeURIComponent(paymentId)}`, { method: "GET" });
    return {
      id: String(payload.id), orderId: String(payload.order_id), amount: Number(payload.amount), currency: String(payload.currency),
      captured: payload.captured === true && payload.status === "captured",
    };
  },
  async requestRefund(paymentId, amount, notes) {
    const payload = await razorpayRequest(`/payments/${encodeURIComponent(paymentId)}/refund`, { method: "POST", body: JSON.stringify({ amount, notes, speed: "normal" }) });
    return { id: String(payload.id), status: String(payload.status) };
  },
};
