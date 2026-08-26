import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CompactProductCard } from "@/components/product-card";
import { OutboundLink } from "@/components/outbound-link";
import { ReportListing } from "@/components/report-listing";
import { SponsoredDisclosure } from "@/components/sponsored-disclosure";
import { VerifiedBadge } from "@/components/verified-badge";
import { appUrl, brand as siteBrand } from "@/config/brand";
import { getBrandBySlug, getBrandListing, getBrandProducts, getListingStats, getMarketplace, getRecentActivity } from "@/lib/data/public-repository";
import { formatMoney } from "@/lib/money";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const profile = await getBrandBySlug(slug);
  if (!profile) return { title: "Brand not found" };
  const publicListings = await getBrandProducts(profile.id, 1);
  if (!publicListings.length) return { title: "Brand not found" };
  const description = profile.description || `Discover ${profile.name} products and sponsored rankings on ${siteBrand.name}.`;
  return {
    title: `${profile.name} products and sponsored ranking`,
    description,
    alternates: { canonical: `/brand/${profile.slug}` },
    openGraph: { title: profile.name, description, url: new URL(`/brand/${profile.slug}`, appUrl()), images: profile.logoUrl ? [profile.logoUrl] : [] },
  };
}

export default async function BrandPage({ params }: Props) {
  const { slug } = await params;
  const profile = await getBrandBySlug(slug);
  if (!profile) notFound();
  const [associatedListings, directBrandListing, brandBoard, recentActivity] = await Promise.all([
    getBrandProducts(profile.id, 24),
    getBrandListing(profile.id),
    getMarketplace({ listingType: "brand", sort: "highest-bid", page: 1 }),
    getRecentActivity(undefined, 30),
  ]);
  const products = associatedListings.filter((listing) => listing.listingType === "product");
  const productStats = await Promise.all(products.map((product) => getListingStats(product)));
  const rankedProducts = products.map((product, index) => ({ ...product, rank: productStats[index].overallRank, score: product.allTimeTotal }));
  if (!associatedListings.length && !directBrandListing) notFound();
  const directBrandStats = directBrandListing ? await getListingStats(directBrandListing) : null;
  const productIds = new Set(products.map((product) => product.id));
  const brandActivity = recentActivity.filter((activity) => productIds.has(activity.listingId) || activity.listingId === directBrandListing?.id).slice(0, 6);
  const aggregateSpend = products.reduce((total, product) => total + product.allTimeTotal, directBrandListing?.allTimeTotal || 0);
  const categories = [...products.reduce((map, product) => {
    const current = map.get(product.categoryId) || { name: product.category.name, slug: product.category.slug, total: 0, products: 0 };
    current.total += product.allTimeTotal;
    current.products += 1;
    map.set(product.categoryId, current);
    return map;
  }, new Map<string, { name: string; slug: string; total: number; products: number }>()).values()].sort((a, b) => b.total - a.total);

  return (
    <div className="shell interior-page brand-page">
      <header className="brand-hero">
        <div className="brand-hero__identity">
          {profile.logoUrl ? <Image src={profile.logoUrl} width={112} height={112} alt={`${profile.name} logo`} unoptimized={profile.logoUrl.startsWith("http")} /> : <div className="brand-hero__logo-fallback" aria-hidden="true">{profile.name.slice(0, 2).toUpperCase()}</div>}
          <div><span className="eyebrow">Brand profile</span><div className="brand-hero__title"><h1>{profile.name}</h1><VerifiedBadge verified={profile.verified} /></div><p>{profile.description || "This brand has not added a public description yet."}</p></div>
        </div>
        <div className="brand-hero__links">
          {profile.websiteUrl && directBrandListing ? <OutboundLink className="primary-link" href={profile.websiteUrl} listingId={directBrandListing.id}>Meet the Brand ↗</OutboundLink> : profile.websiteUrl ? <a className="primary-link" href={profile.websiteUrl} target="_blank" rel="nofollow noopener noreferrer">Meet the Brand ↗</a> : null}
          {profile.instagramUrl && directBrandListing ? <OutboundLink className="secondary-button" href={profile.instagramUrl} listingId={directBrandListing.id}>Instagram ↗</OutboundLink> : profile.instagramUrl ? <a className="secondary-button" href={profile.instagramUrl} target="_blank" rel="nofollow noopener noreferrer">Instagram ↗</a> : null}
          <Link className="secondary-button" href={`/submit?brand=${encodeURIComponent(profile.name)}`}>Raise This Brand</Link>
        </div>
      </header>

      <SponsoredDisclosure message="Brand and product positions follow completed promotional bids. Verification is an identity signal, not an endorsement." />
      {directBrandListing ? <ReportListing listingId={directBrandListing.id} listingName={profile.name} /> : null}

      <section className="brand-metrics" aria-label={`${profile.name} sponsored statistics`}>
        <div><span>Total sponsored spend</span><strong>{formatMoney(aggregateSpend)}</strong><small>Across approved brand and product placements</small></div>
        <div><span>Overall brand rank</span><strong>{directBrandStats?.overallRank ? `#${directBrandStats.overallRank}` : "—"}</strong><small>{directBrandListing ? `of ${brandBoard.total.toLocaleString("en-IN")} brand placements` : "No separate brand placement yet"}</small></div>
        <div><span>Listed products</span><strong>{products.length.toLocaleString("en-IN")}</strong><small>Approved public listings</small></div>
      </section>

      <section className="brand-products" aria-labelledby="brand-products-title">
        <div className="marketplace-results__heading"><div><span className="eyebrow">Products by {profile.name}</span><h2 id="brand-products-title">Sponsored product rankings</h2></div></div>
        {rankedProducts.length ? <div className="compact-product-list">{rankedProducts.map((listing) => <CompactProductCard key={listing.id} listing={listing} />)}</div> : <div className="empty-marketplace-state"><h3>Nothing from this brand is on the board yet.</h3><p>That could change with one listing.</p><Link className="primary-link" href={`/submit?brand=${encodeURIComponent(profile.name)}`}>Make the First Move →</Link></div>}
      </section>

      <div className="brand-detail-grid">
        <section aria-labelledby="brand-category-title"><h2 id="brand-category-title">Category presence</h2>{categories.length ? <div className="brand-category-list">{categories.map((category, index) => <Link href={`/category/${category.slug}`} key={category.slug}><span>#{index + 1} · {category.name}</span><strong>{formatMoney(category.total)}</strong><small>{category.products} {category.products === 1 ? "product" : "products"}</small></Link>)}</div> : <p className="muted-copy">No category rankings yet.</p>}</section>
        <section aria-labelledby="brand-activity-title"><h2 id="brand-activity-title">Recent movement</h2>{brandActivity.length ? <div className="brand-activity-list">{brandActivity.map((activity) => <article key={activity.id}><Link href={`/product/${activity.listingSlug}`}>{activity.listingName}</Link><strong>+{formatMoney(activity.amountAdded)}</strong><time dateTime={activity.createdAt}>{new Date(activity.createdAt).toLocaleDateString()}</time></article>)}</div> : <p className="muted-copy">No recent moves for this brand.</p>}</section>
      </div>
    </div>
  );
}
