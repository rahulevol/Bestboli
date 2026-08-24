import { z } from "zod";
import { apiError, readJson } from "@/lib/api";
import { log } from "@/lib/logger";
import { createOrReusePaymentOrderForPendingBid } from "@/lib/payments/service";
import { enforceRateLimit } from "@/lib/rate-limit";

const schema = z.object({ pendingBidId: z.string().uuid(), estimatedRank: z.number().int().positive().nullable().optional() }).strict();

export async function POST(request: Request) {
  const limited = await enforceRateLimit(request, "payment-order");
  if (limited) return limited;
  try {
    const input = await readJson(request, schema);
    const order = await createOrReusePaymentOrderForPendingBid(input);
    log("info", "razorpay_order_ready", {
      paymentId: order.paymentId,
      amount: order.amount,
      currency: order.currency,
      isTest: order.isTest,
      isSimulated: order.isSimulated,
    });
    return Response.json(order, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    log("warn", "razorpay_order_rejected", { reason: error instanceof Error ? error.message : "unknown" });
    return apiError(error);
  }
}
