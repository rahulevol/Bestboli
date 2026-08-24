import { getServiceClient, hasDatabaseConfig } from "@/lib/data/public-repository";
import { log } from "@/lib/logger";

export type MarketplaceEventType =
  | "category_view"
  | "product_view"
  | "outbound_click"
  | "razorpay_checkout_opened"
  | "payment_completed_client"
  | "payment_failed";

const databaseEventNames: Record<MarketplaceEventType, string> = {
  category_view: "category_view",
  product_view: "product_detail_view",
  outbound_click: "outbound_product_click",
  razorpay_checkout_opened: "razorpay_checkout_opened",
  payment_completed_client: "payment_completed_client",
  payment_failed: "payment_failed",
};

export async function trackMarketplaceEvent(input: {
  eventType: MarketplaceEventType;
  listingId?: string;
  categoryId?: string;
  subcategoryId?: string;
}) {
  if (!hasDatabaseConfig()) return;
  const { error } = await getServiceClient().from("analytics_events").insert({
    event_name: databaseEventNames[input.eventType],
    listing_id: input.listingId || null,
    category_id: input.categoryId || null,
    subcategory_id: input.subcategoryId || null,
    metadata: {},
  });
  if (error) log("warn", "marketplace_analytics_failed", { eventType: input.eventType, reason: error.message });
}
