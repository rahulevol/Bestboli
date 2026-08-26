import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MarketplaceViewTracker } from "@/components/marketplace-view-tracker";
import { MobileProductActions } from "@/components/mobile-product-actions";
import { OutboundLink } from "@/components/outbound-link";
import { ProductGallery } from "@/components/product-gallery";
import { ReportListing } from "@/components/report-listing";
import { ShareButton } from "@/components/share-button";
import { SponsoredDisclosure } from "@/components/sponsored-disclosure";
import { VerifiedBadge } from "@/components/verified-badge";
import { appUrl, brand } from "@/config/brand";
import { getListingBySlug, getListingStats } from "@/lib/data/public-repository";
import { getListingDestination } from "@/lib/listing-destination";
import { formatCurrency, formatMoney } from "@/lib/money";

type Props = { params: Promise<{ slug: string }> };

function publicDestinationLinks(listing: NonNullable<Awaited<ReturnType<typeof getListingBySlug>>>) {
  const product = listing.product;
  const candidates: Array<[string, string | null | undefined]> = [
    ["Product website", product?.productUrl], ["Seller", product?.sellerUrl], ["Amazon", product?.amazonUrl],
    ["Flipkart", product?.flipkartUrl], ["Instagram", product?.instagramUrl], ["Brand website", product?.websiteUrl],
  ];
  const seen = new Set<string>();
  return candidates.flatMap(([label, value]) => {
    if (!value || seen.has(value)) return [];
    try {
      const url = new URL(value);
      if (!['http:', 'https:'].includes(url.protocol)) return [];
      seen.add(value);
      return [{ label, href: url.toString() }];
    } catch { return []; }
  });
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const listing = await getListingBySlug(slug);
  if (!listing || !listing.category.active || (listing.subcategory && !listing.subcategory.active) || listing.status !== "active" || listing.moderationStatus !== "approved" || (!listing.legacyMigrated && listing.allTimeTotal <= 0)) return { title: "Listing not found" };
  const title = `${listing.displayName} — ${formatMoney(listing.allTimeTotal)} sponsored`;
  const description = listing.description || `${listing.displayName} on the ${brand.name} sponsored discovery marketplace.`;
  const url = new URL(`/product/${listing.slug}`, appUrl());
  const image = listing.primaryImageUrl || listing.product?.productImageUrl || listing.brand?.logoUrl || listing.faviconUrl;
  return {
    title, description, alternates: { canonical: url },
    openGraph: { title, description, url, type: "website", images: image ? [image] : [] },
    twitter: { title, description, images: image ? [image] : [] },
  };
}

export default async function ProductPage({ params }: Props) {
  const { slug } = await params;
  const listing = await getListingBySlug(slug);
  if (!listing || !listing.category.active || (listing.subcategory && !listing.subcategory.active) || listing.status !== "active" || listing.moderationStatus !== "approved" || (!listing.legacyMigrated && listing.allTimeTotal <= 0)) notFound();
  const stats = await getListingStats(listing);
  const product = listing.product;
  const isProduct = listing.listingType === "product";
  const displayBrand = listing.brand?.name || product?.brandName;
  const primaryImage = listing.primaryImageUrl || product?.productImageUrl || listing.brand?.logoUrl || listing.faviconUrl;
  const destinationLinks = publicDestinationLinks(listing);
  const destination = getListingDestination(listing);
  const healthCategory = ["health-nutrition", "health-fitness-wellness", "skincare-beauty"].includes(listing.category.slug);
  const canonicalUrl = new URL(`/product/${listing.slug}`, appUrl()).toString();
  const jsonLd = isProduct ? {
    "@context": "https://schema.org",
    "@type": "Product",
    name: listing.displayName,
    description: listing.description || product?.longDescription || undefined,
    image: [primaryImage, ...(product?.additionalImages || [])].filter(Boolean),
    brand: displayBrand ? { "@type": "Brand", name: displayBrand } : undefined,
    category: listing.subcategory?.name || listing.category.name,
    url: canonicalUrl,
    offers: product?.price !== null && product?.price !== undefined && product.productUrl ? {
      "@type": "Offer", priceCurrency: product.currency, price: (product.discountedPrice ?? product.price) / 100,
      url: product.productUrl, availability: product.availabilityStatus ? `https://schema.org/${product.availabilityStatus}` : undefined,
    } : undefined,
  } : null;

  return (
    <div className="shell interior-page product-detail-page">
      <MarketplaceViewTracker eventType="product_view" listingId={listing.id} categoryId={listing.categoryId} subcategoryId={listing.subcategoryId || undefined} />
      {jsonLd ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} /> : null}
      <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/discover">Discover</Link><span aria-hidden="true">/</span><Link href={`/category/${listing.category.slug}`}>{listing.category.name}</Link>{listing.subcategory ? <><span aria-hidden="true">/</span><Link href={`/category/${listing.category.slug}/${listing.subcategory.slug}`}>{listing.subcategory.name}</Link></> : null}</nav>

      <section className="product-detail-hero">
        <ProductGallery productName={listing.displayName} primaryImageUrl={primaryImage} additionalImages={product?.additionalImages} preloadPrimaryImage />
        <div className="product-detail-summary">
          <span className="eyebrow">{listing.listingType} · sponsored discovery</span>
          <div className="product-detail-title"><h1>{listing.displayName}</h1><VerifiedBadge verified={listing.verified} /></div>
          {displayBrand ? listing.brand?.slug ? <Link className="product-detail-brand" href={`/brand/${listing.brand.slug}`}>by {displayBrand}</Link> : <p className="product-detail-brand">by {displayBrand}</p> : null}
          <p className="product-detail-description">{listing.description || "The promoter has not added a short description."}</p>
          {product?.price !== null && product?.price !== undefined ? <div className="product-price"><span>Price</span><strong>{formatCurrency(product.discountedPrice ?? product.price, product.currency)}</strong>{product.discountedPrice !== null && product.discountedPrice !== undefined ? <del>{formatCurrency(product.price, product.currency)}</del> : null}<small>Supplied by the promoter. Purchase happens on the external destination.</small></div> : null}
          <div className="product-detail-actions">{destination ? <OutboundLink className="primary-link" href={destination.href} listingId={listing.id}>{destination.label} ↗</OutboundLink> : <span className="destination-unavailable">Destination currently unavailable</span>}<Link className="secondary-button" href={`/submit?listing=${encodeURIComponent(listing.slug)}`}>{stats.overallRank === 1 ? "Challenge #1" : "Move Up the Board"}</Link><ShareButton title={`${listing.displayName} on ${brand.name}`} url={`/product/${listing.slug}`} /></div>
          {destination ? <p className="external-destination-note">Opens {destination.domain} in a new tab ↗</p> : null}
          <SponsoredDisclosure />
        </div>
      </section>

      <section className="sponsored-rank-panel" aria-labelledby="sponsored-rank-title">
        <div className="sponsored-rank-panel__heading"><span className="eyebrow">Transparent paid placement</span><h2 id="sponsored-rank-title">Sponsored ranking</h2></div>
        <div className="sponsored-rank-grid">
          <div><span>Overall rank</span><strong>{stats.overallRank ? `#${stats.overallRank}` : "—"}</strong><small>of {stats.totalEntries.toLocaleString("en-IN")}</small></div>
          <div><span>Category rank</span><strong>{stats.categoryRank ? `#${stats.categoryRank}` : "—"}</strong><small>of {stats.totalInCategory.toLocaleString("en-IN")}</small></div>
          <div><span>Subcategory rank</span><strong>{stats.subcategoryRank ? `#${stats.subcategoryRank}` : "—"}</strong><small>{listing.subcategory ? `of ${stats.totalInSubcategory.toLocaleString("en-IN")}` : "Not categorised"}</small></div>
          <div><span>Sponsored total</span><strong>{formatMoney(listing.allTimeTotal)}</strong><small>Completed moves</small></div>
          <div><span>Top today</span><strong>{formatMoney(listing.todayTotal)}</strong><small>UTC daily cycle</small></div>
          <div><span>Outbound visits</span><strong>{listing.clickCount.toLocaleString()}</strong><small>{listing.lastBidAt ? `Last move ${new Date(listing.lastBidAt).toLocaleDateString()}` : "No completed move yet"}</small></div>
        </div>
      </section>

      <div className="product-information-grid">
        <section aria-labelledby="about-product-title"><span className="eyebrow">Promoter supplied</span><h2 id="about-product-title">About {listing.displayName}</h2><p>{product?.longDescription || listing.description || "No additional product information has been supplied."}</p>{product?.location ? <p><strong>Location:</strong> {product.location}</p> : null}</section>
        <section aria-labelledby="destination-links-title"><span className="eyebrow">Continue elsewhere</span><h2 id="destination-links-title">External destinations</h2>{destinationLinks.length ? <div className="destination-link-list">{destinationLinks.map((link) => <OutboundLink key={link.href} href={link.href} listingId={listing.id}>{link.label}<span aria-hidden="true">↗</span></OutboundLink>)}</div> : <p>This destination is currently unavailable. We&apos;ve kept you on Best Boli instead of sending you somewhere broken.</p>}<small>{brand.name} does not process product purchases, inventory, shipping or returns.</small><ReportListing listingId={listing.id} listingName={listing.displayName} /></section>
      </div>

      {healthCategory ? <aside className="health-disclaimer" aria-label="Health product disclaimer"><strong>Health product information</strong><p>{brand.healthDisclaimer} Sponsored rank is not proof of efficacy or safety.</p></aside> : null}
      {destination ? <MobileProductActions productName={listing.displayName} listingId={listing.id} visitHref={destination.href} bidHref={`/submit?listing=${encodeURIComponent(listing.slug)}`} visitLabel={`${destination.label} ↗`} bidLabel={stats.overallRank === 1 ? "Challenge #1" : "Move Up"} /> : null}
    </div>
  );
}
