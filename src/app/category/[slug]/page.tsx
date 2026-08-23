import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BidModule } from "@/components/bid-module";
import { Leaderboard } from "@/components/leaderboard";
import { Pagination } from "@/components/pagination";
import { PeriodToggle } from "@/components/period-toggle";
import { getCategory, getLeaderboard, getRecentActivity } from "@/lib/data/public-repository";
import type { LeaderboardPeriod } from "@/types/domain";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ period?: string; page?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const category = await getCategory(slug);
  return category ? { title: `${category.name} leaderboard`, description: category.description, alternates: { canonical: `/category/${slug}` } } : { title: "Category not found" };
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const category = await getCategory(slug);
  if (!category) notFound();
  const period: LeaderboardPeriod = query.period === "today" ? "today" : "all-time";
  const page = Math.max(1, Number(query.page || 1) || 1);
  const [board, activity, allBoard] = await Promise.all([getLeaderboard(period, page, slug), getRecentActivity(slug), getLeaderboard("all-time", 1)]);
  return <div className="shell interior-page"><div className="category-hero"><span className="eyebrow">Category leaderboard</span><h1>{category.name}</h1><p>{category.description}</p></div><BidModule leaderTotal={allBoard.entries[0]?.allTimeTotal || 0} initialCategory={slug} /><section className="category-board"><div className="board-heading"><div><span className="eyebrow">{board.total} active placements</span><h2>Category ranks</h2><p>Same transparent mechanic, filtered to {category.name}.</p></div><PeriodToggle period={period} categorySlug={slug} /></div><Leaderboard board={board} activity={activity} /><Pagination page={board.page} pageSize={board.pageSize} total={board.total} period={period} basePath={`/category/${slug}`} /></section></div>;
}
