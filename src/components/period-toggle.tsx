import Link from "next/link";
import type { LeaderboardPeriod } from "@/types/domain";

export function PeriodToggle({ period, categorySlug }: { period: LeaderboardPeriod; categorySlug?: string }) {
  const href = (next: LeaderboardPeriod) => categorySlug ? `/category/${categorySlug}?period=${next}` : `/?period=${next}`;
  return (
    <div className="segmented" aria-label="Leaderboard period">
      <Link href={href("all-time")} className={period === "all-time" ? "active" : ""} aria-current={period === "all-time" ? "page" : undefined}>All-time</Link>
      <Link href={href("today")} className={period === "today" ? "active" : ""} aria-current={period === "today" ? "page" : undefined}>Today · UTC</Link>
    </div>
  );
}
