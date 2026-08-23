import { AdminControls } from "@/components/admin-controls";
import { AdminRefundButton } from "@/components/admin-refund-button";
import { getCategories } from "@/lib/data/public-repository";
import { getAdminOverview } from "@/lib/data/admin-repository";
import { formatMoney } from "@/lib/money";

type Props = { searchParams: Promise<{ q?: string }> };
export const metadata = { title: "Administration", robots: { index: false, follow: false } };

export default async function AdminPage({ searchParams }: Props) {
  const { q = "" } = await searchParams;
  const [data, categories] = await Promise.all([getAdminOverview(q), getCategories()]);
  return <div className="admin-page shell"><div className="admin-heading"><div><span className="eyebrow">Protected operations</span><h1>Administration</h1></div><form><input name="q" defaultValue={q} placeholder="Search listings" /><button>Search</button></form></div>
    <section><h2>Listings</h2><div className="admin-table"><div className="admin-table-head"><span>Listing</span><span>Total</span><span>Status</span><span>Actions</span></div>{data.listings.map((listing) => <div key={listing.id}><span><strong>{listing.displayName}</strong><small>{listing.domain}</small></span><span className="mono">{formatMoney(listing.allTimeTotal)}</span><span>{listing.status}</span><AdminControls listingId={listing.id} status={listing.status} categories={categories} categoryId={listing.categoryId} /></div>)}</div></section>
    <section><h2>Recent payments</h2><div className="admin-table payments"><div className="admin-table-head"><span>Listing</span><span>Amount</span><span>Provider IDs</span><span>State</span></div>{data.payments.map((payment: Record<string, unknown>) => { const listing = (Array.isArray(payment.listings) ? payment.listings[0] : payment.listings) as Record<string, unknown> | null; return <div key={String(payment.id)}><span>{String(listing?.display_name || payment.listing_id)}</span><span className="mono">{formatMoney(Number(payment.amount))}</span><span><small>{String(payment.provider_order_id)}</small><small>{String(payment.provider_payment_id || "Awaiting capture")}</small></span><span>{String(payment.status)} <AdminRefundButton paymentId={String(payment.id)} disabled={payment.status !== "captured"} /></span></div>; })}</div></section>
    <section><h2>Moderation trail</h2><div className="audit-list">{data.activity.map((entry: Record<string, unknown>) => <div key={String(entry.id)}><strong>{String(entry.action)}</strong><span>{String(entry.reason)}</span><time>{new Date(String(entry.created_at)).toLocaleString("en-IN")}</time></div>)}</div></section>
  </div>;
}
