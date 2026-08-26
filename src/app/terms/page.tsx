import type { Metadata } from "next";

export const metadata: Metadata = { title: "Terms", description: "Terms for sponsored placements on Best Boli.", alternates: { canonical: "/terms" } };

export default function TermsPage() {
  return (
    <article className="shell prose-page legal-page">
      <span className="eyebrow">Legal</span>
      <h1>Terms of sponsored placement</h1>

      <h2>Purchased advertising</h2>
      <p>Best Boli placements are sponsored promotions. Ranking reflects eligible completed promotional bids, not product quality, identity, endorsement, safety, efficacy or expected performance.</p>

      <h2>No reserved position</h2>
      <p>Rank can change at any time. Any target shown before payment is an estimate because another listing may move first. A position changes only after a payment is successfully completed and confirmed.</p>

      <h2>Your authority and submissions</h2>
      <p>You must have authority to promote the submitted product, brand or destination and to use its text and images. You must not submit illegal, deceptive, counterfeit, infringing, dangerous or otherwise prohibited content or make unlawful health or financial claims.</p>

      <h2>External transactions</h2>
      <p>Best Boli accepts payment only for sponsored placement. Product discovery continues to external sellers and marketplaces. Best Boli is not the product seller and does not provide product inventory, delivery, returns, warranties or seller payouts.</p>

      <h2>Traffic and moderation</h2>
      <p>Visits, rank and trending signals do not guarantee impressions, customers, revenue or conversions. We may review, reject, suspend or remove listings while retaining records needed for payment reconciliation, disputes and platform safety.</p>
    </article>
  );
}
