import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getListingById: vi.fn(),
  isPublicListing: vi.fn(),
  incrementListingClick: vi.fn(),
  trackMarketplaceEvent: vi.fn(),
  enforceRateLimit: vi.fn(),
}));

vi.mock("@/lib/data/public-repository", () => ({
  getListingById: mocks.getListingById,
  isPublicListing: mocks.isPublicListing,
}));
vi.mock("@/lib/click-counter", () => ({ incrementListingClick: mocks.incrementListingClick }));
vi.mock("@/lib/marketplace-analytics", () => ({ trackMarketplaceEvent: mocks.trackMarketplaceEvent }));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: mocks.enforceRateLimit }));

import { POST } from "@/app/api/listings/[id]/click/route";

const id = "11111111-1111-4111-8111-111111111111";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.enforceRateLimit.mockResolvedValue(null);
  mocks.isPublicListing.mockReturnValue(true);
  mocks.getListingById.mockResolvedValue({ id, categoryId: "22222222-2222-4222-8222-222222222222", subcategoryId: null });
  mocks.incrementListingClick.mockResolvedValue(undefined);
  mocks.trackMarketplaceEvent.mockResolvedValue(undefined);
});

describe("non-blocking outbound click endpoint", () => {
  it("counts a visit and activity event without returning a redirect", async () => {
    const response = await POST(new Request(`http://localhost/api/listings/${id}/click`, { method: "POST" }), { params: Promise.resolve({ id }) });
    expect(response.status).toBe(204);
    expect(response.headers.get("location")).toBeNull();
    expect(mocks.incrementListingClick).toHaveBeenCalledWith(id);
    expect(mocks.trackMarketplaceEvent).toHaveBeenCalledWith({
      eventType: "outbound_click",
      listingId: id,
      categoryId: "22222222-2222-4222-8222-222222222222",
      subcategoryId: undefined,
    });
  });
});
