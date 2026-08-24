import { z } from "zod";
import { apiError, readJson } from "@/lib/api";
import { getAdminMutationIdentity } from "@/lib/admin-auth";
import { log } from "@/lib/logger";
import { getPaymentProvider } from "@/lib/payments";
import { PaymentProviderRequestError } from "@/lib/payments/provider";
import {
  claimRazorpayRefundRequest,
  getPaymentById,
  updateRazorpayRefundRequest,
} from "@/lib/payments/store";
import { enforceRateLimit } from "@/lib/rate-limit";

const schema = z.object({}).strict();

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const limited = await enforceRateLimit(request, "admin");
  if (limited) return limited;
  try {
    const adminIdentity = getAdminMutationIdentity(request);
    const [{ id }] = await Promise.all([params, readJson(request, schema)]);
    const payment = await getPaymentById(id);
    if (!payment || payment.status !== "captured") return Response.json({ error: "Only captured payments can be refunded." }, { status: 409 });
    if (payment.provider !== "razorpay") return Response.json({ error: "This payment is not refundable through Razorpay." }, { status: 409 });
    if (!payment.providerPaymentId) return Response.json({ error: "The captured provider payment identifier is missing." }, { status: 409 });
    const refundableAmount = payment.amount - payment.refundAmount;
    if (!Number.isSafeInteger(refundableAmount) || refundableAmount <= 0) return Response.json({ error: "This payment has no refundable balance." }, { status: 409 });
    const claim = await claimRazorpayRefundRequest({
      paymentId: payment.id,
      requestedAmount: refundableAmount,
      reason: `Administrator requested by ${adminIdentity}`,
    });
    const requestId = typeof claim.request_id === "string" ? claim.request_id : "";
    const requestReference = typeof claim.request_reference === "string" ? claim.request_reference : "";
    const claimedAmount = Number(claim.requested_amount);
    const existingRefundId = typeof claim.provider_refund_id === "string" ? claim.provider_refund_id : null;
    const claimStatus = typeof claim.status === "string" ? claim.status : "claimed";
    if (!requestId || !requestReference || !Number.isSafeInteger(claimedAmount) || claimedAmount <= 0) {
      throw new Error("The refund claim could not be confirmed.");
    }
    const canResumeIdempotently = claim.duplicate === true
      && !existingRefundId
      && ["claimed", "ambiguous"].includes(claimStatus);
    if (claim.duplicate === true && !canResumeIdempotently) {
      log("info", "refund_request_replayed", {
        paymentId: payment.id,
        requestReference,
        providerRefundId: existingRefundId,
        status: claimStatus,
        adminIdentity,
      });
      return Response.json({
        requested: true,
        duplicate: true,
        requestReference,
        providerRefundId: existingRefundId,
        providerStatus: claimStatus,
      }, { status: 202 });
    }
    if (canResumeIdempotently) {
      log("info", "refund_request_idempotent_resume", { paymentId: payment.id, requestReference, claimStatus, adminIdentity });
    }

    let acceptedRefund: { id: string; status: string } | null = null;
    try {
      acceptedRefund = await getPaymentProvider().requestRefund(payment.providerPaymentId, claimedAmount, {
        idempotencyKey: requestReference,
        receipt: requestReference,
        notes: {
          internal_payment_id: payment.id,
          refund_request: requestReference,
          reason: "administrator_requested",
        },
      });
      await updateRazorpayRefundRequest({
        requestId,
        providerRefundId: acceptedRefund.id,
        status: "pending",
        details: { provider_status: acceptedRefund.status, admin_identity: adminIdentity },
      });
      log("info", "refund_requested", {
        paymentId: payment.id,
        requestReference,
        refundId: acceptedRefund.id,
        status: acceptedRefund.status,
        amount: claimedAmount,
        adminIdentity,
      });
      return Response.json({ requested: true, requestReference, providerRefundId: acceptedRefund.id, providerStatus: acceptedRefund.status });
    } catch (error) {
      const definitiveFailure = !acceptedRefund && error instanceof PaymentProviderRequestError && !error.ambiguous;
      await updateRazorpayRefundRequest({
        requestId,
        providerRefundId: acceptedRefund?.id ?? null,
        status: definitiveFailure ? "failed" : "ambiguous",
        errorMessage: definitiveFailure
          ? "Razorpay rejected the refund request."
          : acceptedRefund
            ? "Razorpay accepted the refund, but its local record could not be confirmed; do not create another refund."
            : "Razorpay refund response was uncertain; do not retry automatically.",
        details: {
          admin_identity: adminIdentity,
          provider_status: acceptedRefund?.status ?? null,
        },
      }).catch(() => undefined);
      throw error;
    }
  } catch (error) { return apiError(error, 500); }
}
