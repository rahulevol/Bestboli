import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MarketplacePagination, type MarketplaceSearchParams } from "@/components/marketplace-pagination";
import { MarketplaceViewTracker } from "@/components/marketplace-view-tracker";
import { VisualProductCard } from "@/components/product-card";
import { SponsoredDisclosure } from "@/components/sponsored-disclosure";
import { getCategory, getMarketplace, getSubcategories } from "@/lib/data/public-repository";
import type { MarketplaceFilters } from "@/types/domain";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<MarketplaceSearchParams> };
const sortValues = new Set<NonNullable<MarketplaceFilters["sort"]>>(["highest-bid", "today", "trending", "newest", "most-clicked"]);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const category = await getCategory(slug);
  return category ? {
    title: `Top ${category.name} in India — sponsored rankings`,
    description: `${category.description} Browse transparent rankings based on verified promotional spend.`,
    alternates: { canonical: `/category/${slug}` },
  } : { title: "Category not found" };
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const category = await getCategory(slug);
  if (!category) notFound();
  const requestedSort = typeof query.sort === "string" ? query.sort : "highest-bid";
  const sort = sortValues.has(requestedSort as NonNullable<MarketplaceFilters["sort"]>) ? requestedSort as NonNullable<MarketplaceFilters["sort"]> : "highest-bid";
  const page = Math.max(1, Number(typeof query.page === "string" ? query.page : 1) || 1);
  const [subcategories, marketplace] = await Promise.all([
    getSubcategories(category.id),
    getMarketplace({ categorySlug: category.slug, sort, page }),
  ]);

  return (
    <div className="shell interior-page category-marketplace-page">
      <MarketplaceViewTracker eventType="category_view" categoryId={category.id} />
      <header className="category-hero category-hero--marketplace">
        <span className="eyebrow">Sponsored category ranking</span>
        <h1>{category.name}</h1>
        <p>{category.description}</p>
        <div className="category-hero__actions">
          <Link className="primary-link" href={`/submit?category=${encodeURIComponent(category.slug)}`}>Promote in {category.name}</Link>
          <Link className="secondary-button" href="/discover">Discover everything</Link>
        </div>
      </header>
      <SponsoredDisclosure />
      {subcategories.length ? <nav className="subcategory-navigation" aria-label={`${category.name} subcategories`}>{subcategories.map((subcategory) => <Link key={subcategory.id} href={`/category/${category.slug}/${subcategory.slug}`}>{subcategory.name}</Link>)}</nav> : null}

      <section className="marketplace-results category-marketplace-results" aria-labelledby="category-ranking-title">
        <div className="marketplace-results__heading">
          <div><span className="eyebrow">{marketplace.total.toLocaleString("en-IN")} active placements</span><h2 id="category-ranking-title">{sort === "today" ? "Top today" : sort === "trending" ? "Trending now" : "Sponsored ranking"}</h2></div>
          <nav className="marketplace-sort-tabs" aria-label="Sort category listings">
            <Link className={sort === "highest-bid" ? "active" : ""} href={`/category/${category.slug}?sort=highest-bid`}>Overall</Link>
            <Link className={sort === "today" ? "active" : ""} href={`/category/${category.slug}?sort=today`}>Today</Link>
            <Link className={sort === "trending" ? "active" : ""} href={`/category/${category.slug}?sort=trending`}>Trending</Link>
            <Link className={sort === "newest" ? "active" : ""} href={`/category/${category.slug}?sort=newest`}>Newest</Link>
          </nav>
        </div>
        {marketplace.entries.length ? <div className="product-card-grid">{marketplace.entries.map((listing, index) => <VisualProductCard key={listing.id} listing={listing} preloadImage={marketplace.page === 1 && index < 2} />)}</div> : <div className="empty-marketplace-state"><h3>This position is open</h3><p>No approved sponsored listings match this view yet.</p><Link className="primary-link" href={`/submit?category=${encodeURIComponent(category.slug)}`}>Claim the first position</Link></div>}
        <MarketplacePagination page={marketplace.page} pageSize={marketplace.pageSize} total={marketplace.total} basePath={`/category/${category.slug}`} searchParams={query} />
      </section>
    </div>
  );
}
