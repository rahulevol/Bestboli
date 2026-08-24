import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  categories,
  categoryBySlug,
  subcategories,
  subcategoryBySlug,
  subcategoriesForCategory,
} from "@/config/categories";
import {
  allDemoListings,
  demoModeEnabled,
  findDemoBrandBySlug,
  findDemoListingByCanonicalKey,
  findDemoListingById,
  findDemoListingBySlug,
  fixtureActivity,
} from "@/lib/data/fixtures";
import { compareListings } from "@/lib/ranking";
import type {
  ActivityItem,
  BrandProfile,
  Category,
  LeaderboardPage,
  LeaderboardPeriod,
  Listing,
  ListingType,
  MarketplaceFilters,
  MarketplacePage,
  ProductDetails,
  Subcategory,
} from "@/types/domain";

const PAGE_SIZE = 50;
const MARKETPLACE_PAGE_SIZE = 24;
const FALLBACK_MARKETPLACE_SCAN_LIMIT = 1_000;
const STATS_PAGE_SIZE = 1_000;
const STATS_SCAN_LIMIT = 10_000;
const FALLBACK_TIMESTAMP = "1970-01-01T00:00:00.000Z";

const PUBLIC_LISTING_FIELDS = "id,canonical_key,destination_url,domain,slug,display_name,description,favicon_url,category_id,all_time_total,click_count,created_at,updated_at,last_bid_at,rank_achieved_at,status";
const EXPANDED_LISTING_SELECT = `${PUBLIC_LISTING_FIELDS},listing_type,subcategory_id,brand_id,primary_image_url,verified,moderation_status,legacy_migrated,categories(id,slug,name,description,icon,display_order,active,created_at),subcategories(id,category_id,slug,name,description,display_order,active,created_at),brands(id,slug,name,normalized_name,description,logo_url,website_url,instagram_url,verified,created_at,updated_at),products(listing_id,product_name,brand_name,long_description,product_image_url,additional_images,product_url,seller_url,instagram_url,amazon_url,flipkart_url,website_url,contact_destination,price,discounted_price,currency,availability_status,location,shipping_india),listing_daily_totals(amount,date_utc)`;
const LEGACY_LISTING_SELECT = `${PUBLIC_LISTING_FIELDS},categories(id,slug,name,description,created_at),listing_daily_totals(amount,date_utc)`;

const listingTypes = new Set<ListingType>(["brand", "product", "website", "app", "service", "creator", "other"]);
const marketplaceSorts = new Set<NonNullable<MarketplaceFilters["sort"]>>(["highest-bid", "today", "trending", "newest", "most-clicked"]);

type UnknownRecord = Record<string, unknown>;
type DatabaseError = { code?: string; message?: string; details?: string; hint?: string };

export interface MarketplaceStats {
  listingCount: number;
  productCount: number;
  brandCount: number;
  totalVerifiedSpend: number;
}

export interface ListingStats {
  overallRank: number;
  totalEntries: number;
  categoryRank: number;
  totalInCategory: number;
  subcategoryRank: number;
  totalInSubcategory: number;
}

const getSupabaseServerKey = () => process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

export const hasDatabaseConfig = () => Boolean(process.env.SUPABASE_URL && getSupabaseServerKey());

let serviceClient: SupabaseClient | null = null;

export function getServiceClient(): SupabaseClient {
  if (!hasDatabaseConfig()) throw new Error("Database is not configured.");
  serviceClient ??= createClient(process.env.SUPABASE_URL!, getSupabaseServerKey()!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { "X-Client-Info": "best-boli-server" } },
  });
  return serviceClient;
}

function isRecord(value: unknown): value is UnknownRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function firstRecord(value: unknown): UnknownRecord | null {
  if (isRecord(value)) return value;
  if (!Array.isArray(value)) return null;
  return value.find(isRecord) || null;
}

function recordRows(value: unknown): UnknownRecord[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function relation(row: UnknownRecord, ...keys: string[]): UnknownRecord | null {
  for (const key of keys) {
    const value = firstRecord(row[key]);
    if (value) return value;
  }
  return null;
}

function hasOwn(row: UnknownRecord, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(row, key);
}

function text(value: unknown, fallback = ""): string {
  if (typeof value === "string" && value.trim()) return value;
  if (typeof value === "number" || typeof value === "bigint") return String(value);
  return fallback;
}

function nullableText(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function safeHttpUrl(value: unknown): string | null {
  const candidate = nullableText(value);
  if (!candidate) return null;
  try {
    const url = new URL(candidate);
    return ["http:", "https:"].includes(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
}

function safeImageUrl(value: unknown): string | null {
  const candidate = nullableText(value);
  if (!candidate) return null;
  if (candidate.startsWith("/") && !candidate.startsWith("//")) return candidate;
  return safeHttpUrl(candidate);
}

function safeInteger(value: unknown, fallback = 0): number {
  if (value === null || value === undefined || value === "") return fallback;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : fallback;
}

function boundedPositiveInteger(value: unknown, fallback: number, maximum: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(maximum, Math.max(1, Math.floor(parsed))) : fallback;
}

function nullableMoney(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

function booleanValue(value: unknown, fallback = false): boolean {
  if (typeof value === "boolean") return value;
  if (value === "true" || value === 1 || value === "1") return true;
  if (value === "false" || value === 0 || value === "0") return false;
  return fallback;
}

function stringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((entry): entry is string => typeof entry === "string" && Boolean(entry.trim()));
  if (typeof value !== "string" || !value.trim()) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((entry): entry is string => typeof entry === "string" && Boolean(entry.trim())) : [];
  } catch {
    return [];
  }
}

function slugify(value: string): string {
  return value.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "listing";
}

function missingDatabaseObject(error: unknown): boolean {
  const value = error as DatabaseError | null;
  if (["42P01", "42703", "42883", "PGRST200", "PGRST202", "PGRST204"].includes(value?.code || "")) return true;
  const message = `${value?.message || ""} ${value?.details || ""}`.toLowerCase();
  return message.includes("does not exist") || message.includes("could not find") || message.includes("schema cache") || message.includes("relationship");
}

function todayIndia(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function mapCategory(value: UnknownRecord | null | undefined, fallbackId?: string): Category {
  const configured = categories.find((entry) => entry.id === fallbackId || entry.id === text(value?.id) || entry.slug === text(value?.slug));
  const fallback = configured || categories.at(-1)!;
  return {
    id: text(value?.id, fallbackId || fallback.id),
    slug: text(value?.slug, fallback.slug),
    name: text(value?.name, fallback.name),
    description: text(value?.description, fallback.description),
    icon: nullableText(value?.icon) ?? fallback.icon,
    displayOrder: safeInteger(value?.display_order, fallback.displayOrder),
    active: booleanValue(value?.active, fallback.active),
    createdAt: text(value?.created_at, fallback.createdAt || FALLBACK_TIMESTAMP),
  };
}

function categoryRecord(row: UnknownRecord): UnknownRecord | null {
  const nested = relation(row, "categories", "category");
  if (nested) return nested;
  if (!hasOwn(row, "category_slug") && !hasOwn(row, "category_name")) return null;
  return {
    id: row.category_id,
    slug: row.category_slug,
    name: row.category_name,
    description: row.category_description,
    icon: row.category_icon,
    display_order: row.category_display_order,
    active: row.category_active,
    created_at: row.category_created_at,
  };
}

function mapSubcategory(value: UnknownRecord, category: Category, fallbackId?: string): Subcategory {
  const configuredCategory = categories.find((entry) => entry.id === category.id || entry.slug === category.slug);
  const configured = (configuredCategory ? subcategoryBySlug(configuredCategory.id, text(value.slug)) : undefined)
    || subcategories.find((entry) => entry.id === fallbackId || entry.id === text(value.id));
  return {
    id: text(value.id, fallbackId || configured?.id || `subcategory-${text(value.slug, "unknown")}`),
    categoryId: text(value.category_id, category.id),
    slug: text(value.slug, configured?.slug || "other"),
    name: text(value.name, configured?.name || "Other"),
    description: text(value.description, configured?.description || ""),
    displayOrder: safeInteger(value.display_order, configured?.displayOrder || 0),
    active: booleanValue(value.active, configured?.active ?? true),
    createdAt: text(value.created_at, configured?.createdAt || FALLBACK_TIMESTAMP),
  };
}

function subcategoryRecord(row: UnknownRecord): UnknownRecord | null {
  const nested = relation(row, "subcategories", "subcategory");
  if (nested) return nested;
  if (!hasOwn(row, "subcategory_slug") && !hasOwn(row, "subcategory_name")) return null;
  return {
    id: row.subcategory_id,
    category_id: row.category_id,
    slug: row.subcategory_slug,
    name: row.subcategory_name,
    description: row.subcategory_description,
    display_order: row.subcategory_display_order,
    active: row.subcategory_active,
    created_at: row.subcategory_created_at,
  };
}

function mapBrand(value: UnknownRecord | null): BrandProfile | null {
  if (!value) return null;
  const name = text(value.name ?? value.brand_name);
  const id = text(value.id ?? value.brand_id);
  if (!name && !id) return null;
  const slug = text(value.slug ?? value.brand_slug, slugify(name || id));
  return {
    id: id || `brand-${slug}`,
    slug,
    name: name || slug,
    normalizedName: text(value.normalized_name, (name || slug).trim().toLowerCase().replace(/\s+/g, " ")),
    description: nullableText(value.brand_description ?? value.description),
    logoUrl: safeImageUrl(value.brand_logo_url ?? value.logo_url),
    websiteUrl: safeHttpUrl(value.brand_website_url ?? value.website_url),
    instagramUrl: safeHttpUrl(value.brand_instagram_url ?? value.instagram_url),
    verified: booleanValue(value.brand_verified ?? value.verified),
    createdAt: text(value.brand_created_at ?? value.created_at, FALLBACK_TIMESTAMP),
    updatedAt: text(value.brand_updated_at ?? value.updated_at, text(value.brand_created_at ?? value.created_at, FALLBACK_TIMESTAMP)),
  };
}

function productRecord(row: UnknownRecord): UnknownRecord | null {
  const nested = relation(row, "products", "product");
  if (nested) return nested;
  if (!hasOwn(row, "product_name") && !hasOwn(row, "product_image_url") && !hasOwn(row, "product_image")) return null;
  return row;
}

function mapProduct(
  value: UnknownRecord | null,
  listingId: string,
  displayName: string,
  imageFallback: string | null,
  destinationFallback: string,
): ProductDetails | null {
  if (!value) return null;
  return {
    listingId: text(value.listing_id, listingId),
    productName: text(value.product_name, displayName),
    brandName: nullableText(value.brand_name),
    longDescription: nullableText(value.long_description),
    productImageUrl: safeImageUrl(value.product_image_url ?? value.product_image ?? value.primary_image_url) ?? safeImageUrl(imageFallback),
    additionalImages: stringArray(value.additional_images).flatMap((entry) => safeImageUrl(entry) || []),
    productUrl: safeHttpUrl(value.product_url) ?? safeHttpUrl(destinationFallback),
    sellerUrl: safeHttpUrl(value.seller_url),
    instagramUrl: safeHttpUrl(value.instagram_url),
    amazonUrl: safeHttpUrl(value.amazon_url),
    flipkartUrl: safeHttpUrl(value.flipkart_url),
    websiteUrl: safeHttpUrl(value.website_url),
    contactDestination: nullableText(value.contact_destination),
    price: nullableMoney(value.price),
    discountedPrice: nullableMoney(value.discounted_price),
    currency: text(value.currency, "INR").toUpperCase(),
    availabilityStatus: nullableText(value.availability_status),
    location: nullableText(value.location),
    shippingIndia: booleanValue(value.shipping_india),
  };
}

function listingTypeValue(value: unknown): ListingType {
  return typeof value === "string" && listingTypes.has(value as ListingType) ? value as ListingType : "website";
}

function listingStatusValue(value: unknown): Listing["status"] {
  return value === "suspended" || value === "removed" || value === "active" ? value : "active";
}

function moderationStatusValue(value: unknown, legacy: boolean): Listing["moderationStatus"] {
  return value === "pending" || value === "approved" || value === "rejected" ? value : legacy ? "approved" : "pending";
}

function dailyTotal(row: UnknownRecord): number {
  if (hasOwn(row, "today_total")) return safeInteger(row.today_total);
  if (hasOwn(row, "today_spend")) return safeInteger(row.today_spend);
  if (hasOwn(row, "daily_total")) return safeInteger(row.daily_total);
  const values = Array.isArray(row.listing_daily_totals) ? row.listing_daily_totals : row.listing_daily_totals ? [row.listing_daily_totals] : [];
  return values.reduce((total, value) => total + (isRecord(value) ? safeInteger(value.amount) : 0), 0);
}

export function mapListing(row: UnknownRecord): Listing {
  const id = text(row.id, `legacy-${slugify(text(row.slug ?? row.display_name, "listing"))}`);
  const rawProduct = productRecord(row);
  const rawBrand = relation(row, "brands", "brand") || (hasOwn(row, "brand_slug") ? row : null);
  const type = listingTypeValue(row.listing_type);
  // A typed brand name is only a claim. Expose the shared brand relation for a
  // product after an administrator explicitly verifies that listing; a brand
  // listing may always resolve its own profile for moderation and routing.
  const brandAssociationApproved = type === "brand" || booleanValue(row.verified);
  const visibleRawBrand = brandAssociationApproved ? rawBrand : null;
  const displayName = text(row.display_name ?? rawProduct?.product_name ?? visibleRawBrand?.name, "Untitled listing");
  const slug = text(row.slug, slugify(displayName));
  const rawCategory = categoryRecord(row);
  const categoryId = text(row.category_id ?? rawCategory?.id, categories.at(-1)!.id);
  const category = mapCategory(rawCategory, categoryId);
  const rawSubcategory = subcategoryRecord(row);
  const subcategoryId = nullableText(row.subcategory_id ?? rawSubcategory?.id);
  const subcategory = rawSubcategory ? mapSubcategory(rawSubcategory, category, subcategoryId || undefined) : null;
  const brandId = brandAssociationApproved ? nullableText(row.brand_id ?? visibleRawBrand?.id) : null;
  const brand = mapBrand(visibleRawBrand);
  const hasExpandedData = hasOwn(row, "listing_type") || hasOwn(row, "moderation_status") || hasOwn(row, "legacy_migrated") || Boolean(rawProduct || rawSubcategory || rawBrand);
  const legacyMigrated = booleanValue(row.legacy_migrated, !hasExpandedData);
  const destinationUrl = text(
    row.destination_url
      ?? rawProduct?.product_url
      ?? rawProduct?.seller_url
      ?? rawProduct?.amazon_url
      ?? rawProduct?.flipkart_url
      ?? rawProduct?.website_url
      ?? rawProduct?.contact_destination
      ?? visibleRawBrand?.website_url,
  );
  const primaryImage = safeImageUrl(row.primary_image_url ?? rawProduct?.product_image_url ?? rawProduct?.product_image ?? visibleRawBrand?.logo_url);
  const product = mapProduct(rawProduct, id, displayName, primaryImage, destinationUrl);
  const domain = nullableText(row.domain);
  const createdAt = text(row.created_at, FALLBACK_TIMESTAMP);
  return {
    id,
    canonicalKey: text(row.canonical_key, domain ? `web:${domain}` : `${type}:${slug}`),
    destinationUrl,
    domain,
    slug,
    displayName,
    description: nullableText(row.description),
    faviconUrl: safeImageUrl(row.favicon_url),
    listingType: type,
    categoryId,
    category,
    subcategoryId,
    subcategory,
    brandId,
    brand,
    product,
    primaryImageUrl: primaryImage ?? (product?.productImageUrl || null),
    verified: booleanValue(row.verified),
    moderationStatus: moderationStatusValue(row.moderation_status, legacyMigrated),
    legacyMigrated,
    allTimeTotal: Math.max(0, safeInteger(row.all_time_total ?? row.verified_spend)),
    todayTotal: Math.max(0, dailyTotal(row)),
    clickCount: Math.max(0, safeInteger(row.click_count)),
    createdAt,
    updatedAt: text(row.updated_at, createdAt),
    lastBidAt: nullableText(row.last_bid_at),
    rankAchievedAt: text(row.rank_achieved_at, createdAt),
    status: listingStatusValue(row.status),
  };
}

export function isPublicListing(listing: Listing): boolean {
  const possiblyLegacy = listing as Listing & { listingType?: ListingType; moderationStatus?: Listing["moderationStatus"]; legacyMigrated?: boolean };
  const legacy = possiblyLegacy.legacyMigrated === true || possiblyLegacy.listingType === undefined;
  const moderation = possiblyLegacy.moderationStatus ?? (legacy ? "approved" : "pending");
  return listing.category.active
    && (!listing.subcategory || listing.subcategory.active)
    && listing.status === "active"
    && moderation === "approved"
    && (legacy || listing.allTimeTotal > 0);
}

function fixtureBoard(period: LeaderboardPeriod, page: number, categorySlug?: string): LeaderboardPage {
  const start = (page - 1) * PAGE_SIZE;
  const filtered = allDemoListings()
    .filter(isPublicListing)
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

async function queryListing(column: "id" | "slug" | "canonical_key", value: string, activeOnly: boolean): Promise<UnknownRecord | null> {
  const run = (select: string) => {
    let query = getServiceClient()
      .from("listings")
      .select(select)
      .eq(column, value)
      .eq("listing_daily_totals.date_utc", todayIndia());
    if (activeOnly) query = query.eq("status", "active");
    return query.maybeSingle();
  };
  let result = await run(EXPANDED_LISTING_SELECT);
  if (result.error && missingDatabaseObject(result.error)) result = await run(LEGACY_LISTING_SELECT);
  if (result.error) throw new Error(`Listing query failed: ${result.error.message}`);
  return firstRecord(result.data);
}

async function hydrateListingRows(rows: UnknownRecord[]): Promise<Map<string, Listing>> {
  const ids = [...new Set(rows.map((row) => text(row.id)).filter(Boolean))];
  if (!ids.length) return new Map();
  const run = (select: string) => getServiceClient()
    .from("listings")
    .select(select)
    .in("id", ids)
    .eq("listing_daily_totals.date_utc", todayIndia());
  let result = await run(EXPANDED_LISTING_SELECT);
  if (result.error && missingDatabaseObject(result.error)) result = await run(LEGACY_LISTING_SELECT);
  if (result.error) throw new Error(`Listing hydration failed: ${result.error.message}`);
  return new Map(recordRows(result.data).map((row) => {
    const listing = mapListing(row);
    return [listing.id, listing] as const;
  }));
}

function mergeHydratedListing(row: UnknownRecord, hydrated: Listing | undefined): Listing {
  const mapped = mapListing(row);
  if (!hydrated) return mapped;
  return {
    ...hydrated,
    allTimeTotal: hasOwn(row, "all_time_total") || hasOwn(row, "verified_spend") ? mapped.allTimeTotal : hydrated.allTimeTotal,
    todayTotal: hasOwn(row, "today_total") || hasOwn(row, "today_spend") || hasOwn(row, "daily_total") ? mapped.todayTotal : hydrated.todayTotal,
    clickCount: hasOwn(row, "click_count") ? mapped.clickCount : hydrated.clickCount,
    lastBidAt: hasOwn(row, "last_bid_at") ? mapped.lastBidAt : hydrated.lastBidAt,
    rankAchievedAt: hasOwn(row, "rank_achieved_at") ? mapped.rankAchievedAt : hydrated.rankAchievedAt,
  };
}

export async function getLeaderboard(period: LeaderboardPeriod = "all-time", page = 1, categorySlug?: string): Promise<LeaderboardPage> {
  const safePage = Number.isFinite(page) ? Math.max(1, Math.floor(page)) : 1;
  if (!hasDatabaseConfig()) return demoModeEnabled() ? fixtureBoard(period, safePage, categorySlug) : { entries: [], total: 0, page: safePage, pageSize: PAGE_SIZE, period, categorySlug };
  const { data, error } = await getServiceClient().rpc("get_leaderboard", {
    p_period: period,
    p_category_slug: categorySlug || null,
    p_limit: PAGE_SIZE,
    p_offset: (safePage - 1) * PAGE_SIZE,
  });
  if (error) throw new Error(`Leaderboard query failed: ${error.message}`);
  const rows = recordRows(data);
  const hydrated = await hydrateListingRows(rows);
  const entries = rows
    .map((row, index) => {
      const listing = mergeHydratedListing(row, hydrated.get(text(row.id)));
      return {
        ...listing,
        rank: Math.max(1, safeInteger(row.rank, (safePage - 1) * PAGE_SIZE + index + 1)),
        score: Math.max(0, safeInteger(row.score, period === "today" ? listing.todayTotal : listing.allTimeTotal)),
      };
    })
    .filter(isPublicListing);
  return {
    entries,
    total: rows.length ? Math.max(entries.length, safeInteger(rows[0].total_count, entries.length)) : 0,
    page: safePage,
    pageSize: PAGE_SIZE,
    period,
    categorySlug,
  };
}

export async function getListingBySlug(slug: string): Promise<Listing | null> {
  if (!hasDatabaseConfig()) return demoModeEnabled() ? findDemoListingBySlug(slug) || null : null;
  const row = await queryListing("slug", slug, true);
  return row ? mapListing(row) : null;
}

export async function getListingById(id: string): Promise<Listing | null> {
  if (!hasDatabaseConfig()) return demoModeEnabled() ? findDemoListingById(id) || null : null;
  const row = await queryListing("id", id, false);
  return row ? mapListing(row) : null;
}

export async function getListingByCanonicalKey(canonicalKey: string): Promise<Listing | null> {
  if (!hasDatabaseConfig()) return demoModeEnabled() ? findDemoListingByCanonicalKey(canonicalKey) || null : null;
  const row = await queryListing("canonical_key", canonicalKey, false);
  return row ? mapListing(row) : null;
}

function activityListingIsPublic(row: UnknownRecord): boolean {
  const expanded = hasOwn(row, "listing_type") || hasOwn(row, "moderation_status") || hasOwn(row, "legacy_migrated");
  const legacy = booleanValue(row.legacy_migrated, !expanded);
  const moderation = moderationStatusValue(row.moderation_status, legacy);
  const category = relation(row, "categories", "category");
  const subcategory = relation(row, "subcategories", "subcategory");
  return (category ? booleanValue(category.active, false) : !expanded)
    && (!row.subcategory_id || Boolean(subcategory && booleanValue(subcategory.active, false)))
    && listingStatusValue(row.status) === "active"
    && moderation === "approved"
    && (legacy || safeInteger(row.all_time_total) > 0);
}

export async function getRecentActivity(categorySlug?: string, limit = 8): Promise<ActivityItem[]> {
  const safeLimit = boundedPositiveInteger(limit, 8, 50);
  if (!hasDatabaseConfig()) {
    return demoModeEnabled()
      ? fixtureActivity.filter((activity) => {
        const listing = findDemoListingById(activity.listingId);
        return Boolean(listing && isPublicListing(listing) && (!categorySlug || listing.category.slug === categorySlug));
      }).slice(0, safeLimit)
      : [];
  }
  const run = (expanded: boolean) => {
    const listingFields = expanded
      ? "id,slug,display_name,status,listing_type,subcategory_id,moderation_status,legacy_migrated,all_time_total,categories!inner(slug,active),subcategories(id,active)"
      : "id,slug,display_name,status,all_time_total,categories!inner(slug)";
    let query = getServiceClient()
      .from("activity")
      .select(`id, listing_id, amount_added, new_total, rank_snapshot, created_at, payments!inner(status), listings!inner(${listingFields})`)
      .eq("payments.status", "captured")
      .order("created_at", { ascending: false })
      .limit(Math.min(200, safeLimit * 4));
    if (categorySlug) query = query.eq("listings.categories.slug", categorySlug);
    return query;
  };
  let result = await run(true);
  if (result.error && missingDatabaseObject(result.error)) result = await run(false);
  if (result.error) throw new Error(`Activity query failed: ${result.error.message}`);
  return recordRows(result.data).flatMap((row): ActivityItem[] => {
    const listing = firstRecord(row.listings);
    if (!listing || !activityListingIsPublic(listing)) return [];
    return [{
      id: text(row.id),
      listingId: text(row.listing_id),
      listingSlug: text(listing.slug),
      listingName: text(listing.display_name, "Listing"),
      amountAdded: Math.max(0, safeInteger(row.amount_added)),
      newTotal: Math.max(0, safeInteger(row.new_total)),
      rankSnapshot: Math.max(0, safeInteger(row.rank_snapshot)),
      createdAt: text(row.created_at, FALLBACK_TIMESTAMP),
    }];
  }).slice(0, safeLimit);
}

export async function getCategories(): Promise<Category[]> {
  if (!hasDatabaseConfig()) return categories.filter((category) => category.active).sort((a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name));
  const { data, error } = await getServiceClient().from("categories").select("*");
  if (error) throw new Error(`Category query failed: ${error.message}`);
  return (data || []).map((row) => mapCategory(row)).filter((category) => category.active).sort((a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name));
}

export async function getCategory(slug: string): Promise<Category | null> {
  if (!hasDatabaseConfig()) return categoryBySlug(slug)?.active ? categoryBySlug(slug)! : null;
  const { data, error } = await getServiceClient().from("categories").select("*").eq("slug", slug).maybeSingle();
  if (error) throw new Error(`Category query failed: ${error.message}`);
  if (!data) return null;
  const category = mapCategory(data);
  return category.active ? category : null;
}

async function resolveCategoryId(categoryIdOrSlug: string): Promise<string> {
  const configured = categories.find((entry) => entry.id === categoryIdOrSlug || entry.slug === categoryIdOrSlug);
  if (!hasDatabaseConfig()) return configured?.id || categoryIdOrSlug;
  const { data, error } = await getServiceClient().from("categories").select("id").eq("slug", configured?.slug || categoryIdOrSlug).maybeSingle();
  if (error) throw new Error(`Category lookup failed: ${error.message}`);
  return data ? text(data.id, categoryIdOrSlug) : categoryIdOrSlug;
}

export async function getSubcategories(categoryIdOrSlug?: string): Promise<Subcategory[]> {
  if (!hasDatabaseConfig()) {
    if (!categoryIdOrSlug) return subcategories.filter((entry) => entry.active).sort((a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name));
    const configured = categories.find((entry) => entry.id === categoryIdOrSlug || entry.slug === categoryIdOrSlug);
    return configured ? subcategoriesForCategory(configured.id) : [];
  }
  const categoryId = categoryIdOrSlug ? await resolveCategoryId(categoryIdOrSlug) : null;
  let query = getServiceClient().from("subcategories").select("*");
  if (categoryId) query = query.eq("category_id", categoryId);
  const { data, error } = await query;
  if (error) {
    if (missingDatabaseObject(error) && demoModeEnabled()) {
      const configured = categoryIdOrSlug ? categories.find((entry) => entry.id === categoryIdOrSlug || entry.slug === categoryIdOrSlug) : null;
      return configured ? subcategoriesForCategory(configured.id) : subcategories.filter((entry) => entry.active);
    }
    throw new Error(`Subcategory query failed: ${error.message}`);
  }
  return recordRows(data).map((raw) => {
    const category = mapCategory(null, text(raw.category_id));
    return mapSubcategory(raw, category);
  }).filter((entry) => entry.active).sort((a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name));
}

export async function getSubcategory(categoryIdOrSlug: string, slug: string): Promise<Subcategory | null> {
  if (!hasDatabaseConfig()) {
    const category = categories.find((entry) => entry.id === categoryIdOrSlug || entry.slug === categoryIdOrSlug);
    return category ? subcategoryBySlug(category.id, slug) || null : null;
  }
  const categoryId = await resolveCategoryId(categoryIdOrSlug);
  const { data, error } = await getServiceClient().from("subcategories").select("*").eq("category_id", categoryId).eq("slug", slug).maybeSingle();
  if (error) {
    if (missingDatabaseObject(error) && demoModeEnabled()) {
      const category = categories.find((entry) => entry.id === categoryIdOrSlug || entry.slug === categoryIdOrSlug);
      return category ? subcategoryBySlug(category.id, slug) || null : null;
    }
    throw new Error(`Subcategory query failed: ${error.message}`);
  }
  if (!data) return null;
  const raw = firstRecord(data);
  if (!raw) return null;
  const entry = mapSubcategory(raw, mapCategory(null, categoryId));
  return entry.active ? entry : null;
}

export async function getBrandBySlug(slug: string): Promise<BrandProfile | null> {
  if (!hasDatabaseConfig()) return demoModeEnabled() ? findDemoBrandBySlug(slug) || null : null;
  const { data, error } = await getServiceClient().from("brands").select("*").eq("slug", slug).maybeSingle();
  if (error) {
    if (missingDatabaseObject(error) && demoModeEnabled()) return findDemoBrandBySlug(slug) || null;
    throw new Error(`Brand query failed: ${error.message}`);
  }
  return mapBrand(firstRecord(data));
}

function looksLikeUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export async function getBrandProducts(brandIdOrSlug: string, limit = MARKETPLACE_PAGE_SIZE): Promise<Listing[]> {
  const safeLimit = boundedPositiveInteger(limit, MARKETPLACE_PAGE_SIZE, 100);
  if (!hasDatabaseConfig()) {
    if (!demoModeEnabled()) return [];
    return allDemoListings()
      .filter(isPublicListing)
      .filter((listing) => listing.listingType === "brand" || listing.verified)
      .filter((listing) => listing.brandId === brandIdOrSlug || listing.brand?.slug === brandIdOrSlug)
      .sort(compareListings)
      .slice(0, safeLimit);
  }
  const brand = await getBrandBySlug(brandIdOrSlug);
  const brandId = brand?.id || (looksLikeUuid(brandIdOrSlug) ? brandIdOrSlug : null);
  if (!brandId) return [];
  const run = (select: string) => getServiceClient()
    .from("listings")
    .select(select)
    .eq("brand_id", brandId)
    .or("listing_type.eq.brand,verified.eq.true")
    .eq("status", "active")
    .eq("listing_daily_totals.date_utc", todayIndia())
    .order("all_time_total", { ascending: false })
    .limit(safeLimit);
  let result = await run(EXPANDED_LISTING_SELECT);
  if (result.error && missingDatabaseObject(result.error)) result = await run(LEGACY_LISTING_SELECT);
  if (result.error) throw new Error(`Brand products query failed: ${result.error.message}`);
  return recordRows(result.data).map(mapListing).filter(isPublicListing);
}

export async function getBrandListing(brandIdOrSlug: string): Promise<Listing | null> {
  if (!hasDatabaseConfig()) {
    if (!demoModeEnabled()) return null;
    return allDemoListings()
      .filter(isPublicListing)
      .filter((listing) => listing.listingType === "brand")
      .filter((listing) => listing.brandId === brandIdOrSlug || listing.brand?.slug === brandIdOrSlug)
      .sort(compareListings)[0] || null;
  }
  const brand = await getBrandBySlug(brandIdOrSlug);
  const brandId = brand?.id || (looksLikeUuid(brandIdOrSlug) ? brandIdOrSlug : null);
  if (!brandId) return null;
  const { data, error } = await getServiceClient()
    .from("listings")
    .select(EXPANDED_LISTING_SELECT)
    .eq("brand_id", brandId)
    .eq("listing_type", "brand")
    .eq("status", "active")
    .eq("moderation_status", "approved")
    .gt("all_time_total", 0)
    .eq("listing_daily_totals.date_utc", todayIndia())
    .order("all_time_total", { ascending: false })
    .order("rank_achieved_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`Brand listing query failed: ${error.message}`);
  if (!data) return null;
  const listing = mapListing(data as UnknownRecord);
  return isPublicListing(listing) ? listing : null;
}

function normalizeMarketplaceFilters(input: MarketplaceFilters): MarketplaceFilters {
  const pageValue = Number(input.page || 1);
  const minPrice = nullableMoney(input.minPrice);
  const maxPrice = nullableMoney(input.maxPrice);
  return {
    query: typeof input.query === "string" && input.query.trim() ? input.query.trim().slice(0, 200) : undefined,
    categorySlug: typeof input.categorySlug === "string" && input.categorySlug.trim() ? input.categorySlug.trim() : undefined,
    subcategorySlug: typeof input.subcategorySlug === "string" && input.subcategorySlug.trim() ? input.subcategorySlug.trim() : undefined,
    listingType: listingTypes.has(input.listingType as ListingType) ? input.listingType : undefined,
    verified: typeof input.verified === "boolean" ? input.verified : undefined,
    minPrice: minPrice ?? undefined,
    maxPrice: maxPrice ?? undefined,
    sort: marketplaceSorts.has(input.sort as NonNullable<MarketplaceFilters["sort"]>) ? input.sort : "highest-bid",
    page: Number.isFinite(pageValue) ? Math.max(1, Math.floor(pageValue)) : 1,
  };
}

function marketplaceSearchText(listing: Listing): string {
  return [
    listing.displayName,
    listing.description,
    listing.domain,
    listing.category.name,
    listing.subcategory?.name,
    listing.brand?.name,
    listing.brand?.description,
    listing.product?.productName,
    listing.product?.brandName,
    listing.product?.longDescription,
  ].filter(Boolean).join(" ").toLocaleLowerCase("en-IN");
}

function matchesMarketplaceFilters(listing: Listing, filters: MarketplaceFilters): boolean {
  if (filters.categorySlug && listing.category.slug !== filters.categorySlug) return false;
  if (filters.subcategorySlug && listing.subcategory?.slug !== filters.subcategorySlug) return false;
  if (filters.listingType && listing.listingType !== filters.listingType) return false;
  if (typeof filters.verified === "boolean" && listing.verified !== filters.verified) return false;
  if (filters.query && !marketplaceSearchText(listing).includes(filters.query.toLocaleLowerCase("en-IN"))) return false;
  const price = listing.product?.discountedPrice ?? listing.product?.price ?? null;
  if (typeof filters.minPrice === "number" && (price === null || price < filters.minPrice)) return false;
  if (typeof filters.maxPrice === "number" && (price === null || price > filters.maxPrice)) return false;
  return true;
}

function dateValue(value: string | null): number {
  const parsed = value ? new Date(value).getTime() : 0;
  return Number.isFinite(parsed) ? parsed : 0;
}

function compareMarketplaceListings(a: Listing, b: Listing, sort: MarketplaceFilters["sort"]): number {
  if (sort === "today" && a.todayTotal !== b.todayTotal) return b.todayTotal - a.todayTotal;
  if (sort === "trending") {
    if (a.todayTotal !== b.todayTotal) return b.todayTotal - a.todayTotal;
    if (dateValue(a.lastBidAt) !== dateValue(b.lastBidAt)) return dateValue(b.lastBidAt) - dateValue(a.lastBidAt);
    if (a.clickCount !== b.clickCount) return b.clickCount - a.clickCount;
  }
  if (sort === "newest" && dateValue(a.createdAt) !== dateValue(b.createdAt)) return dateValue(b.createdAt) - dateValue(a.createdAt);
  if (sort === "most-clicked" && a.clickCount !== b.clickCount) return b.clickCount - a.clickCount;
  return compareListings(a, b);
}

function marketplacePageFromListings(listings: Listing[], filters: MarketplaceFilters): MarketplacePage {
  const visible = listings.filter(isPublicListing);
  const globalRanks = new Map([...visible].sort(compareListings).map((listing, index) => [listing.id, index + 1]));
  const filtered = visible.filter((listing) => matchesMarketplaceFilters(listing, filters)).sort((a, b) => compareMarketplaceListings(a, b, filters.sort));
  const page = filters.page || 1;
  const start = (page - 1) * MARKETPLACE_PAGE_SIZE;
  return {
    entries: filtered.slice(start, start + MARKETPLACE_PAGE_SIZE).map((listing) => ({
      ...listing,
      rank: globalRanks.get(listing.id) || 0,
      score: filters.sort === "today" || filters.sort === "trending" ? listing.todayTotal : listing.allTimeTotal,
    })),
    total: filtered.length,
    page,
    pageSize: MARKETPLACE_PAGE_SIZE,
    filters,
  };
}

function rpcRows(data: unknown): { rows: UnknownRecord[]; total: number | null } {
  if (Array.isArray(data)) return { rows: data.filter(isRecord), total: null };
  if (!isRecord(data)) return { rows: [], total: null };
  const rows = Array.isArray(data.entries) ? data.entries.filter(isRecord) : Array.isArray(data.rows) ? data.rows.filter(isRecord) : [];
  return { rows, total: nullableMoney(data.total ?? data.total_count) };
}

async function fallbackMarketplace(filters: MarketplaceFilters): Promise<MarketplacePage> {
  const run = (select: string) => getServiceClient()
    .from("listings")
    .select(select, { count: "exact" })
    .eq("status", "active")
    .eq("listing_daily_totals.date_utc", todayIndia())
    .order("all_time_total", { ascending: false })
    .range(0, FALLBACK_MARKETPLACE_SCAN_LIMIT - 1);
  let result = await run(EXPANDED_LISTING_SELECT);
  if (result.error && missingDatabaseObject(result.error)) result = await run(LEGACY_LISTING_SELECT);
  if (result.error) throw new Error(`Marketplace fallback query failed: ${result.error.message}`);
  if ((result.count || 0) > FALLBACK_MARKETPLACE_SCAN_LIMIT) {
    throw new Error("Marketplace search RPC is required once the public catalog exceeds the safe fallback scan limit.");
  }
  return marketplacePageFromListings(recordRows(result.data).map(mapListing), filters);
}

export async function getMarketplace(input: MarketplaceFilters = {}): Promise<MarketplacePage> {
  const filters = normalizeMarketplaceFilters(input);
  if (!hasDatabaseConfig()) return demoModeEnabled() ? marketplacePageFromListings(allDemoListings(), filters) : { entries: [], total: 0, page: filters.page || 1, pageSize: MARKETPLACE_PAGE_SIZE, filters };
  const page = filters.page || 1;
  const { data, error } = await getServiceClient().rpc("search_marketplace", {
    p_query: filters.query || null,
    p_category_slug: filters.categorySlug || null,
    p_subcategory_slug: filters.subcategorySlug || null,
    p_listing_type: filters.listingType || null,
    p_verified: typeof filters.verified === "boolean" ? filters.verified : null,
    p_min_price: filters.minPrice ?? null,
    p_max_price: filters.maxPrice ?? null,
    p_sort: filters.sort || "highest-bid",
    p_limit: MARKETPLACE_PAGE_SIZE,
    p_offset: (page - 1) * MARKETPLACE_PAGE_SIZE,
  });
  if (error) {
    if (missingDatabaseObject(error)) return fallbackMarketplace(filters);
    throw new Error(`Marketplace query failed: ${error.message}`);
  }
  const result = rpcRows(data);
  const hydrated = await hydrateListingRows(result.rows);
  const entries = result.rows.flatMap((row, index) => {
    const listing = mergeHydratedListing(row, hydrated.get(text(row.id)));
    if (!isPublicListing(listing)) return [];
    return [{
      ...listing,
      rank: Math.max(0, safeInteger(row.rank ?? row.overall_rank, (page - 1) * MARKETPLACE_PAGE_SIZE + index + 1)),
      score: Math.max(0, safeInteger(row.score, filters.sort === "today" || filters.sort === "trending" ? listing.todayTotal : listing.allTimeTotal)),
    }];
  });
  const totalFromRow = result.rows.length ? nullableMoney(result.rows[0].total_count) : null;
  return {
    entries,
    total: result.total ?? totalFromRow ?? entries.length,
    page,
    pageSize: MARKETPLACE_PAGE_SIZE,
    filters,
  };
}

export async function getListingCount(filters: MarketplaceFilters = {}): Promise<number> {
  return (await getMarketplace({ ...filters, page: 1 })).total;
}

export async function getActiveListingCount(categorySlug?: string, subcategorySlug?: string, listingType?: ListingType): Promise<number> {
  return getListingCount({ categorySlug, subcategorySlug, listingType });
}

function statsFromListings(listings: Listing[]): MarketplaceStats {
  const visible = listings.filter(isPublicListing);
  const brands = new Set(visible.flatMap((listing) => listing.brandId && (listing.listingType === "brand" || listing.verified)
    ? [listing.brandId]
    : listing.listingType === "brand" ? [listing.id] : []));
  return {
    listingCount: visible.length,
    productCount: visible.filter((listing) => listing.listingType === "product").length,
    brandCount: brands.size,
    totalVerifiedSpend: visible.reduce((total, listing) => total + listing.allTimeTotal, 0),
  };
}

function mapMarketplaceStats(data: unknown): MarketplaceStats | null {
  const value = firstRecord(data);
  if (!value) return null;
  const knownField = ["listing_count", "product_count", "brand_count", "total_verified_spend", "total_listings", "products_listed"].some((key) => hasOwn(value, key));
  if (!knownField) return null;
  return {
    listingCount: Math.max(0, safeInteger(value.listing_count ?? value.total_listings)),
    productCount: Math.max(0, safeInteger(value.product_count ?? value.products_listed)),
    brandCount: Math.max(0, safeInteger(value.brand_count ?? value.brands)),
    totalVerifiedSpend: Math.max(0, safeInteger(value.total_verified_spend ?? value.total_verified_bids ?? value.verified_spend)),
  };
}

function rawRowIsPublic(row: UnknownRecord): boolean {
  const expanded = hasOwn(row, "listing_type") || hasOwn(row, "moderation_status") || hasOwn(row, "legacy_migrated");
  const legacy = booleanValue(row.legacy_migrated, !expanded);
  return listingStatusValue(row.status) === "active"
    && moderationStatusValue(row.moderation_status, legacy) === "approved"
    && (legacy || safeInteger(row.all_time_total) > 0);
}

async function scanMarketplaceStats(): Promise<MarketplaceStats> {
  let offset = 0;
  let expanded = true;
  const rows: UnknownRecord[] = [];
  while (offset < STATS_SCAN_LIMIT) {
    const select: string = expanded
      ? "id,listing_type,brand_id,verified,all_time_total,status,moderation_status,legacy_migrated"
      : "id,all_time_total,status";
    const result = await getServiceClient()
      .from("listings")
      .select(select)
      .eq("status", "active")
      .order("id")
      .range(offset, offset + STATS_PAGE_SIZE - 1);
    if (result.error && expanded && missingDatabaseObject(result.error)) {
      expanded = false;
      continue;
    }
    if (result.error) throw new Error(`Marketplace stats fallback failed: ${result.error.message}`);
    const batch = recordRows(result.data);
    rows.push(...batch);
    if (batch.length < STATS_PAGE_SIZE) return statsFromListings(rows.filter(rawRowIsPublic).map(mapListing));
    offset += STATS_PAGE_SIZE;
  }
  throw new Error("Marketplace stats RPC is required once the public catalog exceeds the safe stats scan limit.");
}

export async function getMarketplaceStats(): Promise<MarketplaceStats> {
  if (!hasDatabaseConfig()) return demoModeEnabled() ? statsFromListings(allDemoListings()) : { listingCount: 0, productCount: 0, brandCount: 0, totalVerifiedSpend: 0 };
  const { data, error } = await getServiceClient().rpc("get_marketplace_stats");
  if (!error) {
    const stats = mapMarketplaceStats(data);
    if (stats) return stats;
  }
  if (error && !missingDatabaseObject(error)) throw new Error(`Marketplace stats query failed: ${error.message}`);
  return scanMarketplaceStats();
}

export async function getListingStats(listing: Listing): Promise<ListingStats> {
  if (!hasDatabaseConfig()) {
    const all = demoModeEnabled() ? allDemoListings().filter(isPublicListing).sort(compareListings) : [];
    const inCategory = all.filter((item) => item.categoryId === listing.categoryId);
    const inSubcategory = listing.subcategoryId ? inCategory.filter((item) => item.subcategoryId === listing.subcategoryId) : [];
    return {
      overallRank: all.findIndex((item) => item.id === listing.id) + 1,
      totalEntries: all.length,
      categoryRank: inCategory.findIndex((item) => item.id === listing.id) + 1,
      totalInCategory: inCategory.length,
      subcategoryRank: listing.subcategoryId ? inSubcategory.findIndex((item) => item.id === listing.id) + 1 : 0,
      totalInSubcategory: inSubcategory.length,
    };
  }
  const { data, error } = await getServiceClient().rpc("get_listing_stats", { p_listing_id: listing.id });
  if (error) throw new Error(`Listing stats query failed: ${error.message}`);
  const value = firstRecord(data) || {};
  return {
    overallRank: Math.max(0, safeInteger(value.overall_rank)),
    totalEntries: Math.max(0, safeInteger(value.total_entries)),
    categoryRank: Math.max(0, safeInteger(value.category_rank)),
    totalInCategory: Math.max(0, safeInteger(value.total_in_category)),
    subcategoryRank: Math.max(0, safeInteger(value.subcategory_rank)),
    totalInSubcategory: Math.max(0, safeInteger(value.total_in_subcategory)),
  };
}
