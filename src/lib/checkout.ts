import { createHash } from "node:crypto";
import { brand } from "@/config/brand";
import { getCategory, getListingByCanonicalKey, getLeaderboard, hasDatabaseConfig } from "@/lib/data/public-repository";
import { fetchPublicMetadata } from "@/lib/metadata/fetch-metadata";
import { parseWholeUnits, unitsToMinor } from "@/lib/money";
import { getPaymentProvider } from "@/lib/payments";
import { createListingForCheckout, createPendingPayment } from "@/lib/payments/store";
import { calculatePayableDelta, estimateRank } from "@/lib/ranking";
import { normalizeDestination } from "@/lib/url/normalize";

function slugify(value: string, canonicalKey: string) {
  const base = value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "listing";
  const suffix = createHash("sha256").update(canonicalKey).digest("hex").slice(0, 6);
  return `${base}-${suffix}`;
}

export async function createCheckout(input: { destination: string; categorySlug: string; targetTotal: unknown }) {
  if (process.env.NODE_ENV === "production" && !hasDatabaseConfig()) throw new Error("Bidding is not available until the production database is connected.");
  const normalized = normalizeDestination(input.destination);
  const category = await getCategory(input.categorySlug);
  if (!category) throw new Error("Choose a valid category.");
  const targetUnits = parseWholeUnits(input.targetTotal);
  const targetTotal = unitsToMinor(targetUnits);
  let listing = await getListingByCanonicalKey(normalized.canonicalKey);
  const isNewListing = !listing;
  if (!listing) {
    let title = normalized.suggestedName;
    let description: string | null = null;
    let faviconUrl: string | null = null;
    if (normalized.kind === "website") {
      try {
        const metadata = await fetchPublicMetadata(normalized.destinationUrl);
        title = metadata.title; description = metadata.description; faviconUrl = metadata.faviconUrl;
      } catch {
        // A safe metadata failure should not make a valid public listing impossible to submit.
      }
    }
    listing = await createListingForCheckout({
      ...normalized, slug: slugify(title, normalized.canonicalKey), displayName: title, description, faviconUrl, categoryId: category.id,
    });
  }
  const payableAmount = calculatePayableDelta(listing.allTimeTotal, targetTotal, isNewListing);
  const maxBidMinor = unitsToMinor(Number(process.env.MAX_BID || 1_000_000));
  if (payableAmount > maxBidMinor) throw new Error("The payable amount exceeds the configured maximum bid.");
  const board = await getLeaderboard("all-time", 1);
  const estimatedRank = estimateRank(board.entries, listing.id, targetTotal);
  const provider = getPaymentProvider();
  const receipt = `bb_${Date.now()}_${listing.id.slice(0, 8)}`.slice(0, 40);
  const order = await provider.createOrder({
    amount: payableAmount, currency: brand.currency, receipt, notes: { listing_id: listing.id, target_total: String(targetTotal) },
  });
  if (order.amount !== payableAmount || order.currency.toUpperCase() !== brand.currency.toUpperCase()) throw new Error("Payment provider returned an unexpected order amount.");
  const payment = await createPendingPayment({
    listingId: listing.id, provider: provider.name, providerOrderId: order.id, currency: order.currency, amount: payableAmount, targetTotal,
  });
  return {
    paymentId: payment.id, orderId: order.id, keyId: order.publicKey, currency: order.currency, payableAmount, currentTotal: listing.allTimeTotal,
    targetTotal, estimatedRank, listing: { id: listing.id, slug: listing.slug, displayName: listing.displayName }, isTest: provider.name === "test",
  };
}
