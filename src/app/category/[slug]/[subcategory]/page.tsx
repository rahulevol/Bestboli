import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MarketplacePagination, type MarketplaceSearchParams } from "@/components/marketplace-pagination";
import { MarketplaceViewTracker } from "@/components/marketplace-view-tracker";
import { VisualProductCard } from "@/components/product-card";
import { SponsoredDisclosure } from "@/components/sponsored-disclosure";
import { getCategory, getMarketplace, getSubcategory } from "@/lib/data/public-repository";
import type { MarketplaceFilters } from "@/types/domain";

type Props = { params: Promise<{ slug: string; subcategory: string }>; searchParams: Promise<MarketplaceSearchParams> };
const sortValues = new Set<NonNullable<MarketplaceFilters["sort"]>>(["highest-bid", "today", "trending", "newest", "most-clicked"]);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, subcategory: subcategorySlug } = await params;
  const [category, subcategory] = await Promise.all([getCategory(slug), getSubcategory(slug, subcategorySlug)]);
  if (!category || !subcategory) return { title: "Subcategory not found" };
  return { title: `Top ${subcategory.name} in India — sponsored rankings`, description: `${subcategory.description} Rankings are determined by verified promotional spend.`, alternates: { canonical: `/category/${category.slug}/${subcategory.slug}` } };
}

export default async function SubcategoryPage({ params, searchParams }: Props) {
  const [{ slug, subcategory: subcategorySlug }, query] = await Promise.all([params, searchParams]);
  const [category, subcategory] = await Promise.all([getCategory(slug), getSubcategory(slug, subcategorySlug)]);
  if (!category || !subcategory) notFound();
  const requestedSort = typeof query.sort === "string" ? query.sort : "highest-bid";
  const sort = sortValues.has(requestedSort as NonNullable<MarketplaceFilters["sort"]>) ? requestedSort as NonNullable<MarketplaceFilters["sort"]> : "highest-bid";
  const page = Math.max(1, Number(typeof query.page === "string" ? query.page : 1) || 1);
  const marketplace = await getMarketplace({ categorySlug: category.slug, subcategorySlug: subcategory.slug, sort, page });

  return (
    <div className="shell interior-page category-marketplace-page">
      <MarketplaceViewTracker eventType="category_view" categoryId={category.id} subcategoryId={subcategory.id} />
      <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/categories">Categories</Link><span aria-hidden="true">/</span><Link href={`/category/${category.slug}`}>{category.name}</Link><span aria-hidden="true">/</span><span aria-current="page">{subcategory.name}</span></nav>
      <header className="category-hero category-hero--marketplace">
        <span className="eyebrow">{category.name} · sponsored ranking</span><h1>{subcategory.name}</h1><p>{subcategory.description}</p>
        <div className="category-hero__actions"><Link className="primary-link" href={`/submit?category=${encodeURIComponent(category.slug)}&subcategory=${encodeURIComponent(subcategory.slug)}`}>Promote here</Link><Link className="secondary-button" href={`/category/${category.slug}`}>All {category.name}</Link></div>
      </header>
      <SponsoredDisclosure />
      <section className="marketplace-results category-marketplace-results" aria-labelledby="subcategory-ranking-title">
        <div className="marketplace-results__heading"><div><span className="eyebrow">{marketplace.total.toLocaleString("en-IN")} placements</span><h2 id="subcategory-ranking-title">{sort === "today" ? "Top today" : sort === "trending" ? "Trending" : "Sponsored ranking"}</h2></div><nav className="marketplace-sort-tabs" aria-label="Sort subcategory listings"><Link className={sort === "highest-bid" ? "active" : ""} href={`/category/${category.slug}/${subcategory.slug}?sort=highest-bid`}>Overall</Link><Link className={sort === "today" ? "active" : ""} href={`/category/${category.slug}/${subcategory.slug}?sort=today`}>Today</Link><Link className={sort === "trending" ? "active" : ""} href={`/category/${category.slug}/${subcategory.slug}?sort=trending`}>Trending</Link></nav></div>
        {marketplace.entries.length ? <div className="product-card-grid">{marketplace.entries.map((listing, index) => <VisualProductCard key={listing.id} listing={listing} preloadImage={marketplace.page === 1 && index < 2} />)}</div> : <div className="empty-marketplace-state"><h3>Be first in {subcategory.name}</h3><p>Listings appear after verified Razorpay capture and any required content moderation are complete.</p><Link className="primary-link" href={`/submit?category=${encodeURIComponent(category.slug)}&subcategory=${encodeURIComponent(subcategory.slug)}`}>Claim the first position</Link></div>}
        <MarketplacePagination page={marketplace.page} pageSize={marketplace.pageSize} total={marketplace.total} basePath={`/category/${category.slug}/${subcategory.slug}`} searchParams={query} />
      </section>
    </div>
  );
}
