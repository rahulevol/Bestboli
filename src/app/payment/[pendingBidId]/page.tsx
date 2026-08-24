import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RazorpayBidCheckout, type RazorpayCheckoutDetails } from "@/components/razorpay-bid-checkout";
import { getPendingBidById } from "@/lib/marketplace/submissions";
import { formatMoney } from "@/lib/money";

type Props = { params: Promise<{ pendingBidId: string }> };
type JsonRecord = Record<string, unknown>;

export const metadata: Metadata = {
  title: "Secure payment",
  description: "Complete a Best Boli sponsored-placement payment through Razorpay Checkout.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

function object(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {};
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function safeNumber(value: unknown): number | null {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : null;
}

function internalPath(value: unknown): string | null {
  const path = text(value);
  return path && path.startsWith("/") && !path.startsWith("//") ? path : null;
}

function checkoutDetails(view: unknown): RazorpayCheckoutDetails | null {
  const root = object(view);
  const payment = object(root.payment);
  const source = text(payment.orderId ?? payment.providerOrderId) ? payment : root;
  const listing = object(root.listing || source.listing);
  const amount = Number(source.amount ?? root.amount ?? object(root.pendingBid).amount);
  const paymentId = text(source.paymentId ?? source.id ?? root.paymentId);
  const orderId = text(source.orderId ?? source.providerOrderId ?? root.orderId);
  const keyId = text(source.keyId ?? source.publicKey ?? root.keyId) || "";
  const isTest = source.isTest === true || root.isTest === true || source.provider === "test";
  const explicitSimulation = source.isSimulated ?? root.isSimulated;
  const isSimulated = typeof explicitSimulation === "boolean"
    ? explicitSimulation
    : source.provider === "test" || isTest;
  const currency = text(source.currency ?? root.currency ?? object(root.pendingBid).currency);
  const displayName = text(listing.displayName ?? listing.name);

  if (!paymentId || !orderId || !currency || !displayName || !Number.isSafeInteger(amount) || amount <= 0 || (!isSimulated && !keyId)) return null;

  return {
    paymentId,
    orderId,
    keyId,
    currency,
    amount,
    statusUrl: internalPath(source.statusUrl ?? root.statusUrl),
    isTest,
    isSimulated,
    internalReference: text(source.internalReference ?? root.internalReference ?? object(root.pendingBid).paymentReference),
    estimatedRank: Number.isSafeInteger(Number(root.estimatedRank ?? source.estimatedRank)) ? Number(root.estimatedRank ?? source.estimatedRank) : null,
    listing: {
      id: text(listing.id),
      displayName,
      slug: text(listing.slug),
    },
  };
}

function paymentStatus(view: unknown): string {
  const root = object(view);
  const payment = object(root.payment);
  return (text(payment.status ?? root.status ?? object(root.pendingBid).status) || "pending").toLowerCase();
}

export default async function PaymentPage({ params }: Props) {
  const { pendingBidId } = await params;
  const view = await getPendingBidById(pendingBidId);
  if (!view) notFound();

  const root = object(view);
  const listing = object(root.listing);
  const payment = object(root.payment);
  const pendingBid = object(root.pendingBid);
  const checkout = checkoutDetails(view);
  const listingName = text(listing.displayName ?? listing.name ?? checkout?.listing.displayName);
  const amountMinor = Number(checkout?.amount ?? root.amount ?? pendingBid.amount);
  if (!listingName || !Number.isSafeInteger(amountMinor) || amountMinor <= 0) notFound();

  const internalReference = text(checkout?.internalReference ?? root.internalReference ?? pendingBid.paymentReference);
  const status = paymentStatus(view);
  const captured = status === "captured" || status === "approved";
  const terminal = captured || status === "failed" || status === "refunded" || status === "rejected" || status === "expired";
  const statusUrl = checkout?.statusUrl || (internalReference ? `/bid/${encodeURIComponent(internalReference)}` : null);
  const newTotal = safeNumber(payment.newTotal ?? root.newTotal ?? listing.allTimeTotal);
  const overallRank = safeNumber(payment.confirmedCurrentRank ?? payment.overallRank ?? payment.currentRank ?? root.overallRank ?? root.currentRank);
  const categoryRank = safeNumber(payment.categoryRank ?? root.categoryRank);
  const capturedAt = text(payment.capturedAt ?? root.capturedAt);
  const rankingCredited = payment.rankingCredited ?? root.rankingCredited;
  const requiresRefund = payment.requiresRefund === true || root.requiresRefund === true;
  const publishedRank = captured && rankingCredited !== false && !requiresRefund && overallRank !== null && overallRank > 0;

  return (
    <div className="shell interior-page payment-page">
      <header className="payment-page__header">
        <span className="eyebrow">Secure Razorpay checkout</span>
        <h1>{captured ? "Payment confirmed" : `Pay ${formatMoney(amountMinor)}`}</h1>
        <p>
          {captured
            ? <>Razorpay has confirmed the sponsored-placement payment for <strong>{listingName}</strong>.</>
            : checkout?.isTest && !checkout.isSimulated
              ? <>Test the sponsored-placement checkout for <strong>{listingName}</strong>. This is Razorpay Test Mode: no real UPI payee or money transfer exists.</>
              : checkout?.isSimulated
                ? <>Test the sponsored-placement flow for <strong>{listingName}</strong>. This local simulation does not open Razorpay or move real money.</>
                : <>Complete the sponsored-placement payment for <strong>{listingName}</strong>. UPI Intent or QR is shown first in Razorpay Checkout.</>}
        </p>
      </header>

      <dl className="payment-page__summary" aria-label="Payment summary">
        <div><dt>Product or listing</dt><dd>{listingName}</dd></div>
        <div><dt>Amount</dt><dd>{formatMoney(amountMinor)}</dd></div>
        <div><dt>Best Boli reference</dt><dd><code>{internalReference || "Created securely"}</code></dd></div>
      </dl>

      {!terminal && checkout ? (
        <RazorpayBidCheckout
          checkout={checkout}
          buttonClassName="primary-link payment-page__checkout-button"
          buttonLabel={`Pay ${formatMoney(checkout.amount)} with Razorpay`}
        />
      ) : null}

      {!terminal && !checkout ? (
        <section className="payment-page__unavailable" aria-labelledby="checkout-unavailable-heading">
          <h2 id="checkout-unavailable-heading">Checkout details are unavailable</h2>
          <p>No payment has been confirmed from this page. Return to submission to create a fresh server-priced Razorpay order.</p>
          <Link className="primary-link" href="/submit">Return to submission</Link>
        </section>
      ) : null}

      {terminal ? (
        <section className="payment-page__confirmed" aria-labelledby="payment-result-heading">
          <h2 id="payment-result-heading">{captured ? "Server-confirmed capture" : status === "refunded" ? "Payment refunded" : "Payment not captured"}</h2>
          {captured ? (
            <>
              <div className="bid-status-page__confirmed-grid">
                <div><span>Listing</span><strong>{listingName}</strong></div>
                <div><span>Amount captured</span><strong>{formatMoney(amountMinor)}</strong></div>
                <div><span>Confirmed</span><strong>{capturedAt ? new Date(capturedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }) : "Recorded by server"}</strong></div>
                <div><span>New sponsored total</span><strong>{newTotal !== null ? formatMoney(newTotal) : "Updating"}</strong></div>
                {publishedRank ? <div><span>Overall rank</span><strong>#{overallRank.toLocaleString("en-IN")}</strong></div> : null}
                {publishedRank && categoryRank !== null && categoryRank > 0 ? <div><span>Category rank</span><strong>#{categoryRank.toLocaleString("en-IN")}</strong></div> : null}
              </div>
              {!publishedRank ? <p className="bid-status-page__publication-note">{requiresRefund ? "The capture is ineligible for ranking and is marked for a provider refund." : rankingCredited === false ? "The capture was not credited to rank; follow the reconciliation status." : "Listing moderation or publication is still pending, so no public rank is shown."}</p> : null}
            </>
          ) : <p>This attempt does not add to the sponsored total or reserve a position.</p>}
          {statusUrl ? <Link className="primary-link" href={statusUrl}>View payment status</Link> : null}
        </section>
      ) : null}

      <div className="payment-page__actions">
        {statusUrl && !terminal ? <Link className="secondary-button" href={statusUrl}>View status</Link> : null}
        <Link className="secondary-button" href="/submit">Back to submissions</Link>
      </div>
    </div>
  );
}
