import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  select: vi.fn(),
}));

vi.mock("@/lib/data/public-repository", () => ({
  getCategory: vi.fn(),
  getLeaderboard: vi.fn(),
  getListingById: vi.fn(),
  getListingBySlug: vi.fn(),
  getListingStats: vi.fn(),
  getSubcategory: vi.fn(),
  getServiceClient: () => ({ from: mocks.from }),
  hasDatabaseConfig: () => true,
  mapListing: vi.fn(),
}));

import { getPendingBidById } from "@/lib/marketplace/submissions";

beforeEach(() => {
  mocks.from.mockReset();
  mocks.select.mockReset();

  const expiryQuery = {
    error: null,
    eq: vi.fn(),
    in: vi.fn(),
    lt: vi.fn(),
  };
  expiryQuery.eq.mockReturnValue(expiryQuery);
  expiryQuery.in.mockReturnValue(expiryQuery);
  expiryQuery.lt.mockReturnValue(expiryQuery);

  const maybeSingle = vi.fn().mockResolvedValue({ data: null, error: null });
  const lookupQuery = { eq: vi.fn(() => ({ maybeSingle })) };
  mocks.select.mockReturnValue(lookupQuery);
  mocks.from.mockReturnValue({
    update: vi.fn(() => expiryQuery),
    select: mocks.select,
  });
});

describe("pending bid query contract", () => {
  it("selects the payment through its pending-bid foreign key", async () => {
    await expect(getPendingBidById("11111111-1111-4111-8111-111111111111")).resolves.toBeNull();

    const projection = String(mocks.select.mock.calls[0]?.[0]);
    expect(projection).toContain("payments:payments!payments_pending_bid_id_fkey(");
    expect(projection).not.toContain(", payments(");
  });
});
