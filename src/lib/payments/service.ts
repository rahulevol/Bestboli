import "server-only";
import { createHash } from "node:crypto";
import { getPaymentProvider } from "@/lib/payments";
import { getRazorpayPublicConfig } from "@/lib/payments/env";
import type { ProviderPayment } from "@/lib/payments/provider";
import { PaymentProviderRequestError } from "@/lib/payments/provider";
import {
  attachRazorpayOrder,
  createRazorpayPaymentAttempt,
  expireRazorpayPaymentAttempt,
  fulfillRazorpayCapturedPayment,
  getExpiredRazorpayPaymentAttempts,
  getPaymentById,
  getPaymentByOrderId,
  markRazorpayPaymentAttention,
  reconcileRazorpayFailedRefund,
  reconcileRazorpayRefund,
  recordRazorpayPaymentEvent,
  type RazorpayFulfillmentResult,
  type RazorpayPaymentAttempt,
  type StoredPayment,
} from "@/lib/payments/store";

const reconciliationCooldowns = new Map<string, number>();
const RECONCILIATION_COOLDOWN_MS = 15_000;
const RECONCILIATION_STALE_AGE_MS = 48 * 60 * 60 * 1_000;
const STALE_RECONCILIATION_COOLDOWN_MS = 5 * 60 * 1_000;

export interface PaymentOrderResponse {
  paymentId: string;
  orderId: string;
  keyId: string;
  currency: string;
  amount: number;
  statusUrl: string;
  isTest: boolean;
  isSimulated: boolean;
  internalReference: string;
}

export interface CapturedReconciliation {
  captured: boolean;
  providerStatus: string;
  needsAttention: boolean;
  fulfillment: RazorpayFulfillmentResult | null;
}

function sameCurrency(left: string, right: string): boolean {
  return left.toUpperCase() === right.toUpperCase();
}

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function normalizedProviderStatus(value: string): string | null {
  const status = value.toLowerCase();
  return ["created", "attempted", "authorized", "captured", "failed", "refunded"].includes(status) ? status : null;
}

function providerKey(providerName: "razorpay" | "test"): { keyId: string; isTest: boolean } {
  if (providerName === "test") return { keyId: "rzp_test_best_boli", isTest: true };
  const config = getRazorpayPublicConfig();
  return { keyId: config.publicKeyId, isTest: config.isTest };
}

function orderResponse(
  attempt: RazorpayPaymentAttempt,
  orderId: string,
  keyId: string,
  isTest: boolean,
  isSimulated: boolean,
): PaymentOrderResponse {
  return {
    paymentId: attempt.paymentId,
    orderId,
    keyId,
    currency: attempt.currency,
    amount: attempt.amount,
    statusUrl: `/bid/${encodeURIComponent(attempt.internalReference)}`,
    isTest,
    isSimulated,
    internalReference: attempt.internalReference,
  };
}

async function recoverProviderOrderByReceipt(
  attempt: RazorpayPaymentAttempt,
  provider: ReturnType<typeof getPaymentProvider>,
  publicConfig: { keyId: string; isTest: boolean },
): Promise<PaymentOrderResponse | null> {
  const matches = await provider.fetchOrdersByReceipt(attempt.internalReference);
  if (matches.length !== 1) return null;
  const order = matches[0];
  if (order.receipt !== attempt.internalReference
    || order.amount !== attempt.amount
    || !sameCurrency(order.currency, attempt.currency)) return null;
  const attached = await attachRazorpayOrder({
    paymentId: attempt.paymentId,
    providerOrderId: order.id,
    amount: order.amount,
    currency: order.currency.toUpperCase(),
    receipt: order.receipt,
  });
  if (String(attached.provider_order_id || "") !== order.id || attached.needs_attention === true) return null;
  return orderResponse(attempt, order.id, publicConfig.keyId, publicConfig.isTest, provider.name === "test");
}

function ensureProviderPaymentMatches(stored: StoredPayment, payment: ProviderPayment, expectedPaymentId: string): string | null {
  if (payment.id !== expectedPaymentId) return "provider_payment_id_mismatch";
  if (!stored.providerOrderId || payment.orderId !== stored.providerOrderId) return "provider_order_id_mismatch";
  if (payment.amount !== stored.amount) return "provider_amount_mismatch";
  if (!sameCurrency(payment.currency, stored.currency)) return "provider_currency_mismatch";
  if (stored.provider !== "razorpay") return "provider_mismatch";
  return null;
}

export async function createOrReusePaymentOrderForPendingBid(input: { pendingBidId: string; estimatedRank?: number | null }): Promise<PaymentOrderResponse> {
  const attempt = await createRazorpayPaymentAttempt(input.pendingBidId, input.estimatedRank);
  const provider = getPaymentProvider();
  const publicConfig = providerKey(provider.name);
  if (attempt.needsAttention) {
    if (!attempt.providerOrderId && ["order_creation_ambiguous", "order_attachment_failed"].includes(attempt.attentionReason || "")) {
      try {
        const recovered = await recoverProviderOrderByReceipt(attempt, provider, publicConfig);
        if (recovered) return recovered;
      } catch {
        // Keep the durable attention state; an operator or later retry can recover by receipt.
      }
    }
    throw new Error("This payment needs support reconciliation before another order can be created.");
  }
  if (attempt.providerOrderId) {
    return orderResponse(attempt, attempt.providerOrderId, publicConfig.keyId, publicConfig.isTest, provider.name === "test");
  }

  if (attempt.internalReference.length > 40) throw new Error("The internal payment reference is too long for Razorpay.");
  const notes: Record<string, string> = {
    internal_payment_id: attempt.paymentId,
    pending_bid_id: attempt.pendingBidId,
    internal_reference: attempt.internalReference,
    listing_id: attempt.listingId,
    listing_type: attempt.listingType,
  };
  let order;
  try {
    order = await provider.createOrder({
      amount: attempt.amount,
      currency: attempt.currency,
      receipt: attempt.internalReference,
      notes,
    });
  } catch (error) {
    if (error instanceof PaymentProviderRequestError) {
      try {
        const recovered = await recoverProviderOrderByReceipt(attempt, provider, publicConfig);
        if (recovered) return recovered;
      } catch {
        // The original provider result remains authoritative for error classification.
      }
      if (error.ambiguous) {
        await markRazorpayPaymentAttention({
          paymentId: attempt.paymentId,
          reason: "order_creation_ambiguous",
          details: { provider: provider.name, provider_status: error.status },
        });
        throw new Error("The provider response was uncertain. No retry was started; support reconciliation is required.");
      }
    }
    throw error;
  }
  if (order.amount !== attempt.amount || !sameCurrency(order.currency, attempt.currency)) {
    try {
      await attachRazorpayOrder({
        paymentId: attempt.paymentId,
        providerOrderId: order.id,
        amount: order.amount,
        currency: order.currency.toUpperCase(),
        receipt: attempt.internalReference,
      });
    } catch {
      await markRazorpayPaymentAttention({
        paymentId: attempt.paymentId,
        reason: "provider_order_mismatch",
        details: { provider_order_id: order.id },
      });
    }
    throw new Error("Payment provider returned an unexpected order amount or currency.");
  }
  let attached;
  try {
    attached = await attachRazorpayOrder({
      paymentId: attempt.paymentId,
      providerOrderId: order.id,
      amount: order.amount,
      currency: order.currency.toUpperCase(),
      receipt: attempt.internalReference,
    });
  } catch (error) {
    await markRazorpayPaymentAttention({
      paymentId: attempt.paymentId,
      reason: "order_attachment_failed",
      details: { provider_order_id: order.id },
    });
    throw error;
  }
  if (String(attached.provider_order_id || "") !== order.id) throw new Error("Payment order attachment could not be confirmed.");

  return orderResponse(attempt, order.id, order.publicKey, provider.name === "test" || publicConfig.isTest, provider.name === "test");
}

export async function reconcileCapturedProviderPayment(input: {
  stored?: StoredPayment;
  paymentId?: string;
  providerOrderId: string;
  providerPaymentId: string;
  providerEventId: string;
  eventType: "payment.captured" | "order.paid" | "checkout.verified" | "reconciliation.captured";
  payloadHash: string;
}): Promise<CapturedReconciliation> {
  const stored = input.stored
    || (input.paymentId ? await getPaymentById(input.paymentId) : await getPaymentByOrderId(input.providerOrderId));
  if (!stored) {
    await recordRazorpayPaymentEvent({
      providerEventId: input.providerEventId,
      eventType: input.eventType,
      payloadHash: input.payloadHash,
      providerOrderId: input.providerOrderId,
      providerPaymentId: input.providerPaymentId,
      providerStatus: null,
      errorMessage: "unknown_internal_order",
    });
    return { captured: false, providerStatus: "unknown", needsAttention: true, fulfillment: null };
  }
  const provider = getPaymentProvider();
  const verified = await provider.fetchPayment(input.providerPaymentId);
  const mismatch = ensureProviderPaymentMatches(stored, verified, input.providerPaymentId);
  if (mismatch) {
    await markRazorpayPaymentAttention({
      paymentId: stored.id,
      reason: mismatch,
      details: {
        provider_order_id: verified.orderId,
        provider_payment_id: verified.id,
        provider_status: verified.status,
      },
    });
    await recordRazorpayPaymentEvent({
      providerEventId: input.providerEventId,
      eventType: input.eventType,
      payloadHash: input.payloadHash,
      providerOrderId: input.providerOrderId,
      providerPaymentId: input.providerPaymentId,
      amount: verified.amount,
      currency: verified.currency,
      providerStatus: normalizedProviderStatus(verified.status),
      errorMessage: mismatch,
    });
    return { captured: false, providerStatus: verified.status, needsAttention: true, fulfillment: null };
  }
  if (!verified.captured || verified.status !== "captured") {
    const providerCaptureDisagrees = input.eventType === "payment.captured" || input.eventType === "order.paid";
    if (providerCaptureDisagrees) {
      await markRazorpayPaymentAttention({
        paymentId: stored.id,
        reason: "provider_capture_status_mismatch",
        details: { provider_payment_id: verified.id, provider_status: verified.status },
      });
    }
    await recordRazorpayPaymentEvent({
      providerEventId: input.providerEventId,
      eventType: input.eventType,
      payloadHash: input.payloadHash,
      providerOrderId: input.providerOrderId,
      providerPaymentId: input.providerPaymentId,
      amount: verified.amount,
      currency: verified.currency,
      providerStatus: normalizedProviderStatus(verified.status),
      errorMessage: verified.status === "failed" ? verified.errorDescription || verified.errorCode : null,
    });
    return { captured: false, providerStatus: verified.status, needsAttention: providerCaptureDisagrees, fulfillment: null };
  }
  const fulfillment = await fulfillRazorpayCapturedPayment({
    paymentId: stored.id,
    providerOrderId: verified.orderId,
    providerPaymentId: verified.id,
    amount: verified.amount,
    currency: verified.currency.toUpperCase(),
    providerEventId: input.providerEventId,
    eventType: input.eventType,
    payloadHash: input.payloadHash,
  });
  return {
    captured: true,
    providerStatus: verified.status,
    needsAttention: fulfillment.requires_refund === true,
    fulfillment,
  };
}

export async function verifyCheckoutPayment(input: {
  paymentId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}): Promise<CapturedReconciliation> {
  const stored = await getPaymentById(input.paymentId);
  if (!stored) throw new Error("Payment not found.");
  if (stored.provider !== "razorpay" || !stored.providerOrderId || stored.providerOrderId !== input.razorpayOrderId) {
    throw new Error("Payment order does not match the stored order.");
  }
  const provider = getPaymentProvider();
  if (provider.name !== "razorpay") throw new Error("Razorpay verification is not available.");
  if (!provider.verifyCheckoutSignature(stored.providerOrderId, input.razorpayPaymentId, input.razorpaySignature)) {
    throw new Error("Invalid payment signature.");
  }
  const eventId = `checkout:${stored.id}:${input.razorpayPaymentId}`;
  const payloadHash = hash(`${stored.id}|${stored.providerOrderId}|${input.razorpayPaymentId}`);
  await recordRazorpayPaymentEvent({
    providerEventId: eventId,
    eventType: "checkout.verified",
    payloadHash,
    providerOrderId: stored.providerOrderId,
    providerPaymentId: input.razorpayPaymentId,
    providerStatus: null,
  });
  return reconcileCapturedProviderPayment({
    stored,
    providerOrderId: stored.providerOrderId,
    providerPaymentId: input.razorpayPaymentId,
    providerEventId: eventId,
    eventType: "checkout.verified",
    payloadHash,
  });
}

export async function reconcilePendingPayment(stored: StoredPayment): Promise<CapturedReconciliation | null> {
  if (!["pending", "authorized"].includes(stored.status) || stored.provider !== "razorpay" || !stored.providerOrderId) return null;
  const created = Date.parse(stored.createdAt);
  if (!Number.isFinite(created)) return null;
  const age = Date.now() - created;
  const cooldown = age > RECONCILIATION_STALE_AGE_MS ? STALE_RECONCILIATION_COOLDOWN_MS : RECONCILIATION_COOLDOWN_MS;
  const lastAttempt = reconciliationCooldowns.get(stored.id) || 0;
  if (Date.now() - lastAttempt < cooldown) return null;
  reconciliationCooldowns.set(stored.id, Date.now());

  const provider = getPaymentProvider();
  if (provider.name !== "razorpay") return null;
  let candidate: ProviderPayment | null = null;
  let attempts: ProviderPayment[] = [];
  if (stored.providerPaymentId) {
    candidate = await provider.fetchPayment(stored.providerPaymentId);
    attempts = [candidate];
  } else {
    attempts = await provider.fetchOrderPayments(stored.providerOrderId);
    candidate = attempts.find((payment) => payment.captured && payment.amount === stored.amount && sameCurrency(payment.currency, stored.currency)) || null;
  }
  const attemptExpired = stored.expiresAt ? Date.parse(stored.expiresAt) <= Date.now() : false;
  if (attemptExpired && !candidate?.captured && stored.providerPaymentId) {
    attempts = await provider.fetchOrderPayments(stored.providerOrderId);
    candidate = attempts.find((payment) => payment.captured && payment.amount === stored.amount && sameCurrency(payment.currency, stored.currency)) || null;
  }
  if (!candidate) {
    if (attemptExpired) {
      const order = await provider.fetchOrder(stored.providerOrderId);
      const orderMatches = order.id === stored.providerOrderId
        && order.amount === stored.amount
        && sameCurrency(order.currency, stored.currency)
        && (!stored.internalReference || order.receipt === stored.internalReference);
      if (!orderMatches || order.status === "paid") {
        await markRazorpayPaymentAttention({
          paymentId: stored.id,
          reason: "expired_order_reconciliation_mismatch",
          details: { provider_order_id: stored.providerOrderId, provider_order_status: order.status },
        });
        return { captured: false, providerStatus: order.status, needsAttention: true, fulfillment: null };
      }
      const reconciledOrderStatus = order.status === "created" && attempts.length === 0
        ? "created_no_payments" as const
        : "attempted_no_captured_payments" as const;
      const providerEventId = `expiry:${stored.id}:${stored.providerOrderId}`;
      const payloadHash = hash(`${stored.id}|${stored.providerOrderId}|${reconciledOrderStatus}`);
      await expireRazorpayPaymentAttempt({ paymentId: stored.id, reconciledOrderStatus, providerEventId, payloadHash });
      return { captured: false, providerStatus: "expired", needsAttention: false, fulfillment: null };
    }
    if (age > RECONCILIATION_STALE_AGE_MS) {
      await markRazorpayPaymentAttention({
        paymentId: stored.id,
        reason: "stale_payment_unconfirmed",
        details: { provider_order_id: stored.providerOrderId },
      });
    }
    return null;
  }
  const eventId = `reconcile:${stored.id}:${candidate.id}`;
  const payloadHash = hash(`${stored.id}|${stored.providerOrderId}|${candidate.id}|${candidate.status}`);
  await recordRazorpayPaymentEvent({
    providerEventId: eventId,
    eventType: "reconciliation.captured",
    payloadHash,
    providerOrderId: stored.providerOrderId,
    providerPaymentId: candidate.id,
    amount: candidate.amount,
    currency: candidate.currency,
    providerStatus: normalizedProviderStatus(candidate.status),
  });
  return reconcileCapturedProviderPayment({
    stored,
    providerOrderId: stored.providerOrderId,
    providerPaymentId: candidate.id,
    providerEventId: eventId,
    eventType: "reconciliation.captured",
    payloadHash,
  });
}

export async function reconcileProcessedRefund(input: {
  stored: StoredPayment;
  refundId: string;
  providerEventId: string;
  payloadHash: string;
  webhookRefundAmount: number;
  webhookCumulativeAmount: number;
  webhookCurrency: string;
}): Promise<Record<string, unknown>> {
  if (!input.stored.providerOrderId || !input.stored.providerPaymentId || input.stored.provider !== "razorpay") {
    throw new Error("Refund payment identifiers do not match the stored payment.");
  }
  const provider = getPaymentProvider();
  const verified = await provider.verifyProcessedRefund(input.refundId, input.stored.providerPaymentId);
  const matches = verified.id === input.refundId
    && verified.paymentId === input.stored.providerPaymentId
    && verified.payment.id === input.stored.providerPaymentId
    && verified.payment.orderId === input.stored.providerOrderId
    && verified.amount === input.webhookRefundAmount
    && verified.payment.amountRefunded >= input.webhookCumulativeAmount
    && verified.payment.amount === input.stored.amount
    && sameCurrency(verified.currency, input.webhookCurrency)
    && sameCurrency(verified.currency, input.stored.currency)
    && sameCurrency(verified.payment.currency, input.stored.currency)
    && verified.status === "processed";
  const aggregateMatches = (verified.payment.refundStatus === "full" && verified.payment.amountRefunded === verified.payment.amount)
    || (verified.payment.refundStatus === "partial" && verified.payment.amountRefunded < verified.payment.amount);
  if (!matches || !aggregateMatches || verified.amount <= 0 || verified.payment.amountRefunded < verified.amount || verified.payment.amountRefunded > verified.payment.amount) {
    await markRazorpayPaymentAttention({
      paymentId: input.stored.id,
      reason: "refund_verification_mismatch",
      details: {
        provider_refund_id: input.refundId,
        provider_payment_id: verified.paymentId,
        provider_status: verified.status,
      },
    });
    throw new Error("Refund verification mismatch.");
  }
  return reconcileRazorpayRefund({
    paymentId: input.stored.id,
    providerOrderId: input.stored.providerOrderId,
    providerPaymentId: input.stored.providerPaymentId,
    providerRefundId: input.refundId,
    refundAmount: verified.amount,
    cumulativeRefundAmount: verified.payment.amountRefunded,
    currency: verified.currency.toUpperCase(),
    requestReference: verified.receipt,
    providerEventId: input.providerEventId,
    payloadHash: input.payloadHash,
  });
}

export async function reconcileFailedRefund(input: {
  stored: StoredPayment;
  refundId: string;
  providerEventId: string;
  payloadHash: string;
  webhookRefundAmount: number;
  webhookCurrency: string;
}): Promise<Record<string, unknown>> {
  if (!input.stored.providerOrderId || !input.stored.providerPaymentId || input.stored.provider !== "razorpay") {
    throw new Error("Failed refund identifiers do not match the stored payment.");
  }
  const provider = getPaymentProvider();
  const verified = await provider.verifyProcessedRefund(input.refundId, input.stored.providerPaymentId);
  const matches = verified.id === input.refundId
    && verified.paymentId === input.stored.providerPaymentId
    && verified.payment.id === input.stored.providerPaymentId
    && verified.payment.orderId === input.stored.providerOrderId
    && verified.amount === input.webhookRefundAmount
    && verified.payment.amount === input.stored.amount
    && sameCurrency(verified.currency, input.webhookCurrency)
    && sameCurrency(verified.currency, input.stored.currency)
    && sameCurrency(verified.payment.currency, input.stored.currency)
    && verified.status === "failed"
    && verified.payment.amountRefunded >= 0
    && verified.payment.amountRefunded <= verified.payment.amount;
  if (!matches) {
    await markRazorpayPaymentAttention({
      paymentId: input.stored.id,
      reason: "failed_refund_verification_mismatch",
      details: {
        provider_refund_id: input.refundId,
        provider_payment_id: verified.paymentId,
        provider_status: verified.status,
      },
    });
    throw new Error("Failed refund verification mismatch.");
  }
  return reconcileRazorpayFailedRefund({
    paymentId: input.stored.id,
    providerOrderId: input.stored.providerOrderId,
    providerPaymentId: input.stored.providerPaymentId,
    providerRefundId: input.refundId,
    refundAmount: verified.amount,
    currency: verified.currency.toUpperCase(),
    requestReference: verified.receipt,
    providerEventId: input.providerEventId,
    payloadHash: input.payloadHash,
  });
}

export function resetPaymentReconciliationCooldowns() {
  reconciliationCooldowns.clear();
}

export async function reconcileExpiredRazorpayPaymentAttempts(limit = 25): Promise<{ checked: number; reconciled: number; failed: number }> {
  const attempts = await getExpiredRazorpayPaymentAttempts(limit);
  let reconciled = 0;
  let failed = 0;
  for (const payment of attempts) {
    try {
      const result = await reconcilePendingPayment(payment);
      if (result) reconciled += 1;
    } catch {
      failed += 1;
    }
  }
  return { checked: attempts.length, reconciled, failed };
}
