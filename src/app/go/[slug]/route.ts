import { incrementListingClick } from "@/lib/click-counter";
import { getListingBySlug } from "@/lib/data/public-repository";
import { enforceRateLimit } from "@/lib/rate-limit";
import { trackMarketplaceEvent } from "@/lib/marketplace-analytics";

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const limited = await enforceRateLimit(request, "click");
  if (limited) return limited;
  const { slug } = await params;
  const listing = await getListingBySlug(slug);
  if (!listing || !listing.category.active || (listing.subcategory && !listing.subcategory.active) || listing.status !== "active" || listing.moderationStatus !== "approved" || (!listing.legacyMigrated && listing.allTimeTotal <= 0)) return Response.json({ error: "Listing not found." }, { status: 404 });
  await Promise.all([
    incrementListingClick(listing.id),
    trackMarketplaceEvent({ eventType: "outbound_click", listingId: listing.id, categoryId: listing.categoryId, subcategoryId: listing.subcategoryId || undefined }),
  ]);
  return Response.redirect(listing.destinationUrl, 302);
}
