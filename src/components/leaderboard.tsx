import Link from "next/link";
import { ActivityFeed } from "@/components/activity-feed";
import { OutboundLink } from "@/components/outbound-link";
import { SponsoredDisclosure } from "@/components/sponsored-disclosure";
import { getListingDestination } from "@/lib/listing-destination";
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
  if (!board.entries.length) return <div className="empty-board"><span className="empty-rank">#—</span><h3>Quiet board.</h3><p>Nothing has made a move here yet.</p><Link className="secondary-button" href="/submit">Make the First Move</Link></div>;
  const allEntries = board.entries;
  return (
    <div className="leaderboard-list">
      <SponsoredDisclosure compact />
      {allEntries.map((entry, index) => {
        const target = targetToTakeRank(allEntries, index + 1);
        const detailHref = entry.listingType === "brand" ? `/brand/${entry.brand?.slug || entry.slug}` : `/product/${entry.slug}`;
        const destination = getListingDestination(entry);
        const initials = entry.displayName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
        return (
          <div key={entry.id}>
            <article className={`leader-row ${entry.rank <= 3 ? `podium podium-${entry.rank}` : ""}`} data-testid="leaderboard-row">
              <div className="rank">#{entry.rank}</div>
              <div className="listing-icon" aria-hidden="true">{initials}</div>
              <div className="listing-copy">
                <div className="listing-title">{destination ? <OutboundLink href={destination.href} listingId={entry.id}>{entry.displayName}</OutboundLink> : <Link href={detailHref}>{entry.displayName}</Link>}<span>{entry.category.name}</span></div>
                <p>{entry.description}</p>
                <div className="listing-meta"><span>{relativeTime(entry.lastBidAt)}</span><span>{entry.clickCount.toLocaleString()} visits</span>{destination ? <span>{destination.domain} ↗</span> : null}</div>
              </div>
              <div className="listing-money"><strong>{formatMoney(entry.score)}</strong><span>{board.period === "today" ? "today's backing" : "sponsored total"}</span>{destination ? <OutboundLink className="leader-row__destination" href={destination.href} listingId={entry.id}>{destination.label} ↗</OutboundLink> : null}<Link href={`/submit?listing=${encodeURIComponent(entry.slug)}&target=${Math.floor(target / 100)}`} aria-label={`Take rank ${entry.rank} with a target of ${formatMoney(target)}`}>{entry.rank === 1 ? "Take the Lead" : `Move Above #${entry.rank}`} · {formatMoney(target)}</Link></div>
            </article>
            {index === 4 && <ActivityFeed items={activity} />}
          </div>
        );
      })}
    </div>
  );
}
