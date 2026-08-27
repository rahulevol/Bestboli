import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("@/lib/data/public-repository", () => ({
  getServiceClient: () => ({ from: mocks.from, rpc: mocks.rpc }),
}));

import { publishEligibleCapturedListing } from "@/lib/payments/publication";

const FULFILLMENT = {
  payment_id: "11111111-1111-4111-8111-111111111111",
  listing_id: "22222222-2222-4222-8222-222222222222",
  status: "captured",
  ranking_credited: true,
  requires_refund: false,
  visible: false,
};

function listingLookup(value: Record<string, unknown> | null, error: { message: string } | null = null) {
  const maybeSingle = vi.fn().mockResolvedValue({ data: value, error });
  const eq = vi.fn(() => ({ maybeSingle }));
  const select = vi.fn(() => ({ eq }));
  mocks.from.mockReturnValue({ select });
  return { select, eq, maybeSingle };
}

beforeEach(() => {
  mocks.from.mockReset();
  mocks.rpc.mockReset();
});

describe("paid listing publication invariant", () => {
  it("atomically approves a pending listing after a valid captured ranking credit", async () => {
    listingLookup({
      id: FULFILLMENT.listing_id,
      status: "active",
      moderation_status: "pending",
      all_time_total: 11_000,
    });
    mocks.rpc
      .mockResolvedValueOnce({ data: { action: "moderation_approved" }, error: null })
      .mockResolvedValueOnce({ data: [{ overall_rank: 1, category_rank: 1 }], error: null });

    const result = await publishEligibleCapturedListing(FULFILLMENT);

    expect(mocks.rpc).toHaveBeenNthCalledWith(1, "moderate_marketplace_listing", {
      p_listing_id: FULFILLMENT.listing_id,
      p_admin_identity: "system:razorpay",
      p_reason: "Automatically published after a verified Razorpay capture.",
      p_status: null,
      p_moderation_status: "approved",
      p_verified: null,
      p_update_category: false,
      p_category_id: null,
      p_update_subcategory: false,
      p_subcategory_id: null,
      p_refresh_metadata: false,
      p_metadata_display_name: null,
      p_metadata_description: null,
      p_metadata_favicon_url: null,
    });
    expect(mocks.rpc).toHaveBeenNthCalledWith(2, "get_listing_stats", {
      p_listing_id: FULFILLMENT.listing_id,
    });
    expect(result).toMatchObject({ visible: true, rank: 1, category_rank: 1 });
  });

  it("rechecks rank without adding another moderation event for an approved duplicate delivery", async () => {
    listingLookup({
      id: FULFILLMENT.listing_id,
      status: "active",
      moderation_status: "approved",
      all_time_total: 11_000,
    });
    mocks.rpc.mockResolvedValueOnce({ data: [{ overall_rank: 2, category_rank: 1 }], error: null });

    const result = await publishEligibleCapturedListing({ ...FULFILLMENT, duplicate: true });

    expect(mocks.rpc).toHaveBeenCalledOnce();
    expect(mocks.rpc).toHaveBeenCalledWith("get_listing_stats", { p_listing_id: FULFILLMENT.listing_id });
    expect(result).toMatchObject({ visible: true, rank: 2, category_rank: 1 });
  });

  it("never publishes a rejected or refund-required payment", async () => {
    const refundResult = await publishEligibleCapturedListing({ ...FULFILLMENT, requires_refund: true });
    expect(refundResult.visible).toBe(false);
    expect(mocks.from).not.toHaveBeenCalled();

    listingLookup({
      id: FULFILLMENT.listing_id,
      status: "active",
      moderation_status: "rejected",
      all_time_total: 11_000,
    });
    const rejectedResult = await publishEligibleCapturedListing(FULFILLMENT);
    expect(rejectedResult.visible).toBe(false);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("fails the delivery when publication fails so Razorpay can retry it", async () => {
    listingLookup({
      id: FULFILLMENT.listing_id,
      status: "active",
      moderation_status: "pending",
      all_time_total: 11_000,
    });
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: "temporary database error" } });

    await expect(publishEligibleCapturedListing(FULFILLMENT)).rejects.toThrow(
      "Captured payment could not publish its listing: temporary database error",
    );
  });
});
