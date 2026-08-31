import type { Metadata } from "next";
import Link from "next/link";
import { LiveIndicator, SectionLabel, SplitHeadline } from "@/components/editorial-ui";
import { Leaderboard } from "@/components/leaderboard";
import { getMarketplace, getRecentActivity } from "@/lib/data/public-repository";
import type { LeaderboardPage, ListingType, MarketplaceFilters } from "@/types/domain";

export const metadata: Metadata = {
  title: "The live attention board",
  description: "The complete Best Boli leaderboard for products, brands, websites, apps and services competing for sponsored visibility.",
  alternates: { canonical: "/leaderboard" },
};

type Props = { searchParams: Promise<{ view?: string }> };
type BoardView = "overall" | "today" | "products" | "brands" | "websites" | "apps" | "services";
const views = ["overall", "today", "products", "brands", "websites", "apps", "services"] as const;
const listingTypes: Partial<Record<BoardView, ListingType>> = { products: "product", brands: "brand", websites: "website", apps: "app", services: "service" };

export default async function LeaderboardPage({ searchParams }: Props) {
  const { view: requestedView } = await searchParams;
  const view: BoardView = views.includes(requestedView as BoardView) ? requestedView as BoardView : "overall";
  const filters: MarketplaceFilters = { sort: view === "today" ? "today" : "highest-bid", listingType: listingTypes[view] };
  const [marketplace, activity] = await Promise.all([getMarketplace(filters), getRecentActivity(undefined, 8)]);
  const board: LeaderboardPage = {
    entries: marketplace.entries,
    total: marketplace.total,
    page: marketplace.page,
    pageSize: marketplace.pageSize,
    period: view === "today" ? "today" : "all-time",
    listingType: listingTypes[view],
  };

  return (
    <div className="leaderboard-page">
      <header className="shell leaderboard-page__hero">
        <div><SectionLabel>The destination</SectionLabel><SplitHeadline as="h1" lines={["The", "board."]} /></div>
        <div><LiveIndicator /><p>Every paid position is visible. No mystery score, no hidden winner.</p></div>
      </header>
      <div className="shell leaderboard-page__body">
        <nav className="leaderboard-tabs leaderboard-tabs--page" aria-label="Leaderboard filters">
          {views.map((value) => <Link key={value} className={view === value ? "active" : ""} href={`/leaderboard?view=${value}`}>{value}</Link>)}
        </nav>
        <Leaderboard board={board} activity={activity} />
      </div>
    </div>
  );
}
