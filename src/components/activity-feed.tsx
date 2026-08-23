import Link from "next/link";
import { formatMoney } from "@/lib/money";
import type { ActivityItem } from "@/types/domain";

export function ActivityFeed({ items }: { items: ActivityItem[] }) {
  if (!items.length) return null;
  return (
    <aside className="activity-card" aria-labelledby="activity-title">
      <div className="section-heading"><div><span className="eyebrow">Verified only</span><h3 id="activity-title">Recent movement</h3></div><span className="live-dot">Live</span></div>
      <div className="activity-list">{items.slice(0, 5).map((item) => <div key={item.id}><span><Link href={`/product/${item.listingSlug}`}>{item.listingName}</Link> climbed to #{item.rankSnapshot}</span><strong>+{formatMoney(item.amountAdded)}</strong></div>)}</div>
    </aside>
  );
}
