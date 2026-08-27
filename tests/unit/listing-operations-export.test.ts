import { describe, expect, it } from "vitest";
import { buildListingOperationsRows, listingOperationsCsv, liveListingOperationsRows } from "@/lib/operations/listing-sheet";

describe("listing operations spreadsheet export", () => {
  it("shows visibility and payment failures while ranking only public paid listings", () => {
    const rows = buildListingOperationsRows([
      { id: "listing-1", display_name: "Live listing", listing_type: "website", destination_url: "https://one.example", domain: "one.example", status: "active", moderation_status: "approved", verified: false, all_time_total: 11_000, click_count: 4, rank_achieved_at: "2026-08-27T01:00:00Z", created_at: "2026-08-27T00:00:00Z", updated_at: "2026-08-27T01:00:00Z", categories: { name: "Websites" } },
      { id: "listing-2", display_name: "Hidden paid listing", listing_type: "website", destination_url: "https://two.example", domain: "two.example", status: "active", moderation_status: "pending", verified: false, all_time_total: 12_000, click_count: 0, rank_achieved_at: "2026-08-27T02:00:00Z", created_at: "2026-08-27T02:00:00Z", updated_at: "2026-08-27T02:00:00Z", categories: [{ name: "Websites" }] },
    ], [
      { id: "payment-2", listing_id: "listing-2", provider: "razorpay", amount: 12_000, status: "captured", needs_attention: false, raw_metadata: { ranking_credited: true, requires_refund: false }, created_at: "2026-08-27T02:00:00Z", captured_at: "2026-08-27T02:01:00Z" },
      { id: "payment-1", listing_id: "listing-1", payer_email: "payer@example.com", provider: "razorpay", amount: 11_000, status: "captured", needs_attention: false, raw_metadata: { ranking_credited: true, requires_refund: false }, created_at: "2026-08-27T01:00:00Z", captured_at: "2026-08-27T01:01:00Z" },
    ], [
      { id: "submission-2", listing_id: "listing-2", submitter_email: "hidden@example.com", created_at: "2026-08-27T02:00:00Z" },
      { id: "submission-1", listing_id: "listing-1", submitter_email: "owner@example.com", created_at: "2026-08-27T01:00:00Z" },
    ]);

    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ listingId: "listing-1", submitterEmail: "owner@example.com", payerEmail: "payer@example.com", operationalStatus: "Live", currentRank: 1, sponsoredTotalInr: 110, rankingCredited: true });
    expect(rows[1]).toMatchObject({ listingId: "listing-2", submitterEmail: "hidden@example.com", operationalStatus: "Paid — hidden pending approval", currentRank: null, paymentStatus: "captured" });
    expect(liveListingOperationsRows(rows).map((row) => row.listingId)).toEqual(["listing-1"]);
  });

  it("explains an order awaiting customer payment without treating it as a live listing", () => {
    const [row] = buildListingOperationsRows([
      { id: "listing-pending", display_name: "Pending checkout", listing_type: "website", destination_url: "https://pending.example", domain: "pending.example", status: "active", moderation_status: "approved", verified: false, all_time_total: 0, click_count: 0, created_at: "2026-08-27T00:00:00Z", updated_at: "2026-08-27T00:00:00Z", categories: { name: "Websites" } },
    ], [
      { id: "payment-pending", listing_id: "listing-pending", provider: "razorpay", provider_order_id: "order_pending", provider_status: "created", amount: 10_300, status: "pending", expires_at: "2026-08-27T00:30:00Z", raw_metadata: { ranking_credited: false }, created_at: "2026-08-27T00:00:00Z" },
    ]);

    expect(row).toMatchObject({
      operationalStatus: "Awaiting customer payment",
      paymentOutcome: "Awaiting customer payment — no capture confirmed",
      paymentProviderStatus: "created",
      paymentExpiresAt: "2026-08-27T00:30:00Z",
      currentRank: null,
    });
    expect(liveListingOperationsRows([row])).toEqual([]);
  });

  it("neutralizes spreadsheet formulas while preserving numeric columns", () => {
    const [row] = buildListingOperationsRows([
      { id: "listing-formula", display_name: "=IMPORTXML(\"https://attacker.example\")", listing_type: "website", destination_url: "https://safe.example", domain: "safe.example", status: "active", moderation_status: "approved", verified: false, all_time_total: 10_000, click_count: 0, rank_achieved_at: "2026-08-27T01:00:00Z", created_at: "2026-08-27T00:00:00Z", updated_at: "2026-08-27T01:00:00Z", categories: { name: "Websites" } },
    ], []);
    const csv = listingOperationsCsv([row]);

    expect(csv).toContain("'=IMPORTXML");
    expect(csv).toContain(",100,");
    expect(csv).not.toContain('\",\"=IMPORTXML');
  });

  it("formula-escapes contact emails before a spreadsheet consumes them", () => {
    const [row] = buildListingOperationsRows([
      { id: "listing-email", display_name: "Safe listing", listing_type: "website", destination_url: "https://safe.example", domain: "safe.example", status: "active", moderation_status: "approved", verified: false, all_time_total: 10_000, click_count: 0, rank_achieved_at: "2026-08-27T01:00:00Z", created_at: "2026-08-27T00:00:00Z", updated_at: "2026-08-27T01:00:00Z", categories: { name: "Websites" } },
    ], [
      { id: "payment-email", listing_id: "listing-email", payer_email: "+malicious@example.com", amount: 10_000, status: "captured", created_at: "2026-08-27T01:00:00Z" },
    ], [
      { id: "submission-email", listing_id: "listing-email", submitter_email: "=malicious@example.com", created_at: "2026-08-27T00:00:00Z" },
    ]);

    const csv = listingOperationsCsv([row]);
    expect(csv).toContain("'=malicious@example.com");
    expect(csv).toContain("'+malicious@example.com");
  });
});
