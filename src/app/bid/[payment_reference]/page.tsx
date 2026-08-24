import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ShareButton } from "@/components/share-button";
import { brand } from "@/config/brand";
import { getPendingBidByReference } from "@/lib/marketplace/submissions";
import { formatMoney } from "@/lib/money";

type Props = { params: Promise<{ payment_reference: string }> };
type JsonRecord = Record<string, unknown>;

export const metadata: Metadata = {
  title: "Payment status",
  description: "Check the server-verified status of a Best Boli sponsored-placement payment.",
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

function statusCopy(status: string, publiclyVisible: boolean, requiresRefund: boolean) {
  if (status === "captured" || status === "approved") {
    if (requiresRefund) return {
      label: "Captured · refund required",
      heading: "Payment confirmed; placement ineligible.",
      message: "The captured payment is retained in the provider ledger but receives no published rank while a Razorpay refund is required.",
    };
    if (!publiclyVisible) return {
      label: "Payment confirmed",
      heading: "Publication is still pending.",
      message: "Razorpay capture is verified. The listing stays private until its independent content-moderation and eligibility checks are complete.",
    };
    return {
      label: "Captured",
      heading: "Payment confirmed.",
      message: "The server verified Razorpay capture and applied the eligible sponsored placement exactly once.",
    };
  }
  if (status === "refunded") return {
    label: "Refunded",
    heading: "The payment was refunded.",
    message: "The verified provider refund has been reconciled and no longer contributes to sponsored rank.",
  };
  if (["failed", "rejected", "expired"].includes(status)) return {
    label: status === "expired" ? "Expired" : "Not captured",
    heading: "This payment did not change rank.",
    message: "No captured provider payment was applied to the sponsored total. Create a fresh server-priced checkout to try again.",
  };
  return {
    label: "Awaiting confirmation",
    heading: "Complete secure checkout.",
    message: "No position is reserved. Rank changes only after the server verifies a captured Razorpay payment.",
  };
}

export default async function BidStatusPage({ params }: Props) {
  const { payment_reference: paymentReference } = await params;
  const view = await getPendingBidByReference(paymentReference);
  if (!view) notFound();

  const root = object(view);
  const payment = object(root.payment);
  const pendingBid = object(root.pendingBid);
  const listing = object(root.listing);
  const category = object(listing.category);
  const subcategory = object(listing.subcategory);
  const brandProfile = object(listing.brand);
  const status = (text(payment.status ?? root.status ?? pendingBid.status) || "pending").toLowerCase();
  const captured = status === "captured" || status === "approved";
  const rankingCredited = payment.rankingCredited ?? root.rankingCredited;
  const requiresRefund = payment.requiresRefund === true || root.requiresRefund === true;
  const moderationStatus = text(payment.moderationStatus ?? root.moderationStatus ?? listing.moderationStatus);
  const computedVisibility = captured
    && rankingCredited !== false
    && !requiresRefund
    && text(listing.status) === "active"
    && moderationStatus === "approved"
    && category.active !== false
    && (!Object.keys(subcategory).length || subcategory.active !== false)
    && (listing.legacyMigrated === true || Number(listing.allTimeTotal) > 0);
  const publiclyVisible = typeof root.publiclyVisible === "boolean" ? root.publiclyVisible : computedVisibility;
  const presentation = statusCopy(status, publiclyVisible, requiresRefund);
  const listingName = text(listing.displayName ?? listing.name);
  const amount = safeNumber(payment.amount ?? root.amount ?? pendingBid.amount);
  const newTotal = safeNumber(payment.newTotal ?? root.newTotal ?? listing.allTimeTotal);
  const overallRank = safeNumber(payment.overallRank ?? root.overallRank ?? payment.currentRank ?? root.currentRank);
  const categoryRank = safeNumber(payment.categoryRank ?? root.categoryRank);
  const capturedAt = text(payment.capturedAt ?? root.capturedAt);
  const reference = text(payment.internalReference ?? root.internalReference ?? pendingBid.paymentReference) || paymentReference;
  const pendingBidId = text(root.pendingBidId ?? pendingBid.id);
  const listingSlug = text(listing.slug);
  const listingType = text(listing.listingType);
  const listingHref = listingSlug
    ? listingType === "brand" ? `/brand/${text(brandProfile.slug) || listingSlug}` : `/product/${listingSlug}`
    : null;
  const publishedRank = publiclyVisible && rankingCredited !== false && overallRank !== null && overallRank > 0;
  if (!listingName || amount === null) notFound();

  return (
    <div className={`shell interior-page bid-status-page bid-status-page--${status.replace(/[^a-z-]/g, "")}`}>
      <header className="bid-status-page__header">
        <span className="eyebrow">Payment status</span>
        <p className="bid-status-page__state" role="status">{presentation.label}</p>
        <h1>{presentation.heading}</h1>
        <p>{presentation.message}</p>
      </header>

      <dl className="bid-status-page__summary" aria-label="Payment summary">
        <div><dt>Product or listing</dt><dd>{listingName}</dd></div>
        <div><dt>Best Boli reference</dt><dd><code>{reference}</code></dd></div>
        <div><dt>Amount</dt><dd>{formatMoney(amount)}</dd></div>
      </dl>

      {captured ? (
        <section className="bid-status-page__approved" aria-labelledby="confirmed-placement-heading">
          <h2 id="confirmed-placement-heading">{requiresRefund ? "Captured payment awaiting refund" : publiclyVisible ? "Confirmed placement" : "Confirmed payment"}</h2>
          <div className="bid-status-page__confirmed-grid">
            <div><span>Listing</span><strong>{listingName}</strong></div>
            <div><span>Amount captured</span><strong>{formatMoney(amount)}</strong></div>
            <div><span>Confirmed</span><strong>{capturedAt ? new Date(capturedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }) : "Recorded by server"}</strong></div>
            <div><span>New sponsored total</span><strong>{newTotal !== null ? formatMoney(newTotal) : "Updating"}</strong></div>
            {publishedRank ? <div><span>Overall rank</span><strong>#{overallRank.toLocaleString("en-IN")}</strong></div> : null}
            {publishedRank && categoryRank !== null && categoryRank > 0 ? <div><span>Category rank</span><strong>#{categoryRank.toLocaleString("en-IN")}</strong></div> : null}
          </div>

          {!publishedRank ? (
            <p className="bid-status-page__publication-note">
              {requiresRefund
                ? "This capture is not eligible for ranking and is marked for a provider refund."
                : rankingCredited === false
                  ? "This capture was not credited to rank. Follow the provider reconciliation state before taking further action."
                  : moderationStatus !== "approved"
                    ? "Content moderation is still pending, so the listing and its rank remain private."
                    : "The server has not published a rank for this placement yet."}
            </p>
          ) : null}

          <div className="product-actions">
            {publiclyVisible && listingHref ? <Link className="primary-link" href={listingHref}>View {listingType === "product" ? "product" : "listing"}</Link> : null}
            {publiclyVisible && listingHref ? <ShareButton title={`${listingName} on ${brand.name}`} url={listingHref} /> : null}
            <Link className="secondary-button" href="/submit">Bid again</Link>
          </div>
        </section>
      ) : null}

      {!captured && !["failed", "rejected", "expired", "refunded"].includes(status) && pendingBidId ? (
        <Link className="primary-link bid-status-page__payment-link" href={`/payment/${encodeURIComponent(pendingBidId)}`}>Open secure checkout</Link>
      ) : null}

      {!captured ? <Link className="secondary-button bid-status-page__home-link" href="/">Return to the marketplace</Link> : null}
    </div>
  );
}
