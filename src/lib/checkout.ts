import "server-only";
import { brand } from "@/config/brand";
import {
  getListingByCanonicalKey,
  hasDatabaseConfig,
  isPublicListing,
} from "@/lib/data/public-repository";
import {
  createMarketplaceBoost,
  createMarketplaceSubmission,
} from "@/lib/marketplace/submissions";
import { fetchPublicMetadata } from "@/lib/metadata/fetch-metadata";
import { isProductionPaymentDeployment } from "@/lib/payments/env";
import { createOrReusePaymentOrderForPendingBid } from "@/lib/payments/service";
import { normalizeDestination } from "@/lib/url/normalize";

function normalizedText(value: string, maximum: number): string {
  return value.normalize("NFKC").trim().replace(/\s+/g, " ").slice(0, maximum);
}

export async function createCheckout(input: {
  destination: string;
  categorySlug: string;
  targetTotal: unknown;
  email: string;
  phone?: string;
}) {
  if (isProductionPaymentDeployment() && !hasDatabaseConfig()) {
    throw new Error("Bidding is not available until the production database is connected.");
  }

  const normalized = normalizeDestination(input.destination);
  const existing = await getListingByCanonicalKey(normalized.canonicalKey);
  if (existing && !isPublicListing(existing)) {
    throw new Error("This listing is not currently available for another bid.");
  }

  let view;
  if (existing) {
    view = await createMarketplaceBoost({
      listingSlug: existing.slug,
      bidTargetInr: input.targetTotal as string | number,
      email: input.email,
      phone: input.phone,
    });
  } else {
    let title = normalized.suggestedName;
    let description = "";
    if (normalized.kind === "website") {
      try {
        const metadata = await fetchPublicMetadata(normalized.destinationUrl);
        title = metadata.title || title;
        description = metadata.description || "";
      } catch {
        // Metadata is optional; the normalized public destination remains authoritative.
      }
    }
    title = normalizedText(title, 120);
    if (title.length < 2) title = normalized.kind === "x" ? normalized.suggestedName : normalized.domain;
    description = normalizedText(description, 280);
    if (description.length < 10) {
      description = normalizedText(`${title} is listed for sponsored discovery on ${brand.name}.`, 280);
    }
    view = await createMarketplaceSubmission({
      listingType: normalized.kind === "x" ? "creator" : "website",
      productName: title,
      categorySlug: input.categorySlug,
      shortDescription: description,
      websiteUrl: normalized.destinationUrl,
      bidTargetInr: input.targetTotal as string | number,
      email: input.email,
      phone: input.phone,
      canonicalKey: normalized.canonicalKey,
    });
  }

  const payment = await createOrReusePaymentOrderForPendingBid({
    pendingBidId: view.pendingBid.id,
    estimatedRank: view.estimatedRank,
  });
  return {
    ...payment,
    payableAmount: payment.amount,
    currentTotal: existing?.allTimeTotal || 0,
    targetTotal: view.pendingBid.targetTotal,
    estimatedRank: view.estimatedRank,
    listing: {
      id: view.listing.id,
      slug: view.listing.slug,
      displayName: view.listing.displayName,
    },
  };
}
