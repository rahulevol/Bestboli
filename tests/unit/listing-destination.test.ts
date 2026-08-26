import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProductCard } from "@/components/product-card";
import { destinationLabel, getListingDestination, safeExternalUrl } from "@/lib/listing-destination";
import type { LeaderboardEntry, ListingType } from "@/types/domain";

function listing(overrides: Partial<LeaderboardEntry> = {}): LeaderboardEntry {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    canonicalKey: "product:example",
    destinationUrl: "https://shop.example/products/example",
    domain: "shop.example",
    slug: "example",
    displayName: "Example Product",
    description: "A product competing for attention.",
    faviconUrl: null,
    listingType: "product",
    categoryId: "22222222-2222-4222-8222-222222222222",
    category: { id: "22222222-2222-4222-8222-222222222222", slug: "books", name: "Books", description: "Books", icon: null, displayOrder: 1, active: true, createdAt: "2026-01-01T00:00:00Z" },
    subcategoryId: null,
    subcategory: null,
    brandId: null,
    brand: null,
    product: null,
    primaryImageUrl: null,
    verified: false,
    moderationStatus: "approved",
    legacyMigrated: false,
    allTimeTotal: 10_000,
    todayTotal: 10_000,
    clickCount: 2,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    lastBidAt: "2026-01-01T00:00:00Z",
    rankAchievedAt: "2026-01-01T00:00:00Z",
    status: "active",
    rank: 1,
    score: 10_000,
    ...overrides,
  };
}

describe("safe listing destinations", () => {
  it.each(["javascript:alert(1)", "data:text/html,boom", "ftp://example.com", "https://user:pass@example.com"])("rejects %s", (value) => {
    expect(safeExternalUrl(value)).toBeNull();
  });

  it("selects an http destination and exposes its real domain", () => {
    expect(getListingDestination(listing())).toEqual({
      href: "https://shop.example/products/example",
      domain: "shop.example",
      label: "See the Product",
    });
  });

  it.each([
    ["product", "See the Product"], ["brand", "Meet the Brand"], ["website", "Visit Website"],
    ["app", "Explore App"], ["service", "Visit Service"], ["creator", "Meet the Creator"],
  ] as const)("uses the contextual %s CTA", (type, label) => {
    expect(destinationLabel(type as ListingType)).toBe(label);
  });

  it("renders card image, title and destination CTA as immediate external links", () => {
    const html = renderToStaticMarkup(createElement(ProductCard, { listing: listing() }));
    expect(html.match(/href="https:\/\/shop\.example\/products\/example"/g)).toHaveLength(3);
    expect(html.match(/target="_blank"/g)).toHaveLength(3);
    expect(html).not.toContain("href=\"/product/example\"");
    expect(html).toContain("shop.example");
    expect(html).toContain("See the Product");
  });
});
