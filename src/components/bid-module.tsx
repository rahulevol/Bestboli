"use client";

import Script from "next/script";
import { useMemo, useState } from "react";
import { ShareButton } from "@/components/share-button";
import { categories } from "@/config/categories";
import { brand } from "@/config/brand";
import { formatMoney, minorToUnits } from "@/lib/money";

type Preview = { existingListing: { displayName: string; allTimeTotal: number; slug: string } | null; title: string };
type Checkout = {
  paymentId: string; orderId: string; keyId: string; currency: string; payableAmount: number; currentTotal: number; targetTotal: number;
  estimatedRank: number; listing: { slug: string; displayName: string }; isTest: boolean;
};
type Settlement = { listingName: string; listingSlug: string; newTotal: number; currentRank: number };

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open(): void; on(event: string, callback: () => void): void };
  }
}

export function BidModule({ leaderTotal, initialCategory }: { leaderTotal: number; initialCategory?: string }) {
  const topIncrement = Number(process.env.NEXT_PUBLIC_TOP_SPOT_INCREMENT || 5);
  const initialTarget = Math.max(Number(process.env.NEXT_PUBLIC_MIN_OPENING_BID || 5), minorToUnits(leaderTotal) + topIncrement);
  const [target, setTarget] = useState(initialTarget);
  const [destination, setDestination] = useState("");
  const [categorySlug, setCategorySlug] = useState(initialCategory || "developer-tools");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "confirming" | "captured" | "cancelled" | "error">("idle");
  const [message, setMessage] = useState("");
  const [checkout, setCheckout] = useState<Checkout | null>(null);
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

  async function pollStatus(paymentId: string) {
    for (let attempt = 0; attempt < 24; attempt += 1) {
      const response = await fetch(`/api/payments/${paymentId}/status`, { cache: "no-store" });
      const payload = await response.json();
      if (payload.status === "captured") {
        setStatus("captured");
        setMessage(`Confirmed. ${payload.listingName || "Your listing"} is now ranked.`);
        if (payload.listingName && payload.listingSlug && Number.isSafeInteger(payload.newTotal) && Number.isSafeInteger(payload.currentRank)) {
          setSettlement({ listingName: payload.listingName, listingSlug: payload.listingSlug, newTotal: payload.newTotal, currentRank: payload.currentRank });
        }
        return;
      }
      if (["failed", "refunded"].includes(payload.status)) { setStatus("error"); setMessage("Payment was not captured. Your rank has not changed."); return; }
      await new Promise((resolve) => window.setTimeout(resolve, 1_500));
    }
    setMessage("Payment received. Confirmation is taking longer than usual; this page can be safely refreshed.");
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setStatus("loading"); setMessage(""); setCheckout(null); setSettlement(null);
    try {
      const response = await fetch("/api/checkout", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ destination, categorySlug, targetTotal: target }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Checkout could not be created.");
      const created = payload as Checkout; setCheckout(created);
      if (created.isTest) {
        const capture = await fetch("/api/test/capture", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ paymentId: created.paymentId }) });
        if (!capture.ok) throw new Error("Test payment could not be confirmed.");
        setStatus("confirming"); await pollStatus(created.paymentId); return;
      }
      if (!window.Razorpay) throw new Error("Secure checkout is still loading. Please try again.");
      const razorpay = new window.Razorpay({
        key: created.keyId, order_id: created.orderId, amount: created.payableAmount, currency: created.currency,
        name: brand.name, description: `Add ${formatMoney(created.payableAmount)} to ${created.listing.displayName}`,
        handler: () => { setStatus("confirming"); setMessage("Payment received. Confirming your rank…"); void pollStatus(created.paymentId); },
        modal: { ondismiss: () => { setStatus("cancelled"); setMessage("Payment wasn’t completed. Your rank hasn’t changed."); } },
        theme: { color: brand.accent },
      });
      razorpay.on("payment.failed", () => { setStatus("error"); setMessage("Payment failed. Your rank hasn’t changed."); });
      razorpay.open(); setStatus("idle");
    } catch (error) {
      setStatus("error"); setMessage(error instanceof Error ? error.message : "Checkout could not be created.");
    }
  }

  return (
    <section className="bid-card" id="bid" aria-labelledby="bid-heading">
      <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="afterInteractive" />
      <div className="bid-card-top"><div><span className="eyebrow">Live bid desk</span><h2 id="bid-heading">{heading}</h2></div><div className="target"><span>Target total</span><strong>{formattedTarget}</strong></div></div>
      <form onSubmit={submit}>
        <div className="amount-control">
          <button type="button" onClick={() => setTarget((value) => Math.max(1, value - 1))} aria-label="Decrease target by one">−</button>
          <label><span>Bid target in whole {brand.currency}</span><input inputMode="numeric" pattern="[0-9]+" min="1" value={target} onChange={(event) => setTarget(Number(event.target.value.replace(/\D/g, "")) || 1)} required /></label>
          <button type="button" onClick={() => setTarget((value) => value + 1)} aria-label="Increase target by one">+</button>
        </div>
        <div className="quick-bids" aria-label="Quick target increases">{[5, 25, 100].map((amount) => <button key={amount} type="button" onClick={() => setTarget((value) => value + amount)}>+{amount}</button>)}</div>
        <div className="form-grid">
          <label className="field"><span>Website or X handle</span><input value={destination} onChange={(event) => setDestination(event.target.value)} onBlur={loadPreview} placeholder="yourproduct.com or @handle" autoComplete="url" required aria-describedby="destination-help" /></label>
          <label className="field"><span>Category</span><select value={categorySlug} onChange={(event) => setCategorySlug(event.target.value)}>{categories.map((category) => <option key={category.slug} value={category.slug}>{category.name}</option>)}</select></label>
        </div>
        <p id="destination-help" className="form-help">Bid below #1 and you’ll still enter wherever your verified total ranks.</p>
        {preview?.existingListing && <div className="boost-summary"><span>Current <strong>{formatMoney(currentTotal)}</strong></span><span>Add <strong>{formatMoney(payable)}</strong></span><span>After payment <strong>{formatMoney(target * 100)}</strong></span></div>}
        <button className="primary-cta" type="submit" disabled={status === "loading" || status === "confirming"}>{status === "loading" ? "Preparing secure checkout…" : status === "confirming" ? "Confirming payment…" : `${preview?.existingListing ? "Boost" : "Place bid"} · Pay ${formatMoney(payable || target * 100)}`}</button>
        <p className="settlement-note">Estimated rank only. Positions update after the payment provider confirms settlement.</p>
        {message && <div className={`form-message ${status}`} role="status">{message}{checkout && status === "captured" && <> <a href={`/product/${checkout.listing.slug}`}>View listing</a></>}</div>}
        {settlement && <div className="confirmation-summary" aria-label="Confirmed placement"><span>New total <strong>{formatMoney(settlement.newTotal)}</strong></span><span>Current rank <strong>#{settlement.currentRank}</strong></span><a className="secondary-button" href={`/product/${settlement.listingSlug}`}>View listing</a><ShareButton title={`${settlement.listingName} is #${settlement.currentRank} on ${brand.name}`} url={`/product/${settlement.listingSlug}`} /></div>}
      </form>
    </section>
  );
}
