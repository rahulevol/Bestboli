import type { Metadata } from "next";
import Link from "next/link";
import { MarketplaceFilters } from "@/components/marketplace-filters";
import { MarketplacePagination, type MarketplaceSearchParams } from "@/components/marketplace-pagination";
import { VisualProductCard } from "@/components/product-card";
import { SponsoredDisclosure } from "@/components/sponsored-disclosure";
import { getCategories, getMarketplace, getSubcategories } from "@/lib/data/public-repository";
import { parseMarketplaceFilters } from "@/lib/marketplace/filters";

type Props = { searchParams: Promise<MarketplaceSearchParams> };

export const metadata: Metadata = {
  title: "Discover sponsored products and brands",
  description: "Search and filter products, brands, websites, apps and services ranked by verified promotional spend in India.",
  alternates: { canonical: "/discover" },
};

export default async function DiscoverPage({ searchParams }: Props) {
  const rawSearchParams = await searchParams;
  const filters = parseMarketplaceFilters(rawSearchParams);
  const [categories, subcategories, marketplace] = await Promise.all([
    getCategories(),
    getSubcategories(),
    getMarketplace(filters),
  ]);

  return (
    <div className="shell interior-page discover-page">
      <header className="marketplace-page-heading">
        <div>
          <span className="eyebrow">Products compete. You discover.</span>
          <h1>Discover what is bidding for attention</h1>
          <p>Explore products, brands and businesses across India. Every position is transparent and paid for by the promoter.</p>
        </div>
        <Link className="primary-link" href="/submit">Promote a product</Link>
      </header>

      <SponsoredDisclosure />
      <MarketplaceFilters filters={filters} categories={categories} subcategories={subcategories} />

      <section className="marketplace-results" aria-labelledby="marketplace-results-title">
        <div className="marketplace-results__heading">
          <div>
            <span className="eyebrow">{marketplace.total.toLocaleString("en-IN")} ranked listings</span>
            <h2 id="marketplace-results-title">Marketplace results</h2>
          </div>
          <p>{filters.sort === "trending" ? "Trending is calculated separately from the paid leaderboard using recent real activity." : "Rank follows verified promotional spend."}</p>
        </div>

        {marketplace.entries.length ? (
          <div className="product-card-grid">
            {marketplace.entries.map((listing, index) => (
              <VisualProductCard key={listing.id} listing={listing} preloadImage={marketplace.page === 1 && index < 2} />
            ))}
          </div>
        ) : (
          <div className="empty-marketplace-state">
            <h3>No matching listings yet</h3>
            <p>Try clearing a filter, or claim the first sponsored position in this market.</p>
            <Link className="primary-link" href="/submit">List a product</Link>
          </div>
        )}

        <MarketplacePagination
          page={marketplace.page}
          pageSize={marketplace.pageSize}
          total={marketplace.total}
          basePath="/discover"
          searchParams={rawSearchParams}
        />
      </section>
    </div>
  );
}
