import { z } from "zod";
import { apiError, readJson } from "@/lib/api";
import { createMarketplaceBoost, createMarketplaceSubmission } from "@/lib/marketplace/submissions";
import { createOrReusePaymentOrderForPendingBid } from "@/lib/payments/service";
import { enforceRateLimit } from "@/lib/rate-limit";
import { log } from "@/lib/logger";

const optionalText = z.string().trim().max(2_048).optional();
const schema = z.object({
  listingType: z.enum(["brand", "product", "website", "app", "service", "creator", "other"]),
  productName: z.string().trim().min(2).max(120),
  brandName: z.string().trim().max(120).optional(),
  categorySlug: z.string().regex(/^[a-z0-9-]+$/).max(80),
  subcategorySlug: z.string().regex(/^[a-z0-9-]+$/).max(80).optional(),
  shortDescription: z.string().trim().min(10).max(280),
  longDescription: z.string().trim().max(5_000).optional(),
  productImageUrl: optionalText,
  productImagePath: z.string().trim().max(500).optional(),
  productUrl: optionalText,
  sellerUrl: optionalText,
  instagramUrl: optionalText,
  amazonUrl: optionalText,
  flipkartUrl: optionalText,
  websiteUrl: optionalText,
  contactDestination: optionalText,
  price: z.union([z.string(), z.number()]).optional(),
  discountedPrice: z.union([z.string(), z.number()]).optional(),
  availabilityStatus: z.string().trim().max(80).optional(),
  location: z.string().trim().max(120).optional(),
  shippingIndia: z.boolean().optional(),
  bidTargetInr: z.union([z.string(), z.number()]),
  email: z.string().trim().email().max(254),
  phone: z.string().trim().max(30).optional(),
});

const boostSchema = z.object({
  listingSlug: z.string().trim().regex(/^[a-z0-9-]+$/).max(180),
  bidTargetInr: z.union([z.string(), z.number()]),
  email: z.string().trim().email().max(254),
  phone: z.string().trim().max(30).optional(),
});

export async function POST(request: Request) {
  const limited = await enforceRateLimit(request, "checkout");
  if (limited) return limited;
  try {
    const input = await readJson(request, z.union([boostSchema, schema]));
    const view = "listingSlug" in input ? await createMarketplaceBoost(input) : await createMarketplaceSubmission(input);
    const payment = await createOrReusePaymentOrderForPendingBid({
      pendingBidId: view.pendingBid.id,
      estimatedRank: view.estimatedRank,
    });
    log("info", "marketplace_submission_created", {
      listingId: view.listing.id,
      listingType: view.listing.listingType,
      pendingBidId: view.pendingBid.id,
      paymentId: payment.paymentId,
      amount: payment.amount,
      currency: payment.currency,
    });
    return Response.json({
      ...payment,
      pendingBidId: view.pendingBid.id,
      paymentReference: view.pendingBid.paymentReference,
      paymentUrl: `/payment/${view.pendingBid.id}`,
      estimatedRank: view.estimatedRank,
      listing: {
        id: view.listing.id,
        slug: view.listing.slug,
        displayName: view.listing.displayName,
      },
    }, { status: 201 });
  } catch (error) {
    log("warn", "marketplace_submission_rejected", { reason: error instanceof Error ? error.message : "unknown" });
    return apiError(error);
  }
}
