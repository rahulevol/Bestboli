import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LeaderboardEntry, ListingType, MarketplacePage } from "@/types/domain";

const repository = vi.hoisted(() => ({
  getCategories: vi.fn(),
  getMarketplace: vi.fn(),
  getSubcategories: vi.fn(),
}));

vi.mock("@/config/brand", () => ({ appUrl: () => new URL("https://bestboli.example") }));
vi.mock("@/lib/data/public-repository", () => repository);

import sitemap, { dynamic } from "@/app/sitemap";

function listing(id: string, listingType: ListingType = "product"): LeaderboardEntry {
  return {
    id,
    listingType,
    slug: `${listingType}-${id}`,
    updatedAt: "2026-08-25T00:00:00.000Z",
    brand: null,
  } as unknown as LeaderboardEntry;
}

function marketplacePage(entries: LeaderboardEntry[], page: number, total: number): MarketplacePage {
  return { entries, page, total, pageSize: 24, filters: { page } };
}

describe("sitemap", () => {
  it("renders at request time so transient database state cannot break a deployment build", () => {
    expect(dynamic).toBe("force-dynamic");
  });

  beforeEach(() => {
    repository.getCategories.mockReset().mockResolvedValue([]);
    repository.getSubcategories.mockReset().mockResolvedValue([]);
    repository.getMarketplace.mockReset().mockImplementation(({ page = 1 }: { page?: number }) => {
      if (page === 1) {
        return marketplacePage(Array.from({ length: 24 }, (_, index) => listing(String(index + 1))), 1, 26);
      }

      return marketplacePage([listing("25", "app"), listing("26", "brand")], 2, 26);
    });
  });

  it("paginates all public listing types and uses their public routes", async () => {
    const result = await sitemap();

    expect(repository.getMarketplace).toHaveBeenNthCalledWith(1, { page: 1 });
    expect(repository.getMarketplace).toHaveBeenNthCalledWith(2, { page: 2 });
    expect(result).toHaveLength(37);
    expect(result).toContainEqual(expect.objectContaining({ url: "https://bestboli.example/leaderboard" }));
    expect(result).toContainEqual(expect.objectContaining({ url: "https://bestboli.example/product/app-25" }));
    expect(result).toContainEqual(expect.objectContaining({ url: "https://bestboli.example/brand/brand-26" }));
  });
});
