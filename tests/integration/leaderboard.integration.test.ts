import { beforeEach, describe, expect, it } from "vitest";
import { createCheckout } from "@/lib/checkout";
import { getLeaderboard } from "@/lib/data/public-repository";
import { fulfillPayment, getPaymentById, resetLocalPaymentState } from "@/lib/payments/store";

describe("leaderboards", () => {
  beforeEach(() => { process.env.PAYMENT_PROVIDER = "test"; delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SERVICE_ROLE_KEY; resetLocalPaymentState(); });

  it("prevents duplicate listings after normalization", async () => {
    const first = await createCheckout({ destination: "@DuplicateProof", categorySlug: "developer-tools", targetTotal: "5" });
    await fulfillPayment({ paymentId: first.paymentId, providerPaymentId: "pay_dup", providerEventId: "evt_dup", eventType: "payment.captured", payloadHash: "dup" });
    const second = await createCheckout({ destination: "https://x.com/duplicateproof", categorySlug: "developer-tools", targetTotal: "7" });
    expect(second.listing.id).toBe(first.listing.id);
    expect(second.payableAmount).toBe(200);
  });

  it("updates all-time, today, and category boards after capture", async () => {
    const checkout = await createCheckout({ destination: "@BoardProof", categorySlug: "developer-tools", targetTotal: "5000" });
    expect((await getPaymentById(checkout.paymentId))?.status).toBe("pending");
    await fulfillPayment({ paymentId: checkout.paymentId, providerPaymentId: "pay_board", providerEventId: "evt_board", eventType: "payment.captured", payloadHash: "board" });
    const [allTime, today, category] = await Promise.all([getLeaderboard("all-time", 1), getLeaderboard("today", 1), getLeaderboard("all-time", 1, "developer-tools")]);
    expect(allTime.entries[0].displayName).toBe("@BoardProof");
    expect(today.entries[0].displayName).toBe("@BoardProof");
    expect(category.entries.some((entry) => entry.displayName === "@BoardProof")).toBe(true);
  });
});
