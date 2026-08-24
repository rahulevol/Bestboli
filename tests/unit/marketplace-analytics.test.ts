import { beforeEach, describe, expect, it, vi } from "vitest";

const analyticsMocks = vi.hoisted(() => ({
  hasDatabaseConfig: vi.fn(),
  getServiceClient: vi.fn(),
  from: vi.fn(),
  insert: vi.fn(),
  log: vi.fn(),
}));

vi.mock("@/lib/data/public-repository", () => ({
  hasDatabaseConfig: analyticsMocks.hasDatabaseConfig,
  getServiceClient: analyticsMocks.getServiceClient,
}));

vi.mock("@/lib/logger", () => ({
  log: analyticsMocks.log,
}));

import { trackMarketplaceEvent, type MarketplaceEventType } from "@/lib/marketplace-analytics";

const databaseNameCases = [
  ["product_view", "product_detail_view"],
  ["outbound_click", "outbound_product_click"],
  ["razorpay_checkout_opened", "razorpay_checkout_opened"],
  ["payment_completed_client", "payment_completed_client"],
  ["payment_failed", "payment_failed"],
] as const satisfies ReadonlyArray<readonly [MarketplaceEventType, string]>;

beforeEach(() => {
  vi.clearAllMocks();
  analyticsMocks.hasDatabaseConfig.mockReturnValue(true);
  analyticsMocks.insert.mockResolvedValue({ error: null });
  analyticsMocks.from.mockReturnValue({ insert: analyticsMocks.insert });
  analyticsMocks.getServiceClient.mockReturnValue({ from: analyticsMocks.from });
});

describe("marketplace analytics database contract", () => {
  it.each(databaseNameCases)("maps %s to analytics_events.event_name=%s", async (eventType, databaseEventName) => {
    await trackMarketplaceEvent({
      eventType,
      listingId: "listing-123",
      categoryId: "category-456",
      subcategoryId: "subcategory-789",
    });

    expect(analyticsMocks.getServiceClient).toHaveBeenCalledOnce();
    expect(analyticsMocks.from).toHaveBeenCalledWith("analytics_events");
    expect(analyticsMocks.insert).toHaveBeenCalledWith({
      event_name: databaseEventName,
      listing_id: "listing-123",
      category_id: "category-456",
      subcategory_id: "subcategory-789",
      metadata: {},
    });
    expect(analyticsMocks.insert.mock.calls[0][0]).not.toHaveProperty("event_type");
  });
});
