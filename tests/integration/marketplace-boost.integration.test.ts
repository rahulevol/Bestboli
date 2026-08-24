import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getListingById } from "@/lib/data/public-repository";
import {
  addLocalListing,
  fixtureMarketplaceListings,
  resetLocalListings,
} from "@/lib/data/fixtures";
import {
  createMarketplaceBoost,
  resetLocalMarketplaceState,
} from "@/lib/marketplace/submissions";
import { resetLocalPaymentState } from "@/lib/payments/store";
import type { Listing } from "@/types/domain";

beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
  vi.stubEnv("DEMO_MODE", "true");
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("PAYMENT_PROVIDER", "test");
  vi.stubEnv("RANK_INCREMENT_INR", "10");
  resetLocalPaymentState();
  resetLocalMarketplaceState();
});

afterEach(() => {
  resetLocalPaymentState();
  resetLocalMarketplaceState();
  resetLocalListings();
  vi.unstubAllEnvs();
});

function addExistingListing(): Listing {
  const source = fixtureMarketplaceListings[1];
  const id = "existing-automatic-boost";
  return addLocalListing({
    ...source,
    id,
    canonicalKey: `product:${id}`,
    slug: id,
    displayName: "Existing Automatic Boost",
    product: source.product ? {
      ...source.product,
      listingId: id,
      productName: "Existing Automatic Boost",
    } : null,
    allTimeTotal: 700_000,
    todayTotal: 0,
    moderationStatus: "approved",
    legacyMigrated: false,
    status: "active",
  });
}

describe("existing-listing automatic-payment boosts", () => {
  it("creates an exact ₹3,100 Razorpay intent without mutating totals before capture", async () => {
    const listing = addExistingListing();
    const boost = await createMarketplaceBoost({
      listingSlug: listing.slug,
      bidTargetInr: "10100",
      email: "owner@example.com",
      phone: "+91 98765 43210",
    });

    expect(boost.pendingBid).toMatchObject({
      listingId: listing.id,
      amount: 310_000,
      targetTotal: 1_010_000,
      currency: "INR",
      paymentMethod: "razorpay",
      status: "AWAITING_PAYMENT",
    });
    expect((await getListingById(listing.id))?.allTimeTotal).toBe(700_000);
  });

  it("rejects targets at or below the current ₹7,000 total without changing it", async () => {
    const listing = addExistingListing();
    const input = { listingSlug: listing.slug, email: "owner@example.com" };

    await expect(createMarketplaceBoost({ ...input, bidTargetInr: "7000" })).rejects.toThrow(/rank increment/i);
    await expect(createMarketplaceBoost({ ...input, bidTargetInr: "6999" })).rejects.toThrow(/rank increment/i);
    expect((await getListingById(listing.id))?.allTimeTotal).toBe(700_000);
  });
});
