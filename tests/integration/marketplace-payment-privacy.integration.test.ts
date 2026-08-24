import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMarketplaceSubmission, getPendingBidById, getPendingBidByReference, resetLocalMarketplaceState } from "@/lib/marketplace/submissions";
import { resetLocalPaymentState } from "@/lib/payments/store";

beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
  vi.stubEnv("DEMO_MODE", "true");
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("PAYMENT_PROVIDER", "test");
  vi.stubEnv("REQUIRE_LISTING_APPROVAL", "false");
  resetLocalPaymentState();
  resetLocalMarketplaceState();
});

afterEach(() => {
  resetLocalPaymentState();
  resetLocalMarketplaceState();
  vi.unstubAllEnvs();
});

describe("automatic payment public privacy", () => {
  it("keeps submitter contact data out of public bid reads", async () => {
    const view = await createMarketplaceSubmission({
      listingType: "website",
      productName: "Privacy Test Website",
      categorySlug: "other",
      shortDescription: "A fictional listing used only for payment privacy validation.",
      websiteUrl: "https://example.com/privacy-test",
      bidTargetInr: "500",
      email: "private.seller@example.com",
      phone: "+91 98765 43210",
    });

    const [publicById, publicByReference, privateView] = await Promise.all([
      getPendingBidById(view.pendingBid.id),
      getPendingBidByReference(view.pendingBid.paymentReference),
      getPendingBidById(view.pendingBid.id, true),
    ]);

    expect(privateView?.pendingBid).toMatchObject({
      payerEmail: "private.seller@example.com",
      payerPhone: "+91 98765 43210",
      paymentMethod: "razorpay",
    });
    for (const publicView of [publicById, publicByReference]) {
      expect(publicView?.pendingBid).toMatchObject({ payerEmail: "", payerPhone: null, paymentMethod: "razorpay" });
      const serialized = JSON.stringify(publicView);
      expect(serialized).not.toContain("private.seller@example.com");
      expect(serialized).not.toContain("98765");
      expect(serialized).not.toContain("providerPaymentId");
    }
  });
});
