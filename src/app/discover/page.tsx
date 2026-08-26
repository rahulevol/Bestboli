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
  title: "Explore the board",
  description: "Search products, brands, websites, apps and services competing for attention on an open sponsored leaderboard.",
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
          <h1>Explore the board.</h1>
          <p>Products, brands, apps and ideas are competing for attention. Find something worth clicking.</p>
        </div>
        <Link className="primary-link" href="/submit">Enter the Board →</Link>
      </header>

      <SponsoredDisclosure />
      <MarketplaceFilters filters={filters} categories={categories} subcategories={subcategories} />

      <section className="marketplace-results" aria-labelledby="marketplace-results-title">
        <div className="marketplace-results__heading">
          <div>
            <span className="eyebrow">{marketplace.total.toLocaleString()} ranked listings</span>
            <h2 id="marketplace-results-title">See what&apos;s rising</h2>
          </div>
          <p>{filters.sort === "trending" ? "Trending reflects recent activity and stays separate from sponsored rank." : "Completed promotional bids determine position."}</p>
        </div>

        {marketplace.entries.length ? (
          <div className="product-card-grid">
            {marketplace.entries.map((listing, index) => (
              <VisualProductCard key={listing.id} listing={listing} preloadImage={marketplace.page === 1 && index < 2} />
            ))}
          </div>
        ) : (
          <div className="empty-marketplace-state">
            <h3>Nothing owns this corner yet.</h3>
            <p>Try another search—or be the first to enter it.</p>
            <Link className="primary-link" href="/submit">Enter This Category →</Link>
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
