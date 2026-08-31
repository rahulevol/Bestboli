import Link from "next/link";
import { AnimatedArrow, LiveIndicator } from "@/components/editorial-ui";
import { OutboundLink } from "@/components/outbound-link";
import { getListingDestination } from "@/lib/listing-destination";
import { formatMoney } from "@/lib/money";
import type { LeaderboardEntry } from "@/types/domain";

export function LiveRankingPreview({ entries }: { entries: LeaderboardEntry[] }) {
  const positions = Array.from({ length: 4 }, (_, index) => entries[index] || null);

  return (
    <aside className="live-ranking-preview" aria-label="Live ranking preview">
      <div className="live-ranking-preview__head">
        <LiveIndicator inverse />
        <span>Overall / now</span>
      </div>
      <ol>
        {positions.map((entry, index) => {
          const rank = String(index + 1).padStart(2, "0");
          if (!entry) {
            return (
              <li className="live-ranking-preview__open" key={`open-${rank}`}>
                <span>#{rank}</span>
                <Link href="/submit">This spot is open.</Link>
                <AnimatedArrow />
              </li>
            );
          }
          const destination = getListingDestination(entry);
          const detailHref = entry.listingType === "brand" ? `/brand/${entry.brand?.slug || entry.slug}` : `/product/${entry.slug}`;
          return (
            <li key={entry.id}>
              <span>#{rank}</span>
              <div>
                {destination ? <OutboundLink href={destination.href} listingId={entry.id}>{entry.displayName}</OutboundLink> : <Link href={detailHref}>{entry.displayName}</Link>}
                <small>{entry.category.name}</small>
              </div>
              <strong>{formatMoney(entry.score)}</strong>
            </li>
          );
        })}
      </ol>
      <Link className="live-ranking-preview__footer" href="/leaderboard">Open the full board <AnimatedArrow /></Link>
    </aside>
  );
}
