import { z } from "zod";
import { apiError, readJson } from "@/lib/api";
import { log } from "@/lib/logger";
import { verifyCheckoutPayment } from "@/lib/payments/service";
import { enforceRateLimit } from "@/lib/rate-limit";

const identifier = z.string().trim().min(8).max(100);
const schema = z.object({
  paymentId: identifier,
  razorpay_payment_id: identifier,
  razorpay_order_id: identifier,
  razorpay_signature: z.string().regex(/^[a-f0-9]{64}$/i),
}).strict();

export async function POST(request: Request) {
  const limited = await enforceRateLimit(request, "payment-verify");
  if (limited) return limited;
  try {
    const input = await readJson(request, schema);
    const result = await verifyCheckoutPayment({
      paymentId: input.paymentId,
      razorpayPaymentId: input.razorpay_payment_id,
      razorpayOrderId: input.razorpay_order_id,
      razorpaySignature: input.razorpay_signature,
    });
    const fulfillment = result.fulfillment;
    log("info", "razorpay_checkout_verified", {
      paymentId: input.paymentId,
      providerStatus: result.providerStatus,
      captured: result.captured,
      duplicate: fulfillment?.duplicate === true,
    });
    return Response.json({
      paymentId: input.paymentId,
      status: result.captured ? "captured" : result.providerStatus === "failed" ? "failed" : "processing",
      captured: result.captured,
      needsAttention: result.needsAttention,
      newTotal: fulfillment?.new_total,
      confirmedCurrentRank: fulfillment?.rank,
      categoryRank: fulfillment?.category_rank,
      visible: fulfillment?.visible,
      statusUrl: `/api/payments/${input.paymentId}/status`,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    log("warn", "razorpay_checkout_verification_rejected", { reason: error instanceof Error ? error.message : "unknown" });
    return apiError(error);
  }
}
