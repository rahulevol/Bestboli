import { BidModule } from "@/components/bid-module";
import { Leaderboard } from "@/components/leaderboard";
import { Pagination } from "@/components/pagination";
import { PeriodToggle } from "@/components/period-toggle";
import { getAudienceStats } from "@/lib/analytics";
import { demoModeEnabled } from "@/lib/data/fixtures";
import { getLeaderboard, getRecentActivity } from "@/lib/data/public-repository";
import { formatMoney } from "@/lib/money";
import type { LeaderboardPeriod } from "@/types/domain";

type Props = { searchParams: Promise<{ period?: string; page?: string }> };

export default async function Home({ searchParams }: Props) {
  const query = await searchParams;
  const period: LeaderboardPeriod = query.period === "today" ? "today" : "all-time";
  const page = Math.max(1, Number(query.page || 1) || 1);
  const [board, activity, audience] = await Promise.all([getLeaderboard(period, page), getRecentActivity(), getAudienceStats()]);
  const leader = board.entries[0];
  return (
    <>
      <section className="hero shell">
        {demoModeEnabled() && <div className="demo-banner">Development preview · example leaderboard data is clearly separated from production</div>}
        <div className="metric-strip" aria-label="Live audience metrics">
          <span><i className="status-dot" /> {audience.online ? `~${audience.online.toLocaleString("en-IN")} online` : "Presence starting"}</span>
          <span>{audience.visitors ? `${audience.visitors.toLocaleString("en-IN")} visitors` : "Visitor count starting"}</span>
          <span>Amounts verified by payment webhook</span>
        </div>
        <div className="hero-copy"><span className="eyebrow">The open market for attention</span><h1>Money makes the claim.<br /><em>The board proves it.</em></h1><p>Pay once to enter. Return to climb. Every position is based on verified cumulative spend—nothing hidden, nothing subjective.</p></div>
        <div className="hero-grid">
          <div className="leader-snapshot"><span className="eyebrow">Current #1</span><div className="leader-name"><strong>{leader?.displayName || "Open position"}</strong><span>{leader ? leader.category.name : "Be first on the board"}</span></div><div className="leader-amount">{leader ? formatMoney(leader.score) : "—"}</div><p>{leader ? `${formatMoney(leader.score + 500)} takes the top position right now.` : "The minimum opening bid starts the board."}</p></div>
          <BidModule leaderTotal={leader?.allTimeTotal || 0} />
        </div>
      </section>
      <section className="board-section shell" aria-labelledby="leaderboard-title">
        <div className="board-heading"><div><span className="eyebrow">Public ledger</span><h2 id="leaderboard-title">Leaderboard</h2><p>Rank = verified cumulative money spent.</p></div><PeriodToggle period={period} /></div>
        <Leaderboard board={board} activity={activity} />
        <Pagination page={board.page} pageSize={board.pageSize} total={board.total} period={period} />
      </section>
    </>
  );
}
