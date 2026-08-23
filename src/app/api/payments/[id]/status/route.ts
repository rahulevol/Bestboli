import { apiError } from "@/lib/api";
import { getListingById, getListingStats } from "@/lib/data/public-repository";
import { getPaymentById } from "@/lib/payments/store";
import { enforceRateLimit } from "@/lib/rate-limit";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const limited = await enforceRateLimit(request, "payment-status");
  if (limited) return limited;
  try {
    const { id } = await params;
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(id)) return Response.json({ error: "Invalid payment id." }, { status: 400 });
    const payment = await getPaymentById(id);
    if (!payment) return Response.json({ error: "Payment not found." }, { status: 404 });
    const listing = payment.status === "captured" ? await getListingById(payment.listingId) : null;
    const stats = listing ? await getListingStats(listing) : null;
    return Response.json({
      id: payment.id,
      status: payment.status,
      amount: payment.amount,
      currency: payment.currency,
      capturedAt: payment.capturedAt,
      listingName: listing?.displayName,
      listingSlug: listing?.slug,
      newTotal: listing?.allTimeTotal,
      currentRank: stats?.overallRank,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error, 500); }
}
