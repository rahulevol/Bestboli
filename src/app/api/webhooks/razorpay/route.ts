import { apiError } from "@/lib/api";
import { log } from "@/lib/logger";
import { getPaymentProvider } from "@/lib/payments";
import { fulfillPayment, getPaymentByOrderId, refundPayment } from "@/lib/payments/store";
import { verifyRazorpayWebhook, webhookPayloadHash } from "@/lib/payments/webhook";

function object(value: unknown): Record<string, unknown> { return value && typeof value === "object" ? value as Record<string, unknown> : {}; }

export async function POST(request: Request) {
  const body = await request.text();
  const signature = request.headers.get("x-razorpay-signature");
  const eventId = request.headers.get("x-razorpay-event-id");
  if (!verifyRazorpayWebhook(body, signature)) {
    log("warn", "webhook_signature_failed");
    return Response.json({ error: "Invalid signature." }, { status: 401 });
  }
  if (!eventId || eventId.length > 160) return Response.json({ error: "Missing event identifier." }, { status: 400 });
  try {
    const event = object(JSON.parse(body));
    const eventType = String(event.event || "unknown");
    log("info", "webhook_received", { eventId, eventType });
    if (!["payment.captured", "payment.refunded"].includes(eventType)) return Response.json({ received: true, ignored: true });
    const payload = object(event.payload);
    const paymentEntity = object(object(payload.payment).entity);
    const orderId = String(paymentEntity.order_id || "");
    const providerPaymentId = String(paymentEntity.id || "");
    const stored = await getPaymentByOrderId(orderId);
    if (!stored) return Response.json({ received: true, ignored: true });
    const payloadHash = webhookPayloadHash(body);
    if (eventType === "payment.refunded") {
      await refundPayment({ paymentId: stored.id, providerEventId: eventId, payloadHash });
      log("info", "payment_refunded", { paymentId: stored.id });
      return Response.json({ received: true });
    }
    const verified = await getPaymentProvider().verifyCapturedPayment(providerPaymentId);
    if (!verified.captured || verified.orderId !== orderId || verified.amount !== stored.amount || verified.currency.toUpperCase() !== stored.currency.toUpperCase()) {
      log("warn", "payment_verification_mismatch", { paymentId: stored.id });
      return Response.json({ error: "Payment verification mismatch." }, { status: 409 });
    }
    const result = await fulfillPayment({ paymentId: stored.id, providerPaymentId, providerEventId: eventId, eventType, payloadHash });
    log("info", "payment_captured", { paymentId: stored.id, listingId: stored.listingId, duplicate: object(result).duplicate || false });
    return Response.json({ received: true });
  } catch (error) {
    log("error", "webhook_processing_failed", { reason: error instanceof Error ? error.message : "unknown" });
    return apiError(error, 500);
  }
}
