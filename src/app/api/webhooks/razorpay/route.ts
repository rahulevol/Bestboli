import { apiError } from "@/lib/api";
import { log } from "@/lib/logger";
import { getPaymentProvider } from "@/lib/payments";
import { reconcileCapturedProviderPayment, reconcileFailedRefund, reconcileProcessedRefund } from "@/lib/payments/service";
import { getPaymentByOrderId, markRazorpayPaymentAttention, recordRazorpayPaymentEvent } from "@/lib/payments/store";
import { webhookPayloadHash } from "@/lib/payments/webhook";

type JsonObject = Record<string, unknown>;
type SupportedEvent = "payment.authorized" | "payment.captured" | "payment.failed" | "order.paid" | "refund.processed" | "refund.failed";

function object(value: unknown): JsonObject {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonObject : {};
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function amount(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function supported(value: string): value is SupportedEvent {
  return ["payment.authorized", "payment.captured", "payment.failed", "order.paid", "refund.processed", "refund.failed"].includes(value);
}

function paymentFrom(payload: JsonObject): JsonObject {
  return object(object(payload.payment).entity);
}

function normalizedProviderStatus(value: string, eventType: SupportedEvent): string | null {
  if (eventType === "order.paid") return "captured";
  if (eventType === "refund.processed") return "refunded";
  if (eventType === "refund.failed") return "failed";
  const status = value.toLowerCase();
  return ["created", "attempted", "authorized", "captured", "failed", "refunded"].includes(status) ? status : null;
}

async function processCapture(input: {
  eventType: "payment.captured" | "order.paid";
  eventId: string;
  payloadHash: string;
  orderId: string;
  providerPaymentId: string;
}) {
  const stored = await getPaymentByOrderId(input.orderId);
  const result = await reconcileCapturedProviderPayment({
    stored: stored || undefined,
    providerOrderId: input.orderId,
    providerPaymentId: input.providerPaymentId,
    providerEventId: input.eventId,
    eventType: input.eventType,
    payloadHash: input.payloadHash,
  });
  log("info", "razorpay_capture_reconciled", {
    paymentId: stored?.id,
    captured: result.captured,
    needsAttention: result.needsAttention,
    duplicate: result.fulfillment?.duplicate === true,
  });
}

async function processAuthorized(input: {
  eventId: string;
  payloadHash: string;
  orderId: string;
  providerPaymentId: string;
}) {
  const stored = await getPaymentByOrderId(input.orderId);
  if (!stored) return;
  const reconciliationEventId = `reconcile:${input.eventId}`;
  const reconciliationHash = webhookPayloadHash(`${input.payloadHash}|authorized_recheck`);
  await recordRazorpayPaymentEvent({
    providerEventId: reconciliationEventId,
    eventType: "reconciliation.captured",
    payloadHash: reconciliationHash,
    providerOrderId: input.orderId,
    providerPaymentId: input.providerPaymentId,
    providerStatus: "authorized",
  });
  await reconcileCapturedProviderPayment({
    stored,
    providerOrderId: input.orderId,
    providerPaymentId: input.providerPaymentId,
    providerEventId: reconciliationEventId,
    eventType: "reconciliation.captured",
    payloadHash: reconciliationHash,
  });
}

async function processRefund(input: {
  eventId: string;
  payloadHash: string;
  orderId: string;
  providerPaymentId: string;
  refundId: string;
  refundAmount: number;
  cumulativeRefundAmount: number;
  currency: string;
}) {
  const stored = await getPaymentByOrderId(input.orderId);
  if (!stored) return;
  if (stored.providerPaymentId !== input.providerPaymentId) {
    await markRazorpayPaymentAttention({
      paymentId: stored.id,
      reason: "refund_provider_payment_mismatch",
      details: { provider_refund_id: input.refundId, provider_payment_id: input.providerPaymentId },
    });
    return;
  }
  const result = await reconcileProcessedRefund({
    stored,
    refundId: input.refundId,
    providerEventId: input.eventId,
    payloadHash: input.payloadHash,
    webhookRefundAmount: input.refundAmount,
    webhookCumulativeAmount: input.cumulativeRefundAmount,
    webhookCurrency: input.currency,
  });
  log("info", "razorpay_refund_reconciled", { paymentId: stored.id, refundId: input.refundId, duplicate: result.duplicate === true });
}

async function processFailedRefund(input: {
  eventId: string;
  payloadHash: string;
  orderId: string;
  providerPaymentId: string;
  refundId: string;
  refundAmount: number;
  currency: string;
}) {
  const stored = await getPaymentByOrderId(input.orderId);
  if (!stored) return;
  if (stored.providerPaymentId !== input.providerPaymentId) {
    await markRazorpayPaymentAttention({
      paymentId: stored.id,
      reason: "failed_refund_provider_payment_mismatch",
      details: { provider_refund_id: input.refundId, provider_payment_id: input.providerPaymentId },
    });
    return;
  }
  const result = await reconcileFailedRefund({
    stored,
    refundId: input.refundId,
    providerEventId: input.eventId,
    payloadHash: input.payloadHash,
    webhookRefundAmount: input.refundAmount,
    webhookCurrency: input.currency,
  });
  log("info", "razorpay_failed_refund_reconciled", { paymentId: stored.id, refundId: input.refundId, duplicate: result.duplicate === true });
}

export async function POST(request: Request) {
  const body = await request.text();
  const signature = request.headers.get("x-razorpay-signature");
  const eventId = request.headers.get("x-razorpay-event-id");
  try {
    if (!getPaymentProvider().verifyWebhook(body, signature)) {
      log("warn", "webhook_signature_failed");
      return Response.json({ error: "Invalid signature." }, { status: 401 });
    }
    if (!eventId || !/^[A-Za-z0-9_.:-]{1,160}$/.test(eventId)) {
      return Response.json({ error: "Missing or invalid event identifier." }, { status: 400 });
    }
    let parsedBody: unknown;
    try {
      parsedBody = JSON.parse(body);
    } catch {
      log("warn", "webhook_payload_invalid_json", { eventId });
      return Response.json({ error: "Invalid JSON payload." }, { status: 400 });
    }
    const event = object(parsedBody);
    const eventType = text(event.event);
    if (!supported(eventType)) return Response.json({ received: true, ignored: true });

    const payload = object(event.payload);
    const payment = paymentFrom(payload);
    const refund = object(object(payload.refund).entity);
    const orderEntity = object(object(payload.order).entity);
    const orderId = text(payment.order_id) || text(orderEntity.id);
    const providerPaymentId = text(payment.id) || text(refund.payment_id);
    const providerAmount = amount(payment.amount);
    const providerCurrency = text(payment.currency);
    const providerStatus = normalizedProviderStatus(text(payment.status) || text(orderEntity.status), eventType);
    const payloadHash = webhookPayloadHash(body);
    const errorMessage = text(payment.error_description) || text(payment.error_code) || null;

    if (!orderId || !providerPaymentId) {
      await recordRazorpayPaymentEvent({
        providerEventId: eventId,
        eventType,
        payloadHash,
        providerStatus,
        errorMessage: "webhook_payment_identifiers_missing",
      });
      return Response.json({ received: true, needsAttention: true });
    }

    const durable = await recordRazorpayPaymentEvent({
      providerEventId: eventId,
      eventType,
      payloadHash,
      providerOrderId: orderId,
      providerPaymentId,
      amount: providerAmount,
      currency: providerCurrency || null,
      providerStatus,
      errorMessage,
    });
    log("info", "webhook_received", { eventId, eventType, duplicate: durable.duplicate === true, needsAttention: durable.needs_attention === true });
    const processingStatus = String(durable.processing_status || "");
    const freshAuthorizedEvent = eventType === "payment.authorized"
      && durable.duplicate !== true
      && processingStatus === "processed";
    if (durable.needs_attention === true
      || ["ignored", "duplicate"].includes(processingStatus)
      || (processingStatus === "processed" && !freshAuthorizedEvent)) {
      return Response.json({ received: true, duplicate: durable.duplicate === true, needsAttention: durable.needs_attention === true });
    }

    if (eventType === "payment.failed") return Response.json({ received: true });
    if (eventType === "payment.authorized") {
      await processAuthorized({ eventId, payloadHash, orderId, providerPaymentId });
      return Response.json({ received: true });
    }
    if (eventType === "payment.captured" || eventType === "order.paid") {
      await processCapture({ eventType, eventId, payloadHash, orderId, providerPaymentId });
      return Response.json({ received: true });
    }

    const refundId = text(refund.id);
    const refundPaymentId = text(refund.payment_id);
    const refundAmount = amount(refund.amount);
    const refundCurrency = text(refund.currency);
    const cumulativeRefundAmount = amount(payment.amount_refunded);
    const refundDetailsInvalid = !refundId || !refundPaymentId || refundPaymentId !== providerPaymentId
      || refundAmount === null || refundAmount <= 0 || !refundCurrency
      || (eventType === "refund.processed" && (cumulativeRefundAmount === null || cumulativeRefundAmount < refundAmount));
    if (refundDetailsInvalid) {
      const stored = await getPaymentByOrderId(orderId);
      if (stored) {
        await markRazorpayPaymentAttention({
          paymentId: stored.id,
          reason: "webhook_refund_details_invalid",
          details: { provider_event_id: eventId, provider_refund_id: refundId || null },
        });
      }
      await recordRazorpayPaymentEvent({
        providerEventId: eventId,
        eventType,
        payloadHash,
        providerOrderId: orderId,
        providerPaymentId,
        providerStatus: null,
        errorMessage: "webhook_refund_details_invalid",
      });
      return Response.json({ received: true, needsAttention: true });
    }
    if (eventType === "refund.failed") {
      await processFailedRefund({
        eventId,
        payloadHash,
        orderId,
        providerPaymentId,
        refundId,
        refundAmount,
        currency: refundCurrency,
      });
      return Response.json({ received: true });
    }
    await processRefund({
      eventId,
      payloadHash,
      orderId,
      providerPaymentId,
      refundId,
      refundAmount,
      cumulativeRefundAmount: cumulativeRefundAmount!,
      currency: refundCurrency,
    });
    return Response.json({ received: true });
  } catch (error) {
    log("error", "webhook_processing_failed", { reason: error instanceof Error ? error.message : "unknown" });
    return apiError(error, 500);
  }
}
