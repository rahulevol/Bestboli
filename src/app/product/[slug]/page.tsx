import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BidModule } from "@/components/bid-module";
import { ShareButton } from "@/components/share-button";
import { appUrl, brand } from "@/config/brand";
import { getLeaderboard, getListingBySlug, getListingStats } from "@/lib/data/public-repository";
import { formatMoney } from "@/lib/money";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const listing = await getListingBySlug(slug);
  if (!listing) return { title: "Listing not found" };
  const title = `${listing.displayName} — ${formatMoney(listing.allTimeTotal)} verified`;
  const description = listing.description || `${listing.displayName} on the ${brand.name} paid-attention leaderboard.`;
  const url = new URL(`/product/${listing.slug}`, appUrl());
  return { title, description, alternates: { canonical: url }, openGraph: { title, description, url, images: listing.faviconUrl ? [listing.faviconUrl] : [] }, twitter: { title, description, images: listing.faviconUrl ? [listing.faviconUrl] : [] } };
}

export default async function ProductPage({ params }: Props) {
  const { slug } = await params;
  const listing = await getListingBySlug(slug);
  if (!listing) notFound();
  const [stats, board] = await Promise.all([getListingStats(listing), getLeaderboard("all-time", 1)]);
  return <div className="shell interior-page product-page">
    <div className="product-hero"><div><span className="eyebrow">Sponsored public listing</span><h1>{listing.displayName}</h1><p>{listing.description || listing.domain}</p><div className="product-tags"><Link href={`/category/${listing.category.slug}`}>{listing.category.name}</Link><span>{listing.clickCount.toLocaleString("en-IN")} outbound visits</span></div></div><div className="product-total"><span>Verified total</span><strong>{formatMoney(listing.allTimeTotal)}</strong><small>Last bid {listing.lastBidAt ? new Date(listing.lastBidAt).toLocaleDateString("en-IN") : "not yet"}</small></div></div>
    <div className="stat-grid"><div><span>Overall rank</span><strong>#{stats.overallRank || "—"}</strong><small>of {stats.totalEntries}</small></div><div><span>Category rank</span><strong>#{stats.categoryRank || "—"}</strong><small>of {stats.totalInCategory}</small></div><div><span>Paid today</span><strong>{formatMoney(listing.todayTotal)}</strong><small>since 00:00 UTC</small></div></div>
    <div className="product-actions"><a className="primary-link" href={`/go/${listing.slug}`} rel="sponsored nofollow noopener">Visit product ↗</a><a className="secondary-button" href="#bid">Outbid this listing</a><ShareButton title={`${listing.displayName} on ${brand.name}`} /></div>
    <BidModule leaderTotal={board.entries[0]?.allTimeTotal || 0} initialCategory={listing.category.slug} />
  </div>;
}
