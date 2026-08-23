import type { MetadataRoute } from "next";
import { appUrl } from "@/config/brand";
import { getCategories, getLeaderboard } from "@/lib/data/public-repository";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = appUrl();
  const [categories, board] = await Promise.all([getCategories(), getLeaderboard("all-time", 1)]);
  const staticPages = ["", "/categories", "/about", "/rules", "/terms", "/privacy", "/refunds"].map((path) => ({ url: new URL(path || "/", base).toString(), changeFrequency: path ? "monthly" as const : "hourly" as const, priority: path ? 0.6 : 1 }));
  const categoryPages = categories.map((category) => ({ url: new URL(`/category/${category.slug}`, base).toString(), lastModified: category.createdAt, changeFrequency: "daily" as const, priority: 0.7 }));
  const productPages = board.entries.map((listing) => ({ url: new URL(`/product/${listing.slug}`, base).toString(), lastModified: listing.updatedAt, changeFrequency: "daily" as const, priority: 0.8 }));
  return [...staticPages, ...categoryPages, ...productPages];
}
