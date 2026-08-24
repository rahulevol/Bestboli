import { z } from "zod";
import { apiError, readJson } from "@/lib/api";
import { trackMarketplaceEvent } from "@/lib/marketplace-analytics";
import { enforceRateLimit } from "@/lib/rate-limit";

const schema = z.object({
  eventType: z.enum([
    "category_view",
    "product_view",
    "razorpay_checkout_opened",
    "payment_completed_client",
    "payment_failed",
  ]),
  listingId: z.string().uuid().optional(),
  categoryId: z.string().uuid().optional(),
  subcategoryId: z.string().uuid().optional(),
});

export async function POST(request: Request) {
  const limited = await enforceRateLimit(request, "presence");
  if (limited) return limited;
  try {
    const input = await readJson(request, schema);
    await trackMarketplaceEvent(input);
    return new Response(null, { status: 204 });
  } catch (error) {
    return apiError(error);
  }
}
