import { formatMoney, minOpeningBidMinor, rankIncrementMinor, topSpotIncrementMinor } from "@/lib/money";

export const metadata = {
  title: "How sponsored ranking works",
  description: "The transparent Best Boli listing, payment, moderation and ranking rules.",
};

export default function RulesPage() {
  return (
    <article className="shell prose-page">
      <span className="eyebrow">No hidden mechanics</span>
      <h1>How it works</h1>
      <ol className="rule-list">
        <li><strong>Opening bid.</strong><p>A new listing starts at {formatMoney(minOpeningBidMinor())}. Bid targets use whole INR and are validated again by the server.</p></li>
        <li><strong>Sponsored rank.</strong><p>Higher eligible cumulative captured spend ranks first. Exact ties preserve the position of the listing that achieved the total first. Rank is advertising placement—not an endorsement.</p></li>
        <li><strong>Moving up.</strong><p>A boost must add at least {formatMoney(rankIncrementMinor())}. Taking #1 requires the leader&apos;s latest total plus {formatMoney(topSpotIncrementMinor())}. Targets are estimates because no position is reserved.</p></li>
        <li><strong>Secure checkout.</strong><p>The server calculates the exact payable amount and creates a Razorpay order. UPI is shown first, with other enabled Razorpay methods available.</p></li>
        <li><strong>Payment confirmation.</strong><p>A browser callback never credits a bid. Only a signature-verified, provider-reconciled captured payment can affect totals, rank or public activity, and replaying the same event cannot credit it twice.</p></li>
        <li><strong>Today.</strong><p>The daily board follows the India business date in Asia/Kolkata. Every eligible captured payment also increases the all-time sponsored total.</p></li>
        <li><strong>Listing review.</strong><p>Payment confirmation and identity verification are separate from content moderation. When listing approval is required, a paid listing stays private until moderation is complete.</p></li>
        <li><strong>External destinations.</strong><p>Best Boli sells sponsored attention only. Product visits continue to the brand, seller, Amazon, Flipkart, Instagram or another submitted destination; there is no platform cart or product checkout.</p></li>
        <li><strong>Refunds.</strong><p>A provider-confirmed refund keeps its audit record and reverses applicable ranking totals without letting them fall below zero.</p></li>
        <li><strong>Safety.</strong><p>Illegal, deceptive, infringing, dangerous or prohibited listings may be rejected, suspended or removed. Moderation actions are recorded.</p></li>
      </ol>
    </article>
  );
}
