import type { Metadata } from "next";
import Link from "next/link";
import { AdminRefundButton } from "@/components/admin-refund-button";
import {
  getAdminProviderPayments,
  type AdminProviderPayment,
  type AdminProviderRefundRequest,
  type AdminUnmatchedPaymentEvent,
} from "@/lib/data/admin-repository";
import { formatMoney } from "@/lib/money";

type SearchParams = Record<string, string | string[] | undefined>;
type Props = { searchParams: Promise<SearchParams> };
type PaymentTab = "all" | "pending" | "captured" | "failed" | "refunded" | "attention";

const tabs: ReadonlyArray<{ value: PaymentTab; label: string }> = [
  { value: "all", label: "All" },
  { value: "pending", label: "Processing" },
  { value: "captured", label: "Successful" },
  { value: "failed", label: "Failed" },
  { value: "refunded", label: "Refunded" },
  { value: "attention", label: "Needs attention" },
];

const dateTimeFormatter = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

export const metadata: Metadata = {
  title: "Provider payment ledger",
  description: "Protected Razorpay payment, refund and webhook operations ledger.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

function firstValue(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] || "" : value || "";
}

function parseTab(value: string): PaymentTab {
  return tabs.some((tab) => tab.value === value) ? value as PaymentTab : "all";
}

function paymentsHref(tab: PaymentTab, query: string): string {
  const params = new URLSearchParams({ tab });
  if (query) params.set("q", query);
  return `/admin/payments?${params.toString()}`;
}

function timestamp(value: string | null): React.ReactNode {
  if (!value) return "Not recorded";
  return <time dateTime={value}>{dateTimeFormatter.format(new Date(value))}</time>;
}

function matchesQuery(payment: AdminProviderPayment, query: string): boolean {
  if (!query) return true;
  const needle = query.toLocaleLowerCase("en-IN");
  return [
    payment.listingName,
    payment.internalReference,
    payment.providerOrderId,
    payment.providerPaymentId,
    payment.status,
    payment.providerStatus,
    payment.attentionReason,
    payment.failureReason,
    String(payment.amount),
    String(payment.amount / 100),
    payment.createdAt,
  ].some((value) => value?.toLocaleLowerCase("en-IN").includes(needle));
}

function matchesEventQuery(event: AdminUnmatchedPaymentEvent, query: string): boolean {
  if (!query) return true;
  const needle = query.toLocaleLowerCase("en-IN");
  return [event.providerEventId, event.eventType, event.providerOrderId, event.providerPaymentId, event.errorMessage, event.receivedAt]
    .some((value) => value?.toLocaleLowerCase("en-IN").includes(needle));
}

function matchesRefundQuery(refund: AdminProviderRefundRequest, query: string): boolean {
  if (!query) return true;
  const needle = query.toLocaleLowerCase("en-IN");
  return [refund.requestReference, refund.providerRefundId, refund.status, refund.providerStatus, refund.attentionReason]
    .some((value) => value?.toLocaleLowerCase("en-IN").includes(needle));
}

function PaymentLedgerCard({ payment, refunds }: { payment: AdminProviderPayment; refunds: AdminProviderRefundRequest[] }) {
  const resultAt = payment.refundedAt || payment.capturedAt || payment.authorizedAt || payment.updatedAt;
  return (
    <article className="admin-payment-card">
      <header className="admin-payment-card__header">
        <div>
          <span className="eyebrow">{payment.providerStatus || payment.status}</span>
          <h2>{payment.listingName}</h2>
          <p>{payment.provider} · {payment.internalReference}</p>
        </div>
        <strong className="admin-payment-card__amount">{formatMoney(payment.amount)}</strong>
      </header>

      {payment.needsAttention ? (
        <p className="admin-payment-card__duplicate" role="alert">
          <strong>Needs attention.</strong> {payment.attentionReason || "The provider event did not safely match the expected payment state."}
        </p>
      ) : null}

      <dl className="admin-payment-card__bid-details" aria-label={`Provider payment details for ${payment.listingName}`}>
        <div><dt>Order</dt><dd><code>{payment.providerOrderId || "Awaiting order"}</code></dd></div>
        <div><dt>Payment</dt><dd><code>{payment.providerPaymentId || "Not captured"}</code></dd></div>
        <div><dt>Target total</dt><dd>{formatMoney(payment.targetTotal)}</dd></div>
        <div><dt>Estimated rank</dt><dd>{payment.estimatedRank ? `#${payment.estimatedRank.toLocaleString("en-IN")}` : "—"}</dd></div>
        <div><dt>Ledger state</dt><dd>{payment.status}</dd></div>
      </dl>

      <section className="admin-payment-card__timeline" aria-labelledby={`timeline-${payment.id}`}>
        <h3 id={`timeline-${payment.id}`}>Provider timeline</h3>
        <dl>
          <div><dt>Attempt created</dt><dd>{timestamp(payment.createdAt)}</dd></div>
          <div><dt>Latest provider result</dt><dd>{timestamp(resultAt)}</dd></div>
          <div><dt>Expires</dt><dd>{timestamp(payment.expiresAt)}</dd></div>
        </dl>
      </section>

      {payment.failureReason ? (
        <aside className="admin-payment-card__internal-reason" aria-label="Provider failure reason">
          <strong>Provider failure</strong>
          <p>{payment.failureReason}</p>
        </aside>
      ) : null}

      {refunds.length ? (
        <section className="admin-payment-card__timeline" aria-labelledby={`refunds-${payment.id}`}>
          <h3 id={`refunds-${payment.id}`}>Refund requests</h3>
          {refunds.map((refund) => (
            <dl key={refund.id}>
              <div><dt>Reference</dt><dd><code>{refund.requestReference}</code></dd></div>
              <div><dt>Provider refund</dt><dd><code>{refund.providerRefundId || "Awaiting provider ID"}</code></dd></div>
              <div><dt>Amount</dt><dd>{formatMoney(refund.requestedAmount)}</dd></div>
              <div><dt>Status</dt><dd>{refund.providerStatus || refund.status}</dd></div>
              <div><dt>Updated</dt><dd>{timestamp(refund.updatedAt)}</dd></div>
              {refund.needsAttention ? <div><dt>Attention</dt><dd>{refund.attentionReason || "Operator reconciliation required."}</dd></div> : null}
            </dl>
          ))}
        </section>
      ) : null}

      {payment.status === "captured" ? (
        <div className="admin-payment-card__actions">
          <AdminRefundButton paymentId={payment.id} provider={payment.provider} disabled={!payment.providerPaymentId} />
          <small>Refund requests go to the provider. Rank changes only after a verified refund webhook.</small>
        </div>
      ) : null}
    </article>
  );
}

function UnmatchedEventCard({ event }: { event: AdminUnmatchedPaymentEvent }) {
  return (
    <article className="admin-payment-card admin-payment-card--event">
      <header className="admin-payment-card__header">
        <div>
          <span className="eyebrow">Signed webhook · needs attention</span>
          <h2>{event.paymentId ? "Reconciliation is delayed" : "Unknown Razorpay order"}</h2>
          <p>{event.eventType}</p>
        </div>
        <strong className="admin-payment-card__event-time">{timestamp(event.receivedAt)}</strong>
      </header>
      <dl className="admin-payment-card__bid-details" aria-label="Unmatched provider event details">
        <div><dt>Event</dt><dd><code>{event.providerEventId}</code></dd></div>
        <div><dt>Order</dt><dd><code>{event.providerOrderId || "Missing"}</code></dd></div>
        <div><dt>Payment</dt><dd><code>{event.providerPaymentId || "Missing"}</code></dd></div>
        <div><dt>Processing</dt><dd>{event.processingStatus}</dd></div>
        <div><dt>Reason</dt><dd>{event.errorMessage || "Unknown provider order"}</dd></div>
      </dl>
      <p className="admin-payment-card__duplicate" role="alert">
        {event.paymentId
          ? "This signed event is linked to a payment but has remained unprocessed and needs operator reconciliation."
          : "This signed event is retained for investigation but cannot change a listing because it is not linked to an internal payment."}
      </p>
    </article>
  );
}

export default async function AdminPaymentsPage({ searchParams }: Props) {
  const params = await searchParams;
  const activeTab = parseTab(firstValue(params.tab).toLowerCase());
  const query = firstValue(params.q).trim().slice(0, 200);
  const ledger = await getAdminProviderPayments();
  const refundsByPayment = new Map<string, AdminProviderRefundRequest[]>();
  for (const refund of ledger.refundRequests) {
    const entries = refundsByPayment.get(refund.paymentId) || [];
    entries.push(refund);
    refundsByPayment.set(refund.paymentId, entries);
  }
  const payments = ledger.payments.filter((payment) => {
    const refunds = refundsByPayment.get(payment.id) || [];
    if (!matchesQuery(payment, query) && !refunds.some((refund) => matchesRefundQuery(refund, query))) return false;
    if (activeTab === "all") return true;
    if (activeTab === "attention") return payment.needsAttention || refunds.some((refund) => refund.needsAttention);
    if (activeTab === "failed") return payment.status === "failed"
      || (["failed", "expired"].includes(payment.providerStatus || "") && !["captured", "refunded"].includes(payment.status))
      || refunds.some((refund) => refund.status === "failed");
    if (activeTab === "refunded") return payment.status === "refunded" || payment.refundAmount > 0 || refunds.some((refund) => refund.status === "processed");
    if (activeTab === "pending") return (payment.status === "pending" && !["failed", "expired"].includes(payment.providerStatus || ""))
      || refunds.some((refund) => ["claimed", "pending"].includes(refund.status));
    return payment.status === activeTab;
  });
  const unmatchedEvents = activeTab === "attention"
    ? ledger.unmatchedEvents.filter((event) => matchesEventQuery(event, query))
    : [];
  const resultCount = payments.length + unmatchedEvents.length;

  return (
    <div className="shell admin-page admin-payments-page">
      <nav className="admin-page__back-nav" aria-label="Administration navigation">
        <Link href="/admin">← Admin overview</Link>
        <Link href="/admin/categories">Manage categories</Link>
      </nav>

      <header className="admin-heading">
        <div>
          <span className="eyebrow">Protected operations</span>
          <h1>Razorpay payment ledger</h1>
          <p>Monitor server-created attempts, verified captures, refunds and signed webhook exceptions. Provider reconciliation is automatic.</p>
        </div>
        <form action="/admin/payments" method="get" role="search">
          <input type="hidden" name="tab" value={activeTab} />
          <label htmlFor="admin-payment-search">Search payments</label>
          <input id="admin-payment-search" name="q" defaultValue={query} placeholder="Order, payment, reference or listing" />
          <button type="submit">Search</button>
        </form>
      </header>

      <section className="admin-payments-page__metrics" aria-label="Recent provider payment metrics">
        <div><span>Today’s successful payments</span><strong>{ledger.metrics.capturedToday.toLocaleString("en-IN")}</strong></div>
        <div><span>Today’s bid value</span><strong>{formatMoney(ledger.metrics.capturedAmountToday)}</strong></div>
        <div><span>Recent success rate</span><strong>{ledger.metrics.successRate.toLocaleString("en-IN", { maximumFractionDigits: 2 })}%</strong><small>{ledger.metrics.attempts.toLocaleString("en-IN")} recent attempts</small></div>
        <div><span>Processing</span><strong>{ledger.metrics.processing.toLocaleString("en-IN")}</strong></div>
        <div><span>Failed</span><strong>{ledger.metrics.failed.toLocaleString("en-IN")}</strong></div>
        <div><span>Refunded</span><strong>{formatMoney(ledger.metrics.refundedAmount)}</strong><small>{ledger.metrics.refunded.toLocaleString("en-IN")} payments</small></div>
        <div><span>Refunds processing</span><strong>{ledger.metrics.refundPending.toLocaleString("en-IN")}</strong></div>
        <div><span>Refunds failed</span><strong>{ledger.metrics.refundFailed.toLocaleString("en-IN")}</strong></div>
        <div><span>Needs attention</span><strong>{ledger.metrics.needsAttention.toLocaleString("en-IN")}</strong></div>
      </section>

      <aside className="admin-payments-page__provider-note" role="note">
        <strong>Provider state is authoritative only after server verification.</strong>
        <p>Client checkout callbacks are diagnostic signals. Captures and refunds enter the ledger only through verified Razorpay state and idempotent server reconciliation.</p>
      </aside>

      <nav className="admin-payments-page__tabs" aria-label="Payment status filters">
        {tabs.map((tab) => (
          <Link key={tab.value} href={paymentsHref(tab.value, query)} aria-current={activeTab === tab.value ? "page" : undefined}>
            {tab.label}
          </Link>
        ))}
      </nav>

      <section className="admin-payments-page__queue" aria-labelledby="payment-queue-heading">
        <h2 id="payment-queue-heading">{tabs.find((tab) => tab.value === activeTab)!.label}</h2>
        <p>{resultCount.toLocaleString("en-IN")} {resultCount === 1 ? "record" : "records"}{query ? ` matching “${query}”` : ""}</p>

        {unmatchedEvents.map((event) => <UnmatchedEventCard key={`event-${event.id}`} event={event} />)}
        {payments.map((payment) => <PaymentLedgerCard key={payment.id} payment={payment} refunds={refundsByPayment.get(payment.id) || []} />)}
        {!resultCount ? (
          <div className="admin-payments-page__empty">
            <h3>No payments found</h3>
            <p>Try another tab or clear the current search.</p>
          </div>
        ) : null}
      </section>
    </div>
  );
}
