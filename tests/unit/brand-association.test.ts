import { describe, expect, it } from "vitest";
import { mapListing } from "@/lib/data/public-repository";

const baseRow = {
  id: "listing-counterfeit-claim",
  canonical_key: "product:counterfeit-claim",
  destination_url: "https://seller.example/counterfeit-claim",
  domain: "seller.example",
  slug: "counterfeit-claim",
  display_name: "Unreviewed running shoe",
  description: "A test listing with an unreviewed brand claim.",
  listing_type: "product",
  category_id: "category-fashion-clothing",
  brand_id: "brand-famous",
  primary_image_url: "https://images.example/product.webp",
  moderation_status: "approved",
  legacy_migrated: false,
  all_time_total: 50000,
  status: "active",
  created_at: "2026-08-24T00:00:00.000Z",
  updated_at: "2026-08-24T00:00:00.000Z",
  rank_achieved_at: "2026-08-24T00:00:00.000Z",
  categories: {
    id: "category-fashion-clothing",
    slug: "fashion-clothing",
    name: "Fashion & Clothing",
    description: "Fashion products.",
    display_order: 4,
    active: true,
    created_at: "2026-08-24T00:00:00.000Z",
  },
  brands: {
    id: "brand-famous",
    slug: "famous-brand-deadbeef",
    name: "Famous Brand",
    normalized_name: "famous brand",
    description: "Trusted shared profile copy.",
    logo_url: "https://images.example/trusted-logo.webp",
    website_url: "https://famous.example",
    verified: true,
    created_at: "2026-08-24T00:00:00.000Z",
    updated_at: "2026-08-24T00:00:00.000Z",
  },
  products: {
    listing_id: "listing-counterfeit-claim",
    product_name: "Unreviewed running shoe",
    brand_name: "Famous Brand",
    product_image_url: "https://images.example/product.webp",
    product_url: "https://seller.example/counterfeit-claim",
    currency: "INR",
    shipping_india: true,
  },
} as const;

describe("product brand associations", () => {
  it("does not inherit a trusted shared brand profile until the product association is verified", () => {
    const unverified = mapListing({ ...baseRow, verified: false });
    const verified = mapListing({ ...baseRow, verified: true });

    expect(unverified.brandId).toBeNull();
    expect(unverified.brand).toBeNull();
    expect(unverified.destinationUrl).toBe("https://seller.example/counterfeit-claim");
    expect(unverified.primaryImageUrl).toBe("https://images.example/product.webp");

    expect(verified.brandId).toBe("brand-famous");
    expect(verified.brand?.name).toBe("Famous Brand");
    expect(verified.brand?.verified).toBe(true);
  });
});
