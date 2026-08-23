import { apiError } from "@/lib/api";
import { log } from "@/lib/logger";
import { getPaymentProvider } from "@/lib/payments";
import { getPaymentById } from "@/lib/payments/store";

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const payment = await getPaymentById(id);
    if (!payment || payment.status !== "captured" || !payment.providerPaymentId) return Response.json({ error: "Only captured payments can be refunded." }, { status: 409 });
    const refund = await getPaymentProvider().requestRefund(payment.providerPaymentId, payment.amount, { internal_payment_id: payment.id, reason: "administrator_requested" });
    log("info", "refund_requested", { paymentId: payment.id, refundId: refund.id, status: refund.status });
    return Response.json({ requested: true, providerRefundId: refund.id, providerStatus: refund.status });
  } catch (error) { return apiError(error, 500); }
}
