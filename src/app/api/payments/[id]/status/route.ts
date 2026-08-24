import { apiError } from "@/lib/api";
import { getListingById, getListingStats } from "@/lib/data/public-repository";
import { getPaymentById } from "@/lib/payments/store";
import { reconcilePendingPayment } from "@/lib/payments/service";
import { enforceRateLimit } from "@/lib/rate-limit";
import { log } from "@/lib/logger";
import { getPendingBidById } from "@/lib/marketplace/submissions";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const limited = await enforceRateLimit(request, "payment-status");
  if (limited) return limited;
  try {
    const { id } = await params;
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(id)) return Response.json({ error: "Invalid payment id." }, { status: 400 });
    let payment = await getPaymentById(id);
    if (!payment) return Response.json({ error: "Payment not found." }, { status: 404 });
    let reconciliation = null;
    try {
      reconciliation = await reconcilePendingPayment(payment);
      if (reconciliation) payment = await getPaymentById(id) || payment;
    } catch (error) {
      log("warn", "payment_status_reconciliation_failed", { paymentId: id, reason: error instanceof Error ? error.message : "unknown" });
    }
    const listing = payment.status === "captured" ? await getListingById(payment.listingId) : null;
    const stats = listing ? await getListingStats(listing) : null;
    const bidView = payment.pendingBidId ? await getPendingBidById(payment.pendingBidId).catch(() => null) : null;
    const rankingCredited = reconciliation?.fulfillment?.ranking_credited ?? bidView?.rankingCredited ?? null;
    const requiresRefund = reconciliation?.fulfillment?.requires_refund ?? bidView?.requiresRefund ?? false;
    const status = payment.status === "pending" && payment.providerStatus === "failed" ? "failed" : payment.status;
    return Response.json({
      id: payment.id,
      status,
      amount: payment.amount,
      currency: payment.currency,
      capturedAt: payment.capturedAt,
      listingName: listing?.displayName,
      listingSlug: listing?.slug,
      listing: listing ? { name: listing.displayName, slug: listing.slug } : null,
      newTotal: reconciliation?.fulfillment?.new_total ?? listing?.allTimeTotal,
      currentRank: stats?.overallRank,
      confirmedCurrentRank: reconciliation?.fulfillment?.rank ?? stats?.overallRank,
      categoryRank: reconciliation?.fulfillment?.category_rank ?? stats?.categoryRank,
      rankingCredited,
      requiresRefund,
      needsAttention: payment.needsAttention || reconciliation?.needsAttention === true,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error, 500); }
}
