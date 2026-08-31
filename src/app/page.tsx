import type { Metadata } from "next";
import Link from "next/link";
import { EditorialLink, LiveIndicator, SectionLabel, SplitHeadline, Ticker } from "@/components/editorial-ui";
import { Leaderboard } from "@/components/leaderboard";
import { ListingVisual } from "@/components/listing-visual";
import { LiveRankingPreview } from "@/components/live-ranking-preview";
import { OutboundLink } from "@/components/outbound-link";
import { CompactProductCard, VisualProductCard } from "@/components/product-card";
import { demoModeEnabled } from "@/lib/data/fixtures";
import { getCategories, getMarketplace, getMarketplaceStats, getRecentActivity } from "@/lib/data/public-repository";
import { getListingDestination } from "@/lib/listing-destination";
import { formatMoney } from "@/lib/money";
import { serializeStructuredData, websiteStructuredData } from "@/lib/seo/site-identity";
import type { LeaderboardPage, MarketplaceFilters } from "@/types/domain";

export const metadata: Metadata = {
  title: { absolute: "Best Boli — The Internet's Attention Board" },
  description: "See products, brands, apps, websites and services compete on the open sponsored leaderboard for internet attention.",
  alternates: { canonical: "/" },
};

type Props = { searchParams: Promise<{ tab?: string; period?: string }> };
type HomeTab = "overall" | "today" | "products" | "brands" | "websites" | "apps" | "services";

const homeTabs = ["overall", "today", "products", "brands", "websites", "apps", "services"] as const;
const selectedTab = (tab?: string, period?: string): HomeTab => period === "today" ? "today" : homeTabs.includes(tab as HomeTab) ? tab as HomeTab : "overall";
const tabFilters = (tab: HomeTab): MarketplaceFilters => ({
  listingType: tab === "products" ? "product" : tab === "brands" ? "brand" : tab === "websites" ? "website" : tab === "apps" ? "app" : tab === "services" ? "service" : undefined,
  sort: tab === "today" ? "today" : "highest-bid",
});

const howItWorks = [
  ["01", "LIST", "Bring something worth discovering."],
  ["02", "MOVE", "Choose your visible sponsored position."],
  ["03", "RISE", "Stronger backing moves you up the board."],
  ["04", "GET SEEN", "Visitors continue to your destination."],
] as const;

const trustStatements = [
  [["NO", "MYSTERY", "ALGORITHM."], "Sponsored rank means sponsored rank."],
  [["NO", "FAKE", "WINNERS."], "Trending and sponsored rankings stay separate."],
  [["YOUR", "DESTINATION", "STAYS YOURS."], "Visitors continue directly to your website, store or app."],
] as const;

export default async function Home({ searchParams }: Props) {
  const query = await searchParams;
  const tab = selectedTab(query.tab, query.period);
  const overallMarketRequest = getMarketplace({ sort: "highest-bid" });
  const selectedMarketRequest = tab === "overall" ? overallMarketRequest : getMarketplace(tabFilters(tab));
  const [stats, categories, selectedMarket, overallMarket, newest, trending, activity] = await Promise.all([
    getMarketplaceStats(),
    getCategories(),
    selectedMarketRequest,
    overallMarketRequest,
    getMarketplace({ sort: "newest" }),
    getMarketplace({ sort: "trending" }),
    getRecentActivity(undefined, 8),
  ]);
  const leader = overallMarket.entries[0];
  const destination = leader ? getListingDestination(leader) : null;
  const board: LeaderboardPage = {
    entries: selectedMarket.entries.slice(0, 12),
    total: selectedMarket.total,
    page: 1,
    pageSize: 12,
    period: tab === "today" ? "today" : "all-time",
    listingType: tabFilters(tab).listingType,
  };
  const categoryOrder = ["books", "skincare-beauty", "health-nutrition", "fashion-clothing", "food-beverages", "electronics", "apps-software", "services"];
  const featuredCategories = categoryOrder.flatMap((slug) => categories.find((category) => category.slug === slug) || []);
  const boardSignals = [
    [stats.listingCount.toLocaleString("en-IN"), "listings competing"],
    [stats.brandCount.toLocaleString("en-IN"), "brands on the board"],
    [formatMoney(stats.totalVerifiedSpend, { compact: true }), "visible sponsored total"],
  ];

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeStructuredData(websiteStructuredData()) }} />

      <section className="editorial-hero" aria-labelledby="home-hero-title">
        <div className="shell editorial-hero__canvas">
          {demoModeEnabled() ? <div className="demo-banner">Development preview · example listings are fictional</div> : null}
          <div className="editorial-hero__meta"><SectionLabel>The open board for attention</SectionLabel><span>Open rankings / Updated live</span></div>
          <div className="editorial-hero__headline">
            <h1 id="home-hero-title"><span>Bid for</span><strong>attention.</strong></h1>
            <p><span>Discover</span><span>what</span><strong>rises.</strong></p>
          </div>
          <div className="editorial-hero__intro">
            <p>Products, brands, apps and ideas compete for visible sponsored positions. Every move is public. Every destination is one click away.</p>
            <div><EditorialLink href="#leaderboard-title">See who&apos;s #1</EditorialLink><EditorialLink href="/submit" variant="text">Make your move</EditorialLink></div>
          </div>
          <LiveRankingPreview entries={overallMarket.entries.slice(0, 4)} />
          <div className="editorial-hero__coordinates" aria-hidden="true"><span>POSITION / 01</span><span>UPDATED / LIVE</span></div>
        </div>
      </section>

      <Ticker items={["Products", "Brands", "Apps", "Websites", "Services", "Creators"]} />

      <section className="attention-shift" aria-label="Attention. Who owns it?">
        <div className="attention-shift__word">Attention</div>
        <div className="shell attention-shift__question"><SectionLabel inverse>Live board</SectionLabel><SplitHeadline lines={["Who", "owns it?"]} /></div>
      </section>

      <section className="shell home-board" id="leaderboard-title" aria-labelledby="home-board-heading">
        <div className="home-board__header">
          <div><SectionLabel>Live board / paid positions</SectionLabel><SplitHeadline as="h2" id="home-board-heading" lines={["Who owns", "the internet", tab === "today" ? "today?" : "right now?"]} className="home-board__title" /></div>
          <div className="home-board__status"><LiveIndicator /><p>Completed promotional bids determine position. Trending never changes this order.</p></div>
        </div>
        <nav className="leaderboard-tabs" aria-label="Leaderboard view">
          {homeTabs.map((value) => <Link key={value} className={tab === value ? "active" : ""} href={`/?tab=${value}#leaderboard-title`}>{value}</Link>)}
        </nav>
        <Leaderboard board={board} activity={activity} />
        {selectedMarket.total > board.entries.length ? <div className="home-board__more"><EditorialLink href="/leaderboard" variant="text">Open the full board</EditorialLink></div> : null}
      </section>

      <section className="board-never-sleeps">
        <div className="shell board-never-sleeps__grid">
          <div className="board-never-sleeps__ranks" aria-hidden="true"><span>#05</span><span>#04</span><span>#03</span><span>#02</span><strong>#01</strong></div>
          <div><SectionLabel inverse>Always moving</SectionLabel><SplitHeadline lines={["The board", "never", "sleeps."]} /><p>Someone is always one move away from #1.</p></div>
          <dl>{boardSignals.map(([value, label]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        </div>
      </section>

      <section className="shell current-leader" aria-labelledby="current-leader-title">
        <div className="current-leader__rank" aria-hidden="true">01</div>
        {leader ? <ListingVisual listing={leader} priority className="current-leader__image" /> : <div className="current-leader__image current-leader__image--open"><span>TOP SPOT OPEN</span></div>}
        <div className="current-leader__copy">
          <SectionLabel>Current leader</SectionLabel>
          <h2 id="current-leader-title">{leader?.displayName || "This spot is open."}</h2>
          {leader ? <><p>{leader.category.name}{destination ? ` / ${destination.domain}` : ""}</p><strong>{formatMoney(leader.allTimeTotal)}</strong><small>Visible sponsored total</small></> : <p>One move could own the board.</p>}
          <div>{destination && leader ? <OutboundLink href={destination.href} listingId={leader.id}>{destination.label} ↗</OutboundLink> : null}<EditorialLink href={leader ? `/submit?listing=${encodeURIComponent(leader.slug)}` : "/submit"} variant="competition">Challenge #1</EditorialLink></div>
        </div>
      </section>

      <section className="home-manifesto-v2">
        <div className="shell">
          <SectionLabel>What Best Boli is</SectionLabel>
          <div className="home-manifesto-v2__line"><span>01</span><h2>Ads exist everywhere.</h2></div>
          <div className="home-manifesto-v2__line"><span>02</span><h2>Their ranking doesn&apos;t.</h2></div>
          <div className="home-manifesto-v2__line home-manifesto-v2__line--accent"><span>03</span><h2>So we made it visible.</h2></div>
          <p>Best Boli turns sponsored visibility into a public leaderboard.</p>
        </div>
      </section>

      <section className="home-category-index" aria-labelledby="category-index-title">
        <div className="shell">
          <div className="editorial-section-head"><div><SectionLabel>Pick your corner</SectionLabel><SplitHeadline as="h2" id="category-index-title" lines={["Every interest", "has a board."]} className="editorial-section-head__title" /></div><EditorialLink href="/categories" variant="text">All categories</EditorialLink></div>
          <div className="category-index">
            {featuredCategories.map((category, index) => <Link key={category.id} href={`/category/${category.slug}`}><span>{String(index + 1).padStart(2, "0")}</span><strong>{category.name}</strong><small>{category.description}</small><b aria-hidden="true">↗</b></Link>)}
          </div>
        </div>
      </section>

      <section className="shell fresh-board" aria-labelledby="fresh-board-title">
        <div className="editorial-section-head"><div><SectionLabel>Recently added</SectionLabel><SplitHeadline as="h2" id="fresh-board-title" lines={["Fresh on", "the board."]} className="editorial-section-head__title" /></div><EditorialLink href="/discover?sort=newest" variant="text">See the newcomers</EditorialLink></div>
        <div className="fresh-board__rail">
          {newest.entries.length ? newest.entries.slice(0, 6).map((listing) => <VisualProductCard key={listing.id} listing={listing} />) : <div className="empty-marketplace-state"><h3>This spot is open.</h3><p>Nothing new has entered yet.</p></div>}
        </div>
      </section>

      <section className="trending-board">
        <div className="shell">
          <div className="editorial-section-head"><div><SectionLabel inverse>Beyond the bids</SectionLabel><SplitHeadline as="h2" lines={["What's actually", "getting clicked?"]} className="editorial-section-head__title" /><p>Real visit activity, kept separate from sponsored position.</p></div><EditorialLink href="/discover?sort=trending" variant="text">See what&apos;s moving</EditorialLink></div>
          {trending.entries.length ? <div className="trending-board__list">{trending.entries.slice(0, 5).map((listing, index) => <CompactProductCard key={listing.id} listing={listing} sponsoredAmount={listing.todayTotal} sponsoredAmountLabel={index === 0 ? "leading activity" : "today's backing"} />)}</div> : <div className="empty-marketplace-state"><h3>Nothing is trending yet.</h3><p>The signal appears as people explore.</p></div>}
        </div>
      </section>

      <section className="home-how-v2" aria-labelledby="how-it-works-title">
        <div className="shell"><div className="editorial-section-head"><div><SectionLabel>How it works</SectionLabel><SplitHeadline as="h2" lines={["Four steps.", "One visible board."]} className="editorial-section-head__title" /></div><EditorialLink href="/rules" variant="text">Read the rules</EditorialLink></div><ol id="how-it-works-title">{howItWorks.map(([number, title, copy]) => <li key={number}><span>{number}</span><h3>{title}</h3><p>{copy}</p></li>)}</ol></div>
      </section>

      <section className="trust-manifesto">
        <div className="shell"><SectionLabel>Built to be understood</SectionLabel>{trustStatements.map(([lines, copy], index) => <article key={copy}><span>0{index + 1}</span><SplitHeadline as="h2" lines={lines} /><p>{copy}</p></article>)}</div>
      </section>

      <section className="home-final-cta-v2">
        <div className="shell"><SectionLabel inverse>Make your move</SectionLabel><SplitHeadline lines={["The top", "spot is", "temporary."]} /><p>Someone is always one move away.</p><div><EditorialLink href="/submit" variant="competition">Enter the board</EditorialLink><EditorialLink href="#leaderboard-title" variant="text">See who&apos;s #1</EditorialLink></div><footer>Attention moves fast. The board keeps score.</footer></div>
      </section>
    </>
  );
}
