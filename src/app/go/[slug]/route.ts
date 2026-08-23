import { incrementListingClick } from "@/lib/click-counter";
import { getListingBySlug } from "@/lib/data/public-repository";
import { enforceRateLimit } from "@/lib/rate-limit";

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const limited = await enforceRateLimit(request, "click");
  if (limited) return limited;
  const { slug } = await params;
  const listing = await getListingBySlug(slug);
  if (!listing) return Response.json({ error: "Listing not found." }, { status: 404 });
  await incrementListingClick(listing.id);
  return Response.redirect(listing.destinationUrl, 302);
}
