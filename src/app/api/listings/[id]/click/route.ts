import { incrementListingClick } from "@/lib/click-counter";
import { getListingById, isPublicListing } from "@/lib/data/public-repository";
import { trackMarketplaceEvent } from "@/lib/marketplace-analytics";
import { enforceRateLimit } from "@/lib/rate-limit";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const limited = await enforceRateLimit(request, "click");
  if (limited) return limited;
  const { id } = await params;
  if (!uuidPattern.test(id)) return Response.json({ error: "Listing not found." }, { status: 404 });
  const listing = await getListingById(id);
  if (!listing || !isPublicListing(listing)) return Response.json({ error: "Listing not found." }, { status: 404 });

  await Promise.all([
    incrementListingClick(listing.id),
    trackMarketplaceEvent({
      eventType: "outbound_click",
      listingId: listing.id,
      categoryId: listing.categoryId,
      subcategoryId: listing.subcategoryId || undefined,
    }),
  ]);
  return new Response(null, { status: 204 });
}
