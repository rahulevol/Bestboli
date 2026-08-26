import { z } from "zod";
import { apiError, readJson } from "@/lib/api";
import { getListingById, getServiceClient, isPublicListing } from "@/lib/data/public-repository";
import { enforceRateLimit, requestFingerprint } from "@/lib/rate-limit";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const schema = z.object({
  reason: z.enum([
    "misleading_content",
    "broken_destination",
    "impersonation",
    "copyright_ip",
    "prohibited_product",
    "spam",
    "other",
  ]),
  details: z.string().trim().max(2000).optional().transform((value) => value || undefined),
  email: z.string().trim().email().max(320).optional().or(z.literal("")).transform((value) => value || undefined),
});

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const limited = await enforceRateLimit(request, "report");
  if (limited) return limited;
  const { id } = await params;
  if (!uuidPattern.test(id)) return Response.json({ error: "Listing not found." }, { status: 404 });
  let input: z.infer<typeof schema>;
  try {
    input = await readJson(request, schema);
  } catch (error) {
    return apiError(error);
  }
  try {
    const listing = await getListingById(id);
    if (!listing || !isPublicListing(listing)) return Response.json({ error: "Listing not found." }, { status: 404 });
    const { error } = await getServiceClient().from("listing_reports").insert({
      listing_id: listing.id,
      reason: input.reason,
      details: input.details || null,
      reporter_email: input.email || null,
      reporter_fingerprint: requestFingerprint(request),
      status: "pending",
    });
    if (error) throw new Error(`Listing report could not be stored: ${error.message}`);
    return Response.json({ received: true }, { status: 201 });
  } catch (error) {
    return apiError(error, 500);
  }
}
