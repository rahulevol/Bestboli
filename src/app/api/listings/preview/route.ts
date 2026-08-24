import { z } from "zod";
import { apiError, readJson } from "@/lib/api";
import { getListingByCanonicalKey, isPublicListing } from "@/lib/data/public-repository";
import { fetchPublicMetadata } from "@/lib/metadata/fetch-metadata";
import { enforceRateLimit } from "@/lib/rate-limit";
import { normalizeDestination } from "@/lib/url/normalize";

const schema = z.object({ destination: z.string().trim().min(1).max(2048) });

export async function POST(request: Request) {
  const limited = await enforceRateLimit(request, "preview");
  if (limited) return limited;
  try {
    const { destination } = await readJson(request, schema);
    const normalized = normalizeDestination(destination);
    const existingListing = await getListingByCanonicalKey(normalized.canonicalKey);
    if (existingListing && isPublicListing(existingListing)) return Response.json({ ...normalized, title: existingListing.displayName, description: existingListing.description, faviconUrl: existingListing.faviconUrl, existingListing: { displayName: existingListing.displayName, allTimeTotal: existingListing.allTimeTotal, slug: existingListing.slug } });
    if (normalized.kind === "x") return Response.json({ ...normalized, title: normalized.suggestedName, description: null, faviconUrl: null, existingListing: null });
    try {
      const metadata = await fetchPublicMetadata(normalized.destinationUrl);
      return Response.json({ ...normalized, title: metadata.title, description: metadata.description, faviconUrl: metadata.faviconUrl, existingListing: null });
    } catch {
      return Response.json({ ...normalized, title: normalized.suggestedName, description: null, faviconUrl: null, existingListing: null });
    }
  } catch (error) { return apiError(error); }
}
