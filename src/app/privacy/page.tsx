import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy", description: "How Best Boli handles listing, contact, payment and activity data.", alternates: { canonical: "/privacy" } };

export default function PrivacyPage() {
  return (
    <article className="shell prose-page legal-page">
      <span className="eyebrow">Legal</span>
      <h1>Privacy</h1>
      <h2>What is processed</h2>
      <p>We process listing and brand information, public destinations, category choices, sponsored amounts, submitter contact details, payment and refund references, moderation records, abuse-prevention signals and first-party marketplace activity.</p>

      <h2>What is public</h2>
      <p>Eligible listing names, descriptions, product images, destinations, categories, sponsored totals, ranks, verification badges and aggregate visit counts may be public. Contact details, payment identifiers, security signals and moderation notes are not public listing data.</p>

      <h2>Payment processor</h2>
      <p>Payment is completed through Razorpay Checkout. Razorpay processes payment-method and transaction data under its own terms and privacy notice. Best Boli receives the transaction information needed to confirm, reconcile, support and refund sponsored-placement payments.</p>

      <h2>Security and retention</h2>
      <p>Payment and audit records may be retained for reconciliation, refunds, disputes, fraud prevention and legal obligations. Security controls are designed to avoid recording credentials, full payment payloads or raw authorization headers in application logs.</p>

      <h2>Your choices</h2>
      <p>Use the Support page to request correction or removal of public listing metadata, subject to any required retention of payment, security and audit records.</p>
    </article>
  );
}
