import { z } from "zod";
import { apiError, readJson } from "@/lib/api";
import { isProductionPaymentDeployment } from "@/lib/payments/env";
import { fulfillPayment, getPaymentById } from "@/lib/payments/store";

const schema = z.object({ paymentId: z.string().min(8).max(80) });

export async function POST(request: Request) {
  if (isProductionPaymentDeployment() || process.env.PAYMENT_PROVIDER !== "test") return new Response(null, { status: 404 });
  try {
    const { paymentId } = await readJson(request, schema);
    const payment = await getPaymentById(paymentId);
    if (!payment) return Response.json({ error: "Payment not found." }, { status: 404 });
    await fulfillPayment({ paymentId, providerPaymentId: `pay_test_${paymentId}`, providerEventId: `evt_test_${paymentId}`, eventType: "payment.captured", payloadHash: "test" });
    return Response.json({ status: "captured" });
  } catch (error) { return apiError(error); }
}
