"use client";

import { useMemo, useState } from "react";
import {
  parseRazorpayCheckoutDetails,
  RazorpayBidCheckout,
  type RazorpayCheckoutDetails,
  type RazorpayPaymentStatus,
} from "@/components/razorpay-bid-checkout";
import { ShareButton } from "@/components/share-button";
import { categories } from "@/config/categories";
import { brand } from "@/config/brand";
import { formatMoney, minorToUnits } from "@/lib/money";

type Preview = { existingListing: { displayName: string; allTimeTotal: number; slug: string } | null; title: string };
type Settlement = { listingName: string; listingSlug: string; newTotal: number; currentRank: number };

export function BidModule({ leaderTotal, initialCategory }: { leaderTotal: number; initialCategory?: string }) {
  const topIncrement = Number(process.env.NEXT_PUBLIC_TOP_SPOT_INCREMENT_INR || process.env.NEXT_PUBLIC_TOP_SPOT_INCREMENT || 100);
  const initialTarget = Math.max(Number(process.env.NEXT_PUBLIC_MIN_OPENING_BID_INR || process.env.NEXT_PUBLIC_MIN_OPENING_BID || 100), minorToUnits(leaderTotal) + topIncrement);
  const [target, setTarget] = useState(initialTarget);
  const [destination, setDestination] = useState("");
  const [email, setEmail] = useState("");
  const [categorySlug, setCategorySlug] = useState(initialCategory || "developer-tools");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "checkout" | "captured" | "error">("idle");
  const [message, setMessage] = useState("");
  const [checkout, setCheckout] = useState<RazorpayCheckoutDetails | null>(null);
  const [settlement, setSettlement] = useState<Settlement | null>(null);

  const currentTotal = preview?.existingListing?.allTimeTotal || 0;
  const payable = Math.max(0, target * 100 - currentTotal);
  const heading = preview?.existingListing ? "Boost your listing" : "Claim your position";
  const formattedTarget = useMemo(() => formatMoney(target * 100), [target]);

  async function loadPreview() {
    if (!destination.trim()) return;
    try {
      const response = await fetch("/api/listings/preview", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ destination }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not preview this destination.");
      setPreview(payload);
      if (payload.existingListing && target * 100 <= payload.existingListing.allTimeTotal) setTarget(Math.floor(payload.existingListing.allTimeTotal / 100) + 1);
      setMessage("");
    } catch (error) {
      setPreview(null); setMessage(error instanceof Error ? error.message : "Could not preview this destination.");
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setStatus("loading"); setMessage(""); setCheckout(null); setSettlement(null);
    try {
      const response = await fetch("/api/checkout", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ destination, categorySlug, targetTotal: target, email }),
      });
      const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
      if (!response.ok) throw new Error(typeof payload.error === "string" ? payload.error : "Checkout could not be created.");
      setCheckout(parseRazorpayCheckoutDetails(payload, { email }));
      setStatus("checkout");
    } catch (error) {
      setStatus("error"); setMessage(error instanceof Error ? error.message : "Checkout could not be created.");
    }
  }

  function handleCaptured(payload: RazorpayPaymentStatus) {
    setStatus("captured");
    setMessage(`Confirmed. ${payload.listingName || checkout?.listing.displayName || "Your listing"} is now ranked.`);
    if (payload.listingName && payload.listingSlug && Number.isSafeInteger(payload.newTotal) && Number.isSafeInteger(payload.currentRank)) {
      setSettlement({ listingName: payload.listingName, listingSlug: payload.listingSlug, newTotal: payload.newTotal!, currentRank: payload.currentRank! });
    }
  }

  return (
    <section className="bid-card" id="bid" aria-labelledby="bid-heading">
      <div className="bid-card-top"><div><span className="eyebrow">Live bid desk</span><h2 id="bid-heading">{heading}</h2></div><div className="target"><span>Target total</span><strong>{formattedTarget}</strong></div></div>
      <form onSubmit={submit}>
        <div className="amount-control">
          <button type="button" disabled={Boolean(checkout)} onClick={() => setTarget((value) => Math.max(1, value - 1))} aria-label="Decrease target by one">−</button>
          <label><span>Bid target in whole {brand.currency}</span><input inputMode="numeric" pattern="[0-9]+" min="1" value={target} disabled={Boolean(checkout)} onChange={(event) => setTarget(Number(event.target.value.replace(/\D/g, "")) || 1)} required /></label>
          <button type="button" disabled={Boolean(checkout)} onClick={() => setTarget((value) => value + 1)} aria-label="Increase target by one">+</button>
        </div>
        <div className="quick-bids" aria-label="Quick target increases">{[100, 500, 1_000].map((amount) => <button key={amount} type="button" disabled={Boolean(checkout)} onClick={() => setTarget((value) => value + amount)}>+{amount.toLocaleString("en-IN")}</button>)}</div>
        <div className="form-grid">
          <label className="field"><span>Website or X handle</span><input value={destination} disabled={Boolean(checkout)} onChange={(event) => setDestination(event.target.value)} onBlur={loadPreview} placeholder="yourproduct.com or @handle" autoComplete="url" required aria-describedby="destination-help" /></label>
          <label className="field"><span>Category</span><select value={categorySlug} disabled={Boolean(checkout)} onChange={(event) => setCategorySlug(event.target.value)}>{categories.map((category) => <option key={category.slug} value={category.slug}>{category.name}</option>)}</select></label>
          <label className="field"><span>Email for your bid</span><input type="email" value={email} disabled={Boolean(checkout)} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required /></label>
        </div>
        <p id="destination-help" className="form-help">Bid below #1 and you’ll still enter wherever your verified total ranks.</p>
        {preview?.existingListing && <div className="boost-summary"><span>Current <strong>{formatMoney(currentTotal)}</strong></span><span>Add <strong>{formatMoney(payable)}</strong></span><span>After payment <strong>{formatMoney(target * 100)}</strong></span></div>}
        {checkout ? <RazorpayBidCheckout key={checkout.paymentId} checkout={checkout} autoOpen onCaptured={handleCaptured} /> : <button className="primary-cta" type="submit" disabled={status === "loading"}>{status === "loading" ? "Preparing secure checkout…" : `${preview?.existingListing ? "Boost" : "Place bid"} · Pay ${formatMoney(payable || target * 100)}`}</button>}
        <p className="settlement-note">Estimated rank only. Positions update only after the server verifies Razorpay capture; opening or completing the client checkout alone never changes rank.</p>
        {message && <div className={`form-message ${status}`} role="status">{message}{checkout?.listing.slug && status === "captured" ? <> <a href={`/product/${checkout.listing.slug}`}>View listing</a></> : null}</div>}
        {settlement && <div className="confirmation-summary" aria-label="Confirmed placement"><span>New total <strong>{formatMoney(settlement.newTotal)}</strong></span><span>Current rank <strong>#{settlement.currentRank}</strong></span><a className="secondary-button" href={`/product/${settlement.listingSlug}`}>View listing</a><ShareButton title={`${settlement.listingName} is #${settlement.currentRank} on ${brand.name}`} url={`/product/${settlement.listingSlug}`} /></div>}
      </form>
    </section>
  );
}
