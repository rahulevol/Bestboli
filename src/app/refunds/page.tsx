export const metadata = { title: "Refunds" };

export default function RefundsPage() {
  return (
    <article className="shell prose-page">
      <span className="eyebrow">Legal</span>
      <h1>Refund policy</h1>
      <p><strong>Draft for review:</strong> have qualified Indian legal counsel review this policy before accepting production payments.</p>
      <p>Sponsored placement is normally final once a payment is captured, verified and credited. Duplicate capture, operator error, unlawful listing removal or another exceptional case may be reviewed by the operator.</p>

      <h2>Provider refund</h2>
      <p>Eligible refunds are requested through Razorpay against the original captured payment. A request is not a completed refund. Best Boli records completion only after the signed refund event and provider state are independently verified by the server.</p>

      <h2>Rank adjustment</h2>
      <p>After a verified full refund, Best Boli keeps the historical payment and audit records, marks the payment refunded, deducts the eligible amount from all-time sponsored spend, and adjusts the India-day total when applicable. Totals never go below zero.</p>

      <h2>Timing</h2>
      <p>Razorpay and the payer&apos;s bank determine processing time. A refund request does not guarantee when funds appear in the payer&apos;s account.</p>
    </article>
  );
}
