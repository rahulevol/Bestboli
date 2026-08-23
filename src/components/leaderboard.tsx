import Link from "next/link";
import { ActivityFeed } from "@/components/activity-feed";
import { formatMoney } from "@/lib/money";
import { targetToTakeRank } from "@/lib/ranking";
import type { ActivityItem, LeaderboardPage } from "@/types/domain";

function relativeTime(value: string | null) {
  if (!value) return "No bids yet";
  const minutes = Math.max(1, Math.floor((Date.now() - new Date(value).getTime()) / 60_000));
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export function Leaderboard({ board, activity }: { board: LeaderboardPage; activity: ActivityItem[] }) {
  if (!board.entries.length) return <div className="empty-board"><span className="empty-rank">#—</span><h3>The board is ready for its first bid.</h3><p>Once the production database and payment account are connected, verified placements will appear here.</p><a className="secondary-button" href="#bid">Start with the opening bid</a></div>;
  const allEntries = board.entries;
  return (
    <div className="leaderboard-list">
      {allEntries.map((entry, index) => {
        const target = targetToTakeRank(allEntries, index + 1);
        const initials = entry.displayName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
        return (
          <div key={entry.id}>
            <article className={`leader-row ${entry.rank <= 3 ? `podium podium-${entry.rank}` : ""}`} data-testid="leaderboard-row">
              <div className="rank">#{entry.rank}</div>
              <div className="listing-icon" aria-hidden="true">{initials}</div>
              <div className="listing-copy">
                <div className="listing-title"><Link href={`/product/${entry.slug}`}>{entry.displayName}</Link><span>{entry.category.name}</span></div>
                <p>{entry.description}</p>
                <div className="listing-meta"><span>{relativeTime(entry.lastBidAt)}</span><span>{entry.clickCount.toLocaleString("en-IN")} visits</span></div>
              </div>
              <div className="listing-money"><strong>{formatMoney(entry.score)}</strong><span>{board.period === "today" ? "paid today" : "verified total"}</span><a href={`/#bid`} aria-label={`Take rank ${entry.rank} with a target of ${formatMoney(target)}`}>Take #{entry.rank} · {formatMoney(target)}</a></div>
            </article>
            {index === 4 && <ActivityFeed items={activity} />}
          </div>
        );
      })}
    </div>
  );
}
