import Link from "next/link";
import { AdminControls } from "@/components/admin-controls";
import { AdminRefundButton } from "@/components/admin-refund-button";
import { getAdminOverview, getAdminProviderPayments } from "@/lib/data/admin-repository";
import { getAdminTaxonomy } from "@/lib/data/category-admin";
import { formatMoney } from "@/lib/money";

type Props = { searchParams: Promise<{ q?: string }> };

export const metadata = { title: "Administration", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AdminPage({ searchParams }: Props) {
  const { q = "" } = await searchParams;
  const [data, taxonomy, ledger] = await Promise.all([
    getAdminOverview(q),
    getAdminTaxonomy(),
    getAdminProviderPayments(25),
  ]);

  return (
    <div className="admin-page shell">
      <nav className="admin-nav" aria-label="Administration sections">
        <Link href="/admin/payments?tab=attention">Review provider payments</Link>
        <Link href="/admin/categories">Manage categories</Link>
      </nav>

      <header className="admin-heading">
        <div>
          <span className="eyebrow">Protected operations</span>
          <h1>Administration</h1>
          <p>Moderate listings, verify identities, monitor Razorpay payment state and inspect the immutable operations trail.</p>
        </div>
        <form role="search">
          <input name="q" defaultValue={q} placeholder="Search listings" aria-label="Search listings" />
          <button type="submit">Search</button>
        </form>
      </header>

      <section>
        <h2>Listings</h2>
        <div className="admin-table admin-listing-table">
          <div className="admin-table-head"><span>Listing</span><span>Total</span><span>State</span><span>Moderation controls</span></div>
          {data.listings.map((listing) => (
            <div key={listing.id}>
              <span><strong>{listing.displayName}</strong><small>{listing.listingType} · {listing.domain || "No web domain"}</small></span>
              <span className="mono">{formatMoney(listing.allTimeTotal)}</span>
              <span><strong>{listing.status}</strong><small>{listing.moderationStatus} · {listing.verified ? "verified" : "unverified"}</small></span>
              <AdminControls
                listingId={listing.id}
                listingType={listing.listingType}
                status={listing.status}
                moderationStatus={listing.moderationStatus}
                verified={listing.verified}
                categories={taxonomy.categories}
                subcategories={taxonomy.subcategories}
                categoryId={listing.categoryId}
                subcategoryId={listing.subcategoryId}
              />
            </div>
          ))}
        </div>
      </section>

      <section>
        <div className="admin-section-heading">
          <div>
            <h2>Recent Razorpay payments</h2>
            <p className="muted-copy">Server-created orders and verified provider state. Client completion is never treated as captured revenue.</p>
          </div>
          <Link className="secondary-button" href="/admin/payments?tab=all">Open full ledger</Link>
        </div>
        {ledger.metrics.needsAttention ? (
          <p className="admin-payment-card__duplicate" role="alert">
            <strong>{ledger.metrics.needsAttention.toLocaleString("en-IN")} payment {ledger.metrics.needsAttention === 1 ? "record needs" : "records need"} attention.</strong>{" "}
            <Link href="/admin/payments?tab=attention">Open the attention queue.</Link>
          </p>
        ) : null}
        <div className="admin-table payments">
          <div className="admin-table-head"><span>Listing</span><span>Amount</span><span>Provider IDs</span><span>State</span></div>
          {ledger.payments.map((payment) => (
            <div key={payment.id}>
              <span><strong>{payment.listingName}</strong><small>{payment.internalReference}</small></span>
              <span className="mono">{formatMoney(payment.amount)}</span>
              <span><small>{payment.provider}: {payment.providerOrderId || "Order pending"}</small><small>{payment.providerPaymentId || "Not captured"}</small></span>
              <span>
                <strong>{payment.status}</strong>
                <small>{payment.providerStatus || "created"}</small>
                {payment.needsAttention ? <small className="admin-payment-card__duplicate" role="alert">Needs attention</small> : null}
                {payment.status === "captured" ? <AdminRefundButton paymentId={payment.id} provider={payment.provider} disabled={!payment.providerPaymentId} /> : null}
              </span>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h2>Moderation trail</h2>
        <div className="audit-list">
          {data.activity.map((entry: Record<string, unknown>) => (
            <div key={String(entry.id)}>
              <strong>{String(entry.action)}</strong>
              <span>{String(entry.reason)}</span>
              <time dateTime={String(entry.created_at)}>{new Date(String(entry.created_at)).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</time>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
