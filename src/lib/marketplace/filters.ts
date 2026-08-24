import type { ListingType, MarketplaceFilters } from "@/types/domain";

type SearchValue = string | string[] | undefined;

const listingTypes = new Set<ListingType>(["product", "brand", "website", "app", "service", "creator", "other"]);
const sorts = new Set<NonNullable<MarketplaceFilters["sort"]>>(["highest-bid", "today", "trending", "newest", "most-clicked"]);

function first(value: SearchValue): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function clean(value: SearchValue, maximum = 120): string | undefined {
  const result = first(value)?.trim().slice(0, maximum);
  return result || undefined;
}

function nonNegativeAmount(value: SearchValue): number | undefined {
  const raw = clean(value, 20);
  if (!raw || !/^\d+(?:\.\d{1,2})?$/.test(raw)) return undefined;
  const parsed = Number(raw);
  const minor = Math.round(parsed * 100);
  return Number.isFinite(parsed) && parsed >= 0 && Number.isSafeInteger(minor) ? minor : undefined;
}

export function parseMarketplaceFilters(searchParams: Record<string, SearchValue>): MarketplaceFilters {
  const listingType = clean(searchParams.listingType, 20) as ListingType | undefined;
  const sort = clean(searchParams.sort, 20) as NonNullable<MarketplaceFilters["sort"]> | undefined;
  const minPrice = nonNegativeAmount(searchParams.minPrice);
  const maxPrice = nonNegativeAmount(searchParams.maxPrice);
  const pageValue = Number.parseInt(clean(searchParams.page, 8) || "1", 10);

  return {
    query: clean(searchParams.query),
    categorySlug: clean(searchParams.categorySlug, 80),
    subcategorySlug: clean(searchParams.subcategorySlug, 80),
    listingType: listingType && listingTypes.has(listingType) ? listingType : undefined,
    verified: first(searchParams.verified) === "true" ? true : undefined,
    minPrice,
    maxPrice: maxPrice !== undefined && (minPrice === undefined || maxPrice >= minPrice) ? maxPrice : undefined,
    sort: sort && sorts.has(sort) ? sort : "highest-bid",
    page: Number.isSafeInteger(pageValue) && pageValue > 0 ? pageValue : 1,
  };
}
