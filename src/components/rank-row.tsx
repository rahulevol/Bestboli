import Link from "next/link";
import { AnimatedArrow } from "@/components/editorial-ui";
import { ListingVisual } from "@/components/listing-visual";
import { OutboundLink } from "@/components/outbound-link";
import { getListingDestination } from "@/lib/listing-destination";
import { formatMoney } from "@/lib/money";
import type { LeaderboardEntry, LeaderboardPeriod } from "@/types/domain";

function relativeTime(value: string | null) {
  if (!value) return "No moves yet";
  const minutes = Math.max(1, Math.floor((Date.now() - new Date(value).getTime()) / 60_000));
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export function RankRow({ entry, target, period }: { entry: LeaderboardEntry; target: number; period: LeaderboardPeriod }) {
  const destination = getListingDestination(entry);
  const detailHref = entry.listingType === "brand" ? `/brand/${entry.brand?.slug || entry.slug}` : `/product/${entry.slug}`;
  const rank = String(entry.rank).padStart(2, "0");

  return (
    <article className={`rank-row${entry.rank === 1 ? " rank-row--leader" : ""}`} data-testid="leaderboard-row">
      <div className="rank-row__number" aria-label={`Sponsored rank ${entry.rank}`}><span>#</span>{rank}</div>
      <div className="rank-row__visual" aria-hidden="true"><ListingVisual listing={entry} priority={entry.rank === 1} /></div>
      <div className="rank-row__identity">
        <span className="rank-row__position">Position / {rank}</span>
        <h3>{destination ? <OutboundLink href={destination.href} listingId={entry.id}>{entry.displayName}</OutboundLink> : <Link href={detailHref}>{entry.displayName}</Link>}</h3>
        <div className="rank-row__taxonomy"><span>{entry.category.name}</span>{destination ? <span>{destination.domain}</span> : null}</div>
        {entry.description ? <p>{entry.description}</p> : null}
      </div>
      <div className="rank-row__signal">
        <span>{entry.rank === 1 ? "Currently owns the top" : `Last move / ${relativeTime(entry.lastBidAt)}`}</span>
        <strong>{formatMoney(entry.score)}</strong>
        <small>{period === "today" ? "today's backing" : "sponsored total"}</small>
        <span>{entry.clickCount.toLocaleString("en-IN")} real visits</span>
      </div>
      <div className="rank-row__actions">
        {destination ? <OutboundLink href={destination.href} listingId={entry.id}>{destination.label}<AnimatedArrow /></OutboundLink> : <Link href={detailHref}>See listing<AnimatedArrow /></Link>}
        <Link className="rank-row__challenge" href={`/submit?listing=${encodeURIComponent(entry.slug)}&target=${Math.floor(target / 100)}`} aria-label={`Take rank ${entry.rank} with a target of ${formatMoney(target)}`}>
          {entry.rank === 1 ? "Challenge #1" : `Move above #${entry.rank}`}<AnimatedArrow />
        </Link>
      </div>
    </article>
  );
}
