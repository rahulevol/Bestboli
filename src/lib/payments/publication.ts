import "server-only";
import { getServiceClient } from "@/lib/data/public-repository";
import type { RazorpayFulfillmentResult } from "@/lib/payments/store";

type ListingPublicationState = {
  id: string;
  status: string;
  moderation_status: string;
  all_time_total: number;
};

function firstRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  if (!Array.isArray(value)) return null;
  const first = value.find((entry) => entry && typeof entry === "object" && !Array.isArray(entry));
  return first ? first as Record<string, unknown> : null;
}

/**
 * Reassert the paid-listing publication invariant after every capture, including
 * duplicate webhook deliveries. The database trigger is the primary guard; this
 * call also protects deployments until the latest migration has been applied.
 */
export async function publishEligibleCapturedListing(
  fulfillment: RazorpayFulfillmentResult,
): Promise<RazorpayFulfillmentResult> {
  if (
    fulfillment.status !== "captured"
    || fulfillment.ranking_credited !== true
    || fulfillment.requires_refund === true
    || typeof fulfillment.listing_id !== "string"
    || !fulfillment.listing_id
  ) {
    return fulfillment;
  }

  const client = getServiceClient();
  const { data, error } = await client
    .from("listings")
    .select("id,status,moderation_status,all_time_total")
    .eq("id", fulfillment.listing_id)
    .maybeSingle();
  if (error) throw new Error(`Captured payment publication check failed: ${error.message}`);
  if (!data) throw new Error("Captured payment publication check could not find its listing.");

  const listing = data as ListingPublicationState;
  if (listing.status !== "active" || Number(listing.all_time_total) <= 0) return fulfillment;

  if (listing.moderation_status === "pending") {
    const { error: publicationError } = await client.rpc("moderate_marketplace_listing", {
      p_listing_id: fulfillment.listing_id,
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
    if (publicationError) {
      throw new Error(`Captured payment could not publish its listing: ${publicationError.message}`);
    }
  } else if (listing.moderation_status !== "approved") {
    return fulfillment;
  }

  const { data: statsData, error: statsError } = await client.rpc("get_listing_stats", {
    p_listing_id: fulfillment.listing_id,
  });
  if (statsError) throw new Error(`Published listing rank check failed: ${statsError.message}`);
  const stats = firstRecord(statsData) || {};

  return {
    ...fulfillment,
    visible: true,
    rank: Number(stats.overall_rank || fulfillment.rank || 0) || undefined,
    category_rank: Number(stats.category_rank || fulfillment.category_rank || 0) || undefined,
  };
}
