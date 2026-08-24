export const metadata = { title: "Privacy" };

export default function PrivacyPage() {
  return (
    <article className="shell prose-page">
      <span className="eyebrow">Legal</span>
      <h1>Privacy</h1>
      <p><strong>Draft for review:</strong> have qualified Indian legal counsel review this notice before accepting production payments.</p>

      <h2>What is processed</h2>
      <p>We process listing and brand information, public destinations, category choices, bid amounts, submitter contact details, Razorpay order/payment/refund identifiers and states, moderation records, security and rate-limit signals, and first-party marketplace events.</p>

      <h2>What is public</h2>
      <p>Eligible listing names, descriptions, product images, destinations, categories, sponsored totals, ranks, verification badges and aggregate visit counts may be public. Contact details, internal payment identifiers, provider event data, security signals and moderation notes are not public listing data.</p>

      <h2>Payment processor</h2>
      <p>Payment is completed in Razorpay Checkout. Razorpay processes the payment method and related transaction data under its own terms and privacy notice. Best Boli receives only the provider data needed to verify, reconcile, support and refund sponsored-placement payments.</p>

      <h2>Security and retention</h2>
      <p>Payment and audit records may be retained for reconciliation, refund and dispute handling, fraud prevention and legal obligations. Application logs are designed to exclude credentials, full provider payloads and raw authorization headers.</p>

      <h2>Your choices</h2>
      <p>Contact the operator to request correction or removal of public listing metadata, subject to required retention of financial, security and audit records.</p>
    </article>
  );
}
