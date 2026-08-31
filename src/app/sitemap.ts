import type { MetadataRoute } from "next";
import { appUrl } from "@/config/brand";
import { getCategories, getMarketplace, getSubcategories } from "@/lib/data/public-repository";

export const dynamic = "force-dynamic";

const MAX_SITEMAP_URLS = 50_000;

async function getAllPublicListings(limit: number) {
  if (limit <= 0) return [];

  const listings: Awaited<ReturnType<typeof getMarketplace>>["entries"] = [];
  const seenListingIds = new Set<string>();
  let page = 1;

  while (listings.length < limit) {
    const result = await getMarketplace({ page });

    for (const listing of result.entries) {
      if (seenListingIds.has(listing.id)) continue;
      seenListingIds.add(listing.id);
      listings.push(listing);
      if (listings.length === limit) break;
    }

    const reachedLastPage = result.pageSize <= 0 || page * result.pageSize >= result.total;
    if (result.entries.length === 0 || reachedLastPage) break;
    page += 1;
  }

  return listings;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = appUrl();
  const [categories, subcategories] = await Promise.all([getCategories(), getSubcategories()]);
  const staticPages = [
    ["", "hourly", 1], ["/leaderboard", "hourly", .95], ["/discover", "hourly", .9], ["/categories", "daily", .8], ["/submit", "monthly", .7],
    ["/about", "monthly", .5], ["/rules", "monthly", .6], ["/support", "monthly", .5], ["/terms", "monthly", .4], ["/privacy", "monthly", .4], ["/refunds", "monthly", .4],
  ] as const;
  const categoryPages: MetadataRoute.Sitemap = categories.flatMap((category) => [
    { url: new URL(`/category/${category.slug}`, base).toString(), lastModified: category.createdAt, changeFrequency: "daily", priority: .75 },
    ...subcategories.filter((subcategory) => subcategory.categoryId === category.id).map((subcategory) => ({ url: new URL(`/category/${category.slug}/${subcategory.slug}`, base).toString(), lastModified: subcategory.createdAt, changeFrequency: "daily" as const, priority: .65 })),
  ]);
  const basePages: MetadataRoute.Sitemap = [
    ...staticPages.map(([path, changeFrequency, priority]) => ({ url: new URL(path || "/", base).toString(), changeFrequency, priority })),
    ...categoryPages,
  ].slice(0, MAX_SITEMAP_URLS);
  const publicListings = await getAllPublicListings(MAX_SITEMAP_URLS - basePages.length);

  return [
    ...basePages,
    ...publicListings.map((listing) => ({ url: new URL(listing.listingType === "brand" ? `/brand/${listing.brand?.slug || listing.slug}` : `/product/${listing.slug}`, base).toString(), lastModified: listing.updatedAt, changeFrequency: "daily" as const, priority: .8 })),
  ];
}
