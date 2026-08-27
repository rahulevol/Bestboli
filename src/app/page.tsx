import type { Metadata } from "next";
import Link from "next/link";
import { Leaderboard } from "@/components/leaderboard";
import { OutboundLink } from "@/components/outbound-link";
import { CompactProductCard, VisualProductCard } from "@/components/product-card";
import { SponsoredDisclosure } from "@/components/sponsored-disclosure";
import { demoModeEnabled } from "@/lib/data/fixtures";
import { getCategories, getMarketplace, getMarketplaceStats, getRecentActivity } from "@/lib/data/public-repository";
import { getListingDestination } from "@/lib/listing-destination";
import { formatMoney, minOpeningBidMinor } from "@/lib/money";
import { serializeStructuredData, websiteStructuredData } from "@/lib/seo/site-identity";
import type { LeaderboardPage, MarketplaceFilters } from "@/types/domain";

export const metadata: Metadata = {
  title: { absolute: "Best Boli — Live Sponsored Product & Website Leaderboard" },
  description: "Best Boli is the open sponsored leaderboard for discovering products, brands, apps, websites and services. See every paid position and who ranks first.",
  alternates: { canonical: "/" },
};

type Props = { searchParams: Promise<{ tab?: string; period?: string }> };
type HomeTab = "overall" | "today" | "products" | "brands" | "websites";

const selectedTab = (tab?: string, period?: string): HomeTab => period === "today" ? "today" : ["overall", "today", "products", "brands", "websites"].includes(tab || "") ? tab as HomeTab : "overall";
const tabFilters = (tab: HomeTab): MarketplaceFilters => ({
  listingType: tab === "products" ? "product" : tab === "brands" ? "brand" : tab === "websites" ? "website" : undefined,
  sort: tab === "today" ? "today" : "highest-bid",
});

const howItWorks = [
  ["01", "List", "Bring something worth discovering."],
  ["02", "Make your move", "Choose how much attention you're competing for."],
  ["03", "Rise", "The stronger the sponsored position, the higher you move."],
  ["04", "Get discovered", "Visitors continue directly to your destination."],
] as const;

export default async function Home({ searchParams }: Props) {
  const query = await searchParams;
  const tab = selectedTab(query.tab, query.period);
  const [stats, categories, topToday, mainMarket, newest, trending, activity] = await Promise.all([
    getMarketplaceStats(), getCategories(), getMarketplace({ sort: "today" }), getMarketplace(tabFilters(tab)),
    getMarketplace({ listingType: "product", sort: "newest" }), getMarketplace({ listingType: "product", sort: "trending" }),
    getRecentActivity(undefined, 8),
  ]);
  const leader = mainMarket.entries[0];
  const destination = leader ? getListingDestination(leader) : null;
  const board: LeaderboardPage = { entries: mainMarket.entries.slice(0, 12), total: mainMarket.total, page: 1, pageSize: 12, period: tab === "today" ? "today" : "all-time", listingType: tabFilters(tab).listingType };
  const categoryOrder = ["books", "skincare-beauty", "health-nutrition", "fashion-clothing", "food-beverages", "electronics", "apps-software", "services"];
  const featuredCategories = categoryOrder.flatMap((slug) => categories.find((category) => category.slug === slug) || []);
  const showScaleMetrics = stats.listingCount >= 25 || stats.brandCount >= 10 || stats.totalVerifiedSpend >= 500_000;

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeStructuredData(websiteStructuredData()) }} />
      <section className="shell home-section home-leaderboard home-leaderboard--first" aria-labelledby="leaderboard-title">
        {demoModeEnabled() ? <div className="demo-banner">Development preview · all example listings are fictional</div> : null}
        <div className="home-section__heading home-section__heading--leaderboard"><div><span className="eyebrow">Best Boli · Live sponsored leaderboard</span><h1 id="leaderboard-title">See who owns the top spot.</h1><p>Best Boli ranks products, brands, apps and websites by their visible sponsored position—so the leaderboard is the first thing every visitor sees.</p></div><Link className="primary-link home-leaderboard__cta" href="/submit">Claim Your Position <span aria-hidden="true">→</span></Link></div>
        <nav className="leaderboard-tabs" aria-label="Leaderboard view">{(["overall", "today", "products", "brands", "websites"] as const).map((value) => <Link key={value} className={tab === value ? "active" : ""} href={`/?tab=${value}#leaderboard-title`}>{value[0].toUpperCase() + value.slice(1)}</Link>)}</nav>
        <Leaderboard board={board} activity={activity} />
        {mainMarket.total > board.entries.length ? <div className="home-leaderboard__more"><Link className="secondary-button" href="/discover">Browse All Rankings →</Link></div> : null}
      </section>

      <section className="home-hero home-hero--supporting shell">
        <div className="home-hero__content">
          <div className="home-hero__copy"><span className="eyebrow">The open board for attention</span><h2>Bid for attention.<br /><em>Discover what rises.</em></h2><p>Products, brands, apps and ideas compete for visible sponsored positions. Explore what&apos;s moving, see who&apos;s leading and discover where the attention is going.</p><div className="home-hero__actions"><Link className="primary-link" href="#leaderboard-title">See What&apos;s Winning <span aria-hidden="true">→</span></Link><Link className="secondary-button" href="/submit">Enter the Board <span aria-hidden="true">→</span></Link></div></div>
          <aside className="home-leader-card" aria-label="Leading the board"><span className="eyebrow">Leading the board</span>{leader ? <><div className="home-leader-card__rank">#01</div><h2>{destination ? <OutboundLink href={destination.href} listingId={leader.id}>{leader.displayName}</OutboundLink> : leader.displayName}</h2><p>{leader.category.name}{destination ? ` · ${destination.domain}` : ""}</p><strong>{formatMoney(leader.allTimeTotal)}</strong><small>Sponsored total</small><div className="home-leader-card__actions">{destination ? <OutboundLink href={destination.href} listingId={leader.id}>{destination.label} ↗</OutboundLink> : null}<Link href={`/submit?listing=${encodeURIComponent(leader.slug)}`}>Challenge #1 →</Link></div></> : <><div className="home-leader-card__rank">#—</div><h2>The top spot is open.</h2><p>One move could own it.</p><Link href="/submit">Enter from {formatMoney(minOpeningBidMinor())} →</Link></>}</aside>
        </div>
      </section>

      <section className="home-signal-band"><div className="shell">{showScaleMetrics ? <>{[{ label: "Listings", value: stats.listingCount.toLocaleString() }, { label: "Brands", value: stats.brandCount.toLocaleString() }, { label: "Sponsored total", value: formatMoney(stats.totalVerifiedSpend, { compact: true }) }].map((metric) => <div key={metric.label}><strong>{metric.value}</strong><span>{metric.label}</span></div>)}</> : <>{["Live rankings", "Open discovery", "Transparent positions", "Direct destination traffic"].map((label) => <div key={label}><span className="signal-mark" aria-hidden="true">↗</span><strong>{label}</strong></div>)}</>}</div></section>

      <section className="shell home-section home-manifesto"><span className="eyebrow">What Best Boli is</span><h2>Attention usually has a price.<br />Here, you can actually see it.</h2><p>Best Boli turns sponsored visibility into an open leaderboard. Listings compete for placement while visitors discover products, brands and ideas they may never have found otherwise.</p></section>

      <section className="shell home-section home-top-today" aria-labelledby="top-today-title"><div className="home-section__heading"><div><span className="eyebrow">Moving today</span><h2 id="top-today-title">What&apos;s moving right now.</h2><p>Today&apos;s board refreshes on a UTC daily cycle.</p></div><Link href="/?tab=today#leaderboard-title">See Who&apos;s Rising →</Link></div><SponsoredDisclosure compact />{topToday.entries.length ? <div className="home-top-today__grid">{topToday.entries.slice(0, 5).map((listing, index) => <CompactProductCard key={listing.id} listing={listing} preloadImage={index === 0} sponsoredAmount={listing.todayTotal} sponsoredAmountLabel="today's backing" />)}</div> : <div className="empty-marketplace-state"><h3>No movement today.</h3><p>The board is waiting.</p><Link className="primary-link" href="/submit">Make the First Move →</Link></div>}</section>

      <section className="home-category-band"><div className="shell home-section" aria-labelledby="browse-categories-title"><div className="home-section__heading"><div><span className="eyebrow">Find your corner</span><h2 id="browse-categories-title">Every interest has a board.</h2></div><Link href="/categories">Explore All Categories →</Link></div><div className="home-category-grid">{featuredCategories.map((category, index) => <Link key={category.id} href={`/category/${category.slug}`}><span>{String(index + 1).padStart(2, "0")}</span><strong>{category.name}</strong><small>Explore the ranking →</small></Link>)}</div></div></section>

      <section className="shell home-section home-discovery-pair" aria-label="Fresh and trending listings"><div><div className="home-section__heading"><div><span className="eyebrow">Fresh on the board</span><h2>Recently added</h2></div><Link href="/discover?sort=newest&listingType=product">Discover the Newcomers →</Link></div>{newest.entries.length ? <div className="home-visual-grid">{newest.entries.slice(0, 4).map((listing) => <VisualProductCard key={listing.id} listing={listing} />)}</div> : <div className="empty-marketplace-state"><h3>Quiet board.</h3><p>Nothing new has entered yet.</p></div>}</div><div><div className="home-section__heading"><div><span className="eyebrow">Beyond the bidding</span><h2>Getting attention.</h2><p>Recent visits and movement—kept separate from sponsored rank.</p></div><Link href="/discover?sort=trending&listingType=product">Discover the Movers →</Link></div>{trending.entries.length ? <div className="home-visual-grid">{trending.entries.slice(0, 4).map((listing) => <VisualProductCard key={listing.id} listing={listing} />)}</div> : <div className="empty-marketplace-state"><h3>Quiet board.</h3><p>Trending activity will appear as people explore.</p></div>}</div></section>

      <section className="home-how"><div className="shell home-section"><div className="home-section__heading"><div><span className="eyebrow">How it works</span><h2>Four steps. One visible board.</h2></div><Link href="/rules">See the Full Rules →</Link></div><ol>{howItWorks.map(([number, title, copy]) => <li key={number}><span>{number}</span><h3>{title}</h3><p>{copy}</p></li>)}</ol></div></section>

      <section className="shell home-section home-trust"><span className="eyebrow">Built to be understood</span><h2>Trust the mechanism, not a badge.</h2><div>{[["Sponsored stays sponsored.", "Paid placement is always labelled."], ["Your destination stays yours.", "Visitors continue directly to your website, store or app."], ["No mystery ranking score.", "The sponsored board follows one visible competitive mechanism."], ["Real activity stays separate.", "Trending never secretly alters paid placement."]].map(([title, copy]) => <article key={title}><h3>{title}</h3><p>{copy}</p></article>)}</div></section>

      <section className="home-final-cta"><div className="shell"><span className="eyebrow">Think you belong up here?</span><h2>Watching the board is fun.<br />Being on it is better.</h2><p>If it&apos;s worth discovering, put it on the board.</p><Link className="primary-link" href="/submit">Make Your Move →</Link></div></section>
    </>
  );
}
