"use client";

import { useState } from "react";
import {
  parseRazorpayCheckoutDetails,
  RazorpayBidCheckout,
  type RazorpayCheckoutDetails,
} from "@/components/razorpay-bid-checkout";
import { formatMoney, unitsToMinor } from "@/lib/money";

type Target = { label: string; amountInr: number };

export function BoostListingForm({ listingSlug, listingName, currentRank, currentTotalInr, minimumTargetInr, initialTargetInr, targets }: {
  listingSlug: string;
  listingName: string;
  currentRank: number;
  currentTotalInr: number;
  minimumTargetInr: number;
  initialTargetInr: number;
  targets: Target[];
}) {
  const [targetInr, setTargetInr] = useState(String(Math.max(minimumTargetInr, initialTargetInr)));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [checkout, setCheckout] = useState<RazorpayCheckoutDetails | null>(null);
  const numericTarget = Number(targetInr);
  const valid = Number.isSafeInteger(numericTarget) && numericTarget >= minimumTargetInr;
  const payable = valid ? numericTarget - currentTotalInr : 0;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setCheckout(null);
    setMessage("Creating secure checkout…");
    try {
      const response = await fetch("/api/submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ listingSlug, bidTargetInr: numericTarget, email: form.get("email"), phone: form.get("phone") || undefined }),
      });
      const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
      if (!response.ok) throw new Error(typeof payload.error === "string" ? payload.error : "The boost could not be created.");
      const email = String(form.get("email") || "");
      const contact = String(form.get("phone") || "").trim() || undefined;
      setCheckout(parseRazorpayCheckoutDetails(payload, { email, contact }));
      setMessage("");
      setBusy(false);
    } catch (error) {
      setBusy(false);
      setMessage(error instanceof Error ? error.message : "The boost could not be created.");
    }
  }

  return (
    <form className="boost-listing-form" onSubmit={submit} aria-busy={busy}>
      <div className="boost-listing-form__current"><div><span>Current sponsored total</span><strong>{formatMoney(unitsToMinor(currentTotalInr))}</strong></div><div><span>Current overall rank</span><strong>{currentRank ? `#${currentRank}` : "—"}</strong></div></div>
      <fieldset disabled={busy || Boolean(checkout)}><legend>Choose a new sponsored target</legend><p>Select the cumulative total you want {listingName} to reach. You pay only the difference from its current captured total.</p><div className="boost-listing-form__targets">{targets.map((target) => <button key={`${target.label}-${target.amountInr}`} type="button" onClick={() => setTargetInr(String(target.amountInr))}><span>{target.label}</span><strong>{formatMoney(unitsToMinor(target.amountInr))}</strong></button>)}</div>
        <label className="boost-listing-form__target"><span>Custom cumulative target in INR</span><input value={targetInr} onChange={(event) => setTargetInr(event.target.value)} type="number" min={minimumTargetInr} step="1" inputMode="numeric" required /></label>
        <div className="boost-listing-form__payable"><span>Exact amount due</span><strong>{checkout ? formatMoney(checkout.amount) : valid ? formatMoney(unitsToMinor(payable)) : "—"}</strong><small>Calculated again by the server from the latest captured total.</small></div>
        <div className="boost-listing-form__contact"><label><span>Email</span><input name="email" type="email" autoComplete="email" required /></label><label><span>Phone (optional)</span><input name="phone" type="tel" autoComplete="tel" /></label></div>
        <p className="boost-listing-form__warning">Rank is estimated and may move before the server confirms Razorpay capture. No position is reserved before verified payment confirmation.</p>
        {!checkout ? <button className="boost-listing-form__submit" type="submit" disabled={!valid || busy}>{busy ? "Preparing checkout…" : `Continue to secure checkout · ${valid ? formatMoney(unitsToMinor(payable)) : ""}`}</button> : null}
      </fieldset>
      {checkout ? (
        <RazorpayBidCheckout
          key={checkout.paymentId}
          checkout={checkout}
          autoOpen
          buttonClassName="boost-listing-form__submit"
          buttonLabel={`Pay ${formatMoney(checkout.amount)} securely`}
        />
      ) : null}
      {message ? <p className="boost-listing-form__message" role={busy ? "status" : "alert"}>{message}</p> : null}
    </form>
  );
}
