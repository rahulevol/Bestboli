import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  select: vi.fn(),
  mapListing: vi.fn(),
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
  mapListing: mocks.mapListing,
}));

import { getPendingBidById } from "@/lib/marketplace/submissions";

beforeEach(() => {
  mocks.from.mockReset();
  mocks.select.mockReset();
  mocks.mapListing.mockReset();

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

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("pending bid query contract", () => {
  it("selects the payment through its pending-bid foreign key", async () => {
    await expect(getPendingBidById("11111111-1111-4111-8111-111111111111")).resolves.toBeNull();

    const projection = String(mocks.select.mock.calls[0]?.[0]);
    expect(projection).toContain("payments:payments!payments_pending_bid_id_fkey(");
    expect(projection).not.toContain(", payments(");
  });

  it("preserves genuine Razorpay Test Mode on a persisted payment page", async () => {
    vi.stubEnv("NEXT_PUBLIC_RAZORPAY_KEY_ID", "rzp_test_preview_key");
    mocks.mapListing.mockReturnValue({
      id: "listing-test-mode",
      moderationStatus: "approved",
      allTimeTotal: 10_000,
    });
    const maybeSingle = vi.fn().mockResolvedValue({
      data: {
        id: "pending-test-mode",
        listing_id: "listing-test-mode",
        submission_id: "submission-test-mode",
        amount: 10_000,
        target_total: 10_000,
        currency: "INR",
        payment_method: "razorpay",
        payment_reference: "BID-TESTMODE",
        payer_email: "payer@example.com",
        payer_phone: null,
        status: "AWAITING_PAYMENT",
        created_at: "2026-08-25T00:00:00.000Z",
        approved_payment_id: null,
        listings: { id: "listing-test-mode" },
        payments: [{
          id: "payment-test-mode",
          provider: "razorpay",
          provider_order_id: "order_test_mode",
          currency: "INR",
          amount: 10_000,
          status: "pending",
          provider_status: "created",
          internal_reference: "BID-TESTMODE",
          captured_at: null,
          raw_metadata: {},
        }],
      },
      error: null,
    });
    mocks.select.mockReturnValue({ eq: vi.fn(() => ({ maybeSingle })) });

    const view = await getPendingBidById("pending-test-mode");

    expect(view?.payment).toMatchObject({
      keyId: "rzp_test_preview_key",
      isTest: true,
      isSimulated: false,
    });
  });
});
