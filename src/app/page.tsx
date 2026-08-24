import Link from "next/link";
import { Leaderboard } from "@/components/leaderboard";
import { CompactProductCard, VisualProductCard } from "@/components/product-card";
import { SponsoredDisclosure } from "@/components/sponsored-disclosure";
import { getAudienceStats } from "@/lib/analytics";
import { demoModeEnabled } from "@/lib/data/fixtures";
import { getCategories, getMarketplace, getMarketplaceStats, getRecentActivity } from "@/lib/data/public-repository";
import { formatMoney, minOpeningBidMinor } from "@/lib/money";
import type { LeaderboardPage, ListingType, MarketplaceFilters } from "@/types/domain";

type Props = { searchParams: Promise<{ tab?: string; period?: string }> };
type HomeTab = "overall" | "today" | "products" | "brands" | "websites";

function selectedTab(tab: string | undefined, period: string | undefined): HomeTab {
  if (period === "today") return "today";
  return ["overall", "today", "products", "brands", "websites"].includes(tab || "") ? tab as HomeTab : "overall";
}

function tabFilters(tab: HomeTab): MarketplaceFilters {
  if (tab === "today") return { sort: "today" };
  const listingType: ListingType | undefined = tab === "products" ? "product" : tab === "brands" ? "brand" : tab === "websites" ? "website" : undefined;
  return { listingType, sort: "highest-bid" };
}

export default async function Home({ searchParams }: Props) {
  const query = await searchParams;
  const tab = selectedTab(query.tab, query.period);
  const [stats, audience, categories, topToday, mainMarket, newest, trending, activity] = await Promise.all([
    getMarketplaceStats(), getAudienceStats(), getCategories(), getMarketplace({ sort: "today" }),
    getMarketplace(tabFilters(tab)), getMarketplace({ listingType: "product", sort: "newest" }),
    getMarketplace({ listingType: "product", sort: "trending" }), getRecentActivity(undefined, 8),
  ]);
  const leader = mainMarket.entries[0];
  const board: LeaderboardPage = {
    entries: mainMarket.entries.slice(0, 12), total: mainMarket.total, page: 1, pageSize: 12,
    period: tab === "today" ? "today" : "all-time", listingType: tabFilters(tab).listingType,
  };
  const categoryOrder = ["books", "skincare-beauty", "health-nutrition", "fashion-clothing", "food-beverages", "electronics", "apps-software", "services"];
  const featuredCategories = categoryOrder.flatMap((slug) => categories.find((category) => category.slug === slug) || []);
  const liveMetrics = [
    { label: "Products listed", value: stats.productCount.toLocaleString("en-IN") },
    { label: "Brands", value: stats.brandCount.toLocaleString("en-IN") },
    { label: "Verified sponsored spend", value: formatMoney(stats.totalVerifiedSpend, { compact: true }) },
    { label: audience.configured ? "Visitors" : "Ranked listings", value: (audience.configured ? audience.visitors : stats.listingCount).toLocaleString("en-IN") },
  ];

  return (
    <>
      <section className="home-hero shell">
        {demoModeEnabled() ? <div className="demo-banner">Development preview · all example brands and products are fictional and clearly separated from production</div> : null}
        <div className="home-hero__content">
          <div className="home-hero__copy"><span className="eyebrow">India&apos;s open market for attention</span><h1>Brands bid.<br /><em>People discover.</em></h1><p>Products, brands and businesses compete for transparent sponsored positions. Server-confirmed Razorpay payments decide the rank—nothing hidden, nothing subjective.</p><div className="home-hero__actions"><Link className="primary-link" href="#leaderboard-title">Explore rankings</Link><Link className="secondary-button" href="/submit">List your product</Link></div></div>
          <aside className="home-leader-card" aria-label="Current sponsored leader"><span className="eyebrow">Current sponsored #1</span>{leader ? <><div className="home-leader-card__rank">#01</div><h2><Link href={leader.listingType === "brand" ? `/brand/${leader.brand?.slug || leader.slug}` : `/product/${leader.slug}`}>{leader.displayName}</Link></h2><p>{leader.brand?.name || leader.category.name}</p><strong>{formatMoney(leader.allTimeTotal)}</strong><small>verified promotional spend</small><Link href={`/submit?listing=${encodeURIComponent(leader.slug)}`}>Outbid the leader →</Link></> : <><div className="home-leader-card__rank">#—</div><h2>The top spot is open</h2><p>Be the first approved placement.</p><Link href="/submit">Start with {formatMoney(minOpeningBidMinor())} →</Link></>}</aside>
        </div>
      </section>

      <section className="home-stats" aria-label="Live marketplace statistics"><div className="shell home-stats__grid">{liveMetrics.map((metric) => <div key={metric.label}><strong>{metric.value}</strong><span>{metric.label}</span></div>)}</div></section>

      <section className="shell home-section home-top-today" aria-labelledby="top-today-title">
        <div className="home-section__heading"><div><span className="eyebrow">Fresh movement</span><h2 id="top-today-title">Top ranked today</h2><p>Only verified captured promotional spend from the current India business day.</p></div><Link href="/?tab=today#leaderboard-title">See today&apos;s leaderboard →</Link></div>
        <SponsoredDisclosure compact />
        {topToday.entries.length ? <div className="home-top-today__grid">{topToday.entries.slice(0, 5).map((listing, index) => <CompactProductCard key={listing.id} listing={listing} preloadImage={index === 0} sponsoredAmount={listing.todayTotal} sponsoredAmountLabel="sponsored today" />)}</div> : <div className="empty-marketplace-state"><h3>Today&apos;s positions are open</h3><p>No captured bids have been credited today.</p></div>}
      </section>

      <section className="home-category-band"><div className="shell home-section" aria-labelledby="browse-categories-title"><div className="home-section__heading"><div><span className="eyebrow">Find your lane</span><h2 id="browse-categories-title">Browse categories</h2></div><Link href="/categories">All categories →</Link></div><div className="home-category-grid">{featuredCategories.map((category, index) => <Link key={category.id} href={`/category/${category.slug}`}><span>{String(index + 1).padStart(2, "0")}</span><strong>{category.name}</strong><small>View sponsored ranking</small></Link>)}</div></div></section>

      <section className="shell home-section home-leaderboard" aria-labelledby="leaderboard-title">
        <div className="home-section__heading home-section__heading--leaderboard"><div><span className="eyebrow">Public sponsored ledger</span><h2 id="leaderboard-title">Leaderboard</h2><p>Rank = eligible, server-verified captured promotional spend.</p></div><Link href="/discover">Open Discover →</Link></div>
        <nav className="leaderboard-tabs" aria-label="Leaderboard view">{(["overall", "today", "products", "brands", "websites"] as const).map((value) => <Link key={value} className={tab === value ? "active" : ""} href={`/?tab=${value}#leaderboard-title`}>{value[0].toUpperCase() + value.slice(1)}</Link>)}</nav>
        <Leaderboard board={board} activity={activity} />
        {mainMarket.total > board.entries.length ? <div className="home-leaderboard__more"><Link className="secondary-button" href={`/discover${tabFilters(tab).listingType ? `?listingType=${tabFilters(tab).listingType}` : ""}`}>View all {mainMarket.total.toLocaleString("en-IN")} placements</Link></div> : null}
      </section>

      <section className="shell home-section home-discovery-pair" aria-label="Recently added and trending products">
        <div><div className="home-section__heading"><div><span className="eyebrow">New arrivals</span><h2>Recently added</h2></div><Link href="/discover?sort=newest&listingType=product">See all →</Link></div>{newest.entries.length ? <div className="home-visual-grid">{newest.entries.slice(0, 4).map((listing) => <VisualProductCard key={listing.id} listing={listing} />)}</div> : <p className="muted-copy">No newly approved products yet.</p>}</div>
        <div><div className="home-section__heading"><div><span className="eyebrow">Separate signal</span><h2>Trending</h2><p>Recent real bids and visits; this does not alter paid rank.</p></div><Link href="/discover?sort=trending&listingType=product">See all →</Link></div>{trending.entries.length ? <div className="home-visual-grid">{trending.entries.slice(0, 4).map((listing) => <VisualProductCard key={listing.id} listing={listing} />)}</div> : <p className="muted-copy">Trending data will appear as approved activity arrives.</p>}</div>
      </section>

      <section className="home-final-cta"><div className="shell"><span className="eyebrow">Ready to compete?</span><h2>Put your product on the board.</h2><p>Choose a target, pay securely through Razorpay, and go live only after verified capture and any required listing moderation.</p><Link className="primary-link" href="/submit">Submit a listing</Link></div></section>
    </>
  );
}
