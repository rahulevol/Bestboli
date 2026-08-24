import { beforeEach, describe, expect, it } from "vitest";
import { getLeaderboard, getListingById } from "@/lib/data/public-repository";
import { createMarketplaceSubmission, resetLocalMarketplaceState } from "@/lib/marketplace/submissions";
import { resetLocalPaymentState } from "@/lib/payments/store";
import { storeImageUpload } from "@/lib/storage";
import { validPngFile } from "../helpers/images";

describe("automatic-payment marketplace submissions", () => {
  beforeEach(() => {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    process.env.PAYMENT_PROVIDER = "test";
    process.env.REQUIRE_LISTING_APPROVAL = "false";
    resetLocalPaymentState();
    resetLocalMarketplaceState();
  });

  async function submitProduct(name: string) {
    const image = await storeImageUpload(await validPngFile("product.png", 800), "product-image");
    return createMarketplaceSubmission({
      listingType: "product",
      productName: name,
      brandName: "Harriman House",
      categorySlug: "books",
      subcategorySlug: "personal-finance",
      shortDescription: "A clearly fictional test listing for automatic payment validation.",
      productImageUrl: image.url!,
      productImagePath: image.path,
      productUrl: "https://example.com/book",
      bidTargetInr: "500",
      email: "seller@example.com",
      shippingIndia: true,
    });
  }

  it("creates a Razorpay bid intent without changing ranking before capture", async () => {
    const view = await submitProduct("The Psychology of Money");
    expect(view.pendingBid).toMatchObject({ paymentMethod: "razorpay", status: "AWAITING_PAYMENT", amount: 50_000 });
    expect((await getListingById(view.listing.id))?.allTimeTotal).toBe(0);
    expect((await getLeaderboard("all-time", 1)).entries.some((entry) => entry.id === view.listing.id)).toBe(false);
  });

  it("rejects forged product-image references and private destinations", async () => {
    const base = {
      listingType: "product" as const,
      productName: "Secure Image Product",
      brandName: "Test Brand",
      categorySlug: "books",
      subcategorySlug: "personal-finance",
      shortDescription: "A fictional product used to exercise submission security checks.",
      bidTargetInr: "500",
      email: "seller@example.com",
      shippingIndia: true,
    };
    await expect(createMarketplaceSubmission({
      ...base,
      productImageUrl: "https://attacker.example/product.png",
      productImagePath: "products/unassigned/11111111-1111-4111-8111-111111111111.png",
      productUrl: "https://example.com/product",
    })).rejects.toThrow(/secure upload service/i);
    await expect(createMarketplaceSubmission({
      ...base,
      productImageUrl: "/api/uploads/local/11111111-1111-4111-8111-111111111111.png",
      productImagePath: "local:11111111-1111-4111-8111-111111111111.png",
      productUrl: "http://169.254.169.254/latest/meta-data",
    })).rejects.toThrow(/public destination/i);
  });

  it("normalizes an exact brand relationship without fuzzy-merging unrelated names", async () => {
    const view = await submitProduct("Brand Relationship Product");
    expect(view.listing.brand?.name).toBe("Harriman House");
    expect(view.listing.product?.brandName).toBe("Harriman House");
  });
});
