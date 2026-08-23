import { getServiceClient, hasDatabaseConfig, mapListing } from "@/lib/data/public-repository";
import { log } from "@/lib/logger";
import { fetchPublicMetadata } from "@/lib/metadata/fetch-metadata";

export async function getAdminOverview(search = "") {
  if (!hasDatabaseConfig()) return { listings: [], payments: [], activity: [] };
  const client = getServiceClient();
  let listingsQuery = client.from("listings").select("*, categories(*)").order("updated_at", { ascending: false }).limit(100);
  if (search) listingsQuery = listingsQuery.or(`display_name.ilike.%${search.replace(/[%_,]/g, "")}%,domain.ilike.%${search.replace(/[%_,]/g, "")}%`);
  const [listingsResult, paymentsResult, activityResult] = await Promise.all([
    listingsQuery,
    client.from("payments").select("id,listing_id,provider,provider_order_id,provider_payment_id,currency,amount,status,created_at,captured_at,listings(display_name)").order("created_at", { ascending: false }).limit(100),
    client.from("moderation_logs").select("id,listing_id,action,reason,created_at,listings(display_name)").order("created_at", { ascending: false }).limit(50),
  ]);
  const error = listingsResult.error || paymentsResult.error || activityResult.error;
  if (error) throw new Error(`Admin query failed: ${error.message}`);
  return { listings: (listingsResult.data || []).map((row) => mapListing(row as Record<string, unknown>)), payments: paymentsResult.data || [], activity: activityResult.data || [] };
}

export async function moderateListing(listingId: string, input: { status?: "active" | "suspended" | "removed"; categoryId?: string; reason: string; refreshMetadata?: boolean }) {
  if (!hasDatabaseConfig()) throw new Error("Database is not configured.");
  const client = getServiceClient();
  const { data: listing, error: lookupError } = await client.from("listings").select("*").eq("id", listingId).single();
  if (lookupError) throw new Error(`Listing lookup failed: ${lookupError.message}`);
  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (input.status) updates.status = input.status;
  if (input.categoryId) updates.category_id = input.categoryId;
  if (input.refreshMetadata) {
    const metadata = await fetchPublicMetadata(String(listing.destination_url));
    updates.display_name = metadata.title; updates.description = metadata.description; updates.favicon_url = metadata.faviconUrl;
  }
  const { error: updateError } = await client.from("listings").update(updates).eq("id", listingId);
  if (updateError) throw new Error(`Listing update failed: ${updateError.message}`);
  const action = input.refreshMetadata ? "metadata_refreshed" : input.categoryId ? "category_changed" : `status_${input.status}`;
  const { error: logError } = await client.from("moderation_logs").insert({ listing_id: listingId, action, reason: input.reason });
  if (logError) throw new Error(`Moderation log failed: ${logError.message}`);
  log("info", "moderation_event", { listingId, action });
}
