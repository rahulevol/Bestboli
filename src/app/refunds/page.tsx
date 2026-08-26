import type { Metadata } from "next";

export const metadata: Metadata = { title: "Refunds", description: "Refund and sponsored-rank adjustment policy for Best Boli.", alternates: { canonical: "/refunds" } };

export default function RefundsPage() {
  return (
    <article className="shell prose-page legal-page">
      <span className="eyebrow">Legal</span>
      <h1>Refund policy</h1>
      <p>Sponsored placement is normally final once payment has completed and the move has been applied. Duplicate payment, operator error, unlawful listing removal or another exceptional case may be reviewed.</p>

      <h2>Refund confirmation</h2>
      <p>An eligible refund is returned against the original payment. A request is not a completed refund; Best Boli records completion only after the payment processor confirms it.</p>

      <h2>Rank adjustment</h2>
      <p>After a confirmed full refund, Best Boli retains the historical payment and audit record, marks the payment refunded, deducts the eligible amount from the all-time sponsored total and adjusts the original daily bucket when applicable. Totals never fall below zero.</p>

      <h2>Timing</h2>
      <p>The payment processor and payer&apos;s bank determine processing time. A refund request does not guarantee when funds will appear in the payer&apos;s account.</p>
    </article>
  );
}
