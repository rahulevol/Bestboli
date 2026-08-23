import { beforeEach, describe, expect, it } from "vitest";
import { categories } from "@/config/categories";
import { createCheckout } from "@/lib/checkout";
import { getListingByCanonicalKey } from "@/lib/data/public-repository";
import { createListingForCheckout, createPendingPayment, fulfillPayment, resetLocalPaymentState } from "@/lib/payments/store";

describe("payment settlement integration", () => {
  beforeEach(() => { process.env.PAYMENT_PROVIDER = "test"; delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SERVICE_ROLE_KEY; resetLocalPaymentState(); });

  it("creates a listing and server-calculated checkout", async () => {
    const checkout = await createCheckout({ destination: "@SettlementProof", categorySlug: "developer-tools", targetTotal: "25" });
    expect(checkout.payableAmount).toBe(2_500);
    expect(checkout.currency).toBe("INR");
    expect(checkout.isTest).toBe(true);
    expect(await getListingByCanonicalKey("x:@settlementproof")).not.toBeNull();
  });

  it("credits a captured payment exactly once when the webhook is replayed", async () => {
    const category = categories[4];
    const listing = await createListingForCheckout({ canonicalKey: "x:@idempotent", destinationUrl: "https://x.com/idempotent", domain: "x.com", slug: "idempotent-test", displayName: "@idempotent", description: null, faviconUrl: null, categoryId: category.id });
    const payment = await createPendingPayment({ listingId: listing.id, provider: "test", providerOrderId: "order_idempotent", currency: "INR", amount: 5_000, targetTotal: 5_000 });
    const first = await fulfillPayment({ paymentId: payment.id, providerPaymentId: "pay_1", providerEventId: "evt_1", eventType: "payment.captured", payloadHash: "hash" });
    const replay = await fulfillPayment({ paymentId: payment.id, providerPaymentId: "pay_1", providerEventId: "evt_1", eventType: "payment.captured", payloadHash: "hash" });
    expect(first).toMatchObject({ duplicate: false, newTotal: 5_000 });
    expect(replay).toEqual({ duplicate: true });
    expect((await getListingByCanonicalKey("x:@idempotent"))?.allTimeTotal).toBe(5_000);
  });

  it("serializes two simultaneous successful payments without losing either", async () => {
    const category = categories[4];
    const listing = await createListingForCheckout({ canonicalKey: "x:@concurrent", destinationUrl: "https://x.com/concurrent", domain: "x.com", slug: "concurrent-test", displayName: "@concurrent", description: null, faviconUrl: null, categoryId: category.id });
    const [a, b] = await Promise.all([
      createPendingPayment({ listingId: listing.id, provider: "test", providerOrderId: "order_a", currency: "INR", amount: 5_000, targetTotal: 5_000 }),
      createPendingPayment({ listingId: listing.id, provider: "test", providerOrderId: "order_b", currency: "INR", amount: 7_000, targetTotal: 7_000 }),
    ]);
    await Promise.all([
      fulfillPayment({ paymentId: a.id, providerPaymentId: "pay_a", providerEventId: "evt_a", eventType: "payment.captured", payloadHash: "a" }),
      fulfillPayment({ paymentId: b.id, providerPaymentId: "pay_b", providerEventId: "evt_b", eventType: "payment.captured", payloadHash: "b" }),
    ]);
    const settled = await getListingByCanonicalKey("x:@concurrent");
    expect(settled?.allTimeTotal).toBe(12_000);
    expect(settled?.todayTotal).toBe(12_000);
  });

  it("does not accept a client-supplied payable amount", async () => {
    const payload = { destination: "@tamperproof", categorySlug: "developer-tools", targetTotal: "5", payableAmount: 1 };
    const checkout = await createCheckout(payload);
    expect(checkout.payableAmount).toBe(500);
  });
});
