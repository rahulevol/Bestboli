import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { categories, categoryBySlug } from "@/config/categories";
import { allDemoListings, fixtureActivity, fixtureListings, demoModeEnabled, findDemoListingById, findLocalListingByCanonicalKey, findLocalListingBySlug } from "@/lib/data/fixtures";
import { compareListings } from "@/lib/ranking";
import type { ActivityItem, Category, LeaderboardPage, LeaderboardPeriod, Listing } from "@/types/domain";

const PAGE_SIZE = 50;

export const hasDatabaseConfig = () => Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);

let serviceClient: SupabaseClient | null = null;

export function getServiceClient(): SupabaseClient {
  if (!hasDatabaseConfig()) throw new Error("Database is not configured.");
  serviceClient ??= createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { "X-Client-Info": "best-boli-server" } },
  });
  return serviceClient;
}

function mapCategory(value: Record<string, unknown> | null | undefined): Category {
  if (!value) return categories.at(-1)!;
  return {
    id: String(value.id),
    slug: String(value.slug),
    name: String(value.name),
    description: String(value.description || ""),
    createdAt: String(value.created_at),
  };
}

export function mapListing(row: Record<string, unknown>): Listing {
  const relation = Array.isArray(row.categories) ? row.categories[0] : row.categories;
  const daily = Array.isArray(row.listing_daily_totals) ? row.listing_daily_totals[0] : row.listing_daily_totals;
  return {
    id: String(row.id),
    canonicalKey: String(row.canonical_key),
    destinationUrl: String(row.destination_url),
    domain: row.domain ? String(row.domain) : null,
    slug: String(row.slug),
    displayName: String(row.display_name),
    description: row.description ? String(row.description) : null,
    faviconUrl: row.favicon_url ? String(row.favicon_url) : null,
    categoryId: String(row.category_id),
    category: mapCategory(relation as Record<string, unknown> | null),
    allTimeTotal: Number(row.all_time_total || 0),
    todayTotal: Number((daily as Record<string, unknown> | undefined)?.amount || row.today_total || 0),
    clickCount: Number(row.click_count || 0),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    lastBidAt: row.last_bid_at ? String(row.last_bid_at) : null,
    rankAchievedAt: String(row.rank_achieved_at || row.created_at),
    status: row.status as Listing["status"],
  };
}

function fixtureBoard(period: LeaderboardPeriod, page: number, categorySlug?: string): LeaderboardPage {
  const start = (page - 1) * PAGE_SIZE;
  const filtered = allDemoListings()
    .filter((listing) => !categorySlug || listing.category.slug === categorySlug)
    .filter((listing) => period === "all-time" || listing.todayTotal > 0)
    .sort((a, b) => {
      if (period === "today" && a.todayTotal !== b.todayTotal) return b.todayTotal - a.todayTotal;
      return compareListings(a, b);
    });
  return {
    entries: filtered.slice(start, start + PAGE_SIZE).map((listing, index) => ({
      ...listing,
      rank: start + index + 1,
      score: period === "today" ? listing.todayTotal : listing.allTimeTotal,
    })),
    total: filtered.length,
    page,
    pageSize: PAGE_SIZE,
    period,
    categorySlug,
  };
}

export async function getLeaderboard(period: LeaderboardPeriod = "all-time", page = 1, categorySlug?: string): Promise<LeaderboardPage> {
  const safePage = Math.max(1, Math.floor(page));
  if (!hasDatabaseConfig()) return demoModeEnabled() ? fixtureBoard(period, safePage, categorySlug) : { entries: [], total: 0, page: safePage, pageSize: PAGE_SIZE, period, categorySlug };
  const { data, error } = await getServiceClient().rpc("get_leaderboard", {
    p_period: period,
    p_category_slug: categorySlug || null,
    p_limit: PAGE_SIZE,
    p_offset: (safePage - 1) * PAGE_SIZE,
  });
  if (error) throw new Error(`Leaderboard query failed: ${error.message}`);
  const rows = (data || []) as Array<Record<string, unknown>>;
  return {
    entries: rows.map((row) => ({ ...mapListing(row), rank: Number(row.rank), score: Number(row.score) })),
    total: rows.length ? Number(rows[0].total_count) : 0,
    page: safePage,
    pageSize: PAGE_SIZE,
    period,
    categorySlug,
  };
}

export async function getListingBySlug(slug: string): Promise<Listing | null> {
  if (!hasDatabaseConfig()) return demoModeEnabled() ? findLocalListingBySlug(slug) || fixtureListings.find((listing) => listing.slug === slug) || null : null;
  const date = new Date().toISOString().slice(0, 10);
  const { data, error } = await getServiceClient()
    .from("listings")
    .select("*, categories(*), listing_daily_totals(amount,date_utc)")
    .eq("slug", slug)
    .eq("status", "active")
    .eq("listing_daily_totals.date_utc", date)
    .maybeSingle();
  if (error) throw new Error(`Listing query failed: ${error.message}`);
  return data ? mapListing(data as Record<string, unknown>) : null;
}

export async function getListingById(id: string): Promise<Listing | null> {
  if (!hasDatabaseConfig()) return demoModeEnabled() ? findDemoListingById(id) || null : null;
  const date = new Date().toISOString().slice(0, 10);
  const { data, error } = await getServiceClient()
    .from("listings")
    .select("*, categories(*), listing_daily_totals(amount,date_utc)")
    .eq("id", id)
    .eq("listing_daily_totals.date_utc", date)
    .maybeSingle();
  if (error) throw new Error(`Listing lookup failed: ${error.message}`);
  return data ? mapListing(data as Record<string, unknown>) : null;
}

export async function getListingByCanonicalKey(canonicalKey: string): Promise<Listing | null> {
  if (!hasDatabaseConfig()) return demoModeEnabled() ? findLocalListingByCanonicalKey(canonicalKey) || fixtureListings.find((listing) => listing.canonicalKey === canonicalKey) || null : null;
  const { data, error } = await getServiceClient().from("listings").select("*, categories(*)").eq("canonical_key", canonicalKey).maybeSingle();
  if (error) throw new Error(`Listing lookup failed: ${error.message}`);
  return data ? mapListing(data as Record<string, unknown>) : null;
}

export async function getRecentActivity(categorySlug?: string, limit = 8): Promise<ActivityItem[]> {
  if (!hasDatabaseConfig()) {
    return demoModeEnabled()
      ? fixtureActivity.filter((activity) => !categorySlug || fixtureListings.find((listing) => listing.id === activity.listingId)?.category.slug === categorySlug).slice(0, limit)
      : [];
  }
  let query = getServiceClient()
    .from("activity")
    .select("id, listing_id, amount_added, new_total, rank_snapshot, created_at, listings!inner(slug,display_name,categories!inner(slug))")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (categorySlug) query = query.eq("listings.categories.slug", categorySlug);
  const { data, error } = await query;
  if (error) throw new Error(`Activity query failed: ${error.message}`);
  return (data || []).map((row: Record<string, unknown>) => {
    const listing = (Array.isArray(row.listings) ? row.listings[0] : row.listings) as Record<string, unknown>;
    return {
      id: String(row.id), listingId: String(row.listing_id), listingSlug: String(listing.slug), listingName: String(listing.display_name),
      amountAdded: Number(row.amount_added), newTotal: Number(row.new_total), rankSnapshot: Number(row.rank_snapshot), createdAt: String(row.created_at),
    };
  });
}

export async function getCategories(): Promise<Category[]> {
  if (!hasDatabaseConfig()) return categories;
  const { data, error } = await getServiceClient().from("categories").select("*").order("name");
  if (error) throw new Error(`Category query failed: ${error.message}`);
  return (data || []).map((row) => mapCategory(row));
}

export async function getCategory(slug: string): Promise<Category | null> {
  if (!hasDatabaseConfig()) return categoryBySlug(slug) || null;
  const { data, error } = await getServiceClient().from("categories").select("*").eq("slug", slug).maybeSingle();
  if (error) throw new Error(`Category query failed: ${error.message}`);
  return data ? mapCategory(data) : null;
}

export async function getListingStats(listing: Listing) {
  if (!hasDatabaseConfig()) {
    const all = allDemoListings().filter((item) => item.status === "active").sort(compareListings);
    const inCategory = all.filter((item) => item.categoryId === listing.categoryId);
    return {
      overallRank: all.findIndex((item) => item.id === listing.id) + 1,
      totalEntries: all.length,
      categoryRank: inCategory.findIndex((item) => item.id === listing.id) + 1,
      totalInCategory: inCategory.length,
    };
  }
  const { data, error } = await getServiceClient().rpc("get_listing_stats", { p_listing_id: listing.id });
  if (error) throw new Error(`Listing stats query failed: ${error.message}`);
  const value = (Array.isArray(data) ? data[0] : data) as Record<string, unknown>;
  return {
    overallRank: Number(value.overall_rank), totalEntries: Number(value.total_entries),
    categoryRank: Number(value.category_rank), totalInCategory: Number(value.total_in_category),
  };
}
