import { z } from "zod";
import { apiError, readJson } from "@/lib/api";
import { createCheckout } from "@/lib/checkout";
import { log } from "@/lib/logger";
import { enforceRateLimit } from "@/lib/rate-limit";

const schema = z.object({
  destination: z.string().trim().min(1).max(2048),
  categorySlug: z.string().regex(/^[a-z0-9-]+$/).max(80),
  targetTotal: z.union([z.string(), z.number()]),
  email: z.string().trim().email().max(254),
  phone: z.string().trim().max(30).optional(),
}).strict();

export async function POST(request: Request) {
  const limited = await enforceRateLimit(request, "checkout");
  if (limited) return limited;
  try {
    const input = await readJson(request, schema);
    const checkout = await createCheckout(input);
    log("info", "checkout_created", { paymentId: checkout.paymentId, listingId: checkout.listing.id, amount: checkout.payableAmount, currency: checkout.currency });
    return Response.json(checkout, { status: 201 });
  } catch (error) {
    log("warn", "checkout_rejected", { reason: error instanceof Error ? error.message : "unknown" });
    return apiError(error);
  }
}
