import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BoostListingForm } from "@/components/boost-listing-form";
import { SponsoredDisclosure } from "@/components/sponsored-disclosure";
import { SubmitListingWizard } from "@/components/submit-listing-wizard";
import { getCategories, getLeaderboard, getListingBySlug, getListingStats, getSubcategories } from "@/lib/data/public-repository";
import { MINOR_UNITS, minOpeningBidMinor, rankIncrementMinor } from "@/lib/money";
import { targetToEnterRank } from "@/lib/ranking";

export const metadata: Metadata = {
  title: "Submit a product or listing",
  description: "Submit a product, brand, website, app or service and choose a sponsored rank target on Best Boli.",
  alternates: { canonical: "/submit" },
};

export const dynamic = "force-dynamic";
type Props = { searchParams: Promise<{ listing?: string; target?: string }> };

function wholeInrTarget(minor: number): number {
  return Math.ceil(minor / MINOR_UNITS);
}

export default async function SubmitPage({ searchParams }: Props) {
  const query = await searchParams;
  const [categories, subcategories, board, existingListing] = await Promise.all([
    getCategories(),
    getSubcategories(),
    getLeaderboard("all-time", 1),
    query.listing ? getListingBySlug(query.listing) : Promise.resolve(null),
  ]);
  if (query.listing && (!existingListing || !existingListing.category.active || (existingListing.subcategory && !existingListing.subcategory.active) || existingListing.status !== "active" || existingListing.moderationStatus !== "approved" || (!existingListing.legacyMigrated && existingListing.allTimeTotal <= 0))) notFound();
  const minimumBidInr = wholeInrTarget(minOpeningBidMinor());
  const targetForRank = (rank: number) =>
    Math.max(minimumBidInr, wholeInrTarget(targetToEnterRank(board.entries, rank)));

  if (existingListing) {
    const stats = await getListingStats(existingListing);
    const currentTotalInr = wholeInrTarget(existingListing.allTimeTotal);
    const minimumTargetInr = wholeInrTarget(existingListing.allTimeTotal + rankIncrementMinor());
    const requestedTarget = Number(query.target || minimumTargetInr);
    const initialTargetInr = Number.isSafeInteger(requestedTarget) ? Math.max(minimumTargetInr, requestedTarget) : minimumTargetInr;
    const boostTarget = (rank: number) => Math.max(minimumTargetInr, wholeInrTarget(targetToEnterRank(board.entries, rank)));
    return <div className="shell interior-page submit-page boost-page"><header className="submit-page__header"><span className="eyebrow">Outbid securely</span><h1>Move {existingListing.displayName} higher.</h1><p>Choose a new cumulative sponsored total. The server charges only the difference from this listing&apos;s captured contribution.</p></header><SponsoredDisclosure message="Targets are estimates. Rank can move before Razorpay capture is verified, and no position is reserved before server confirmation." /><BoostListingForm listingSlug={existingListing.slug} listingName={existingListing.displayName} currentRank={stats.overallRank} currentTotalInr={currentTotalInr} minimumTargetInr={minimumTargetInr} initialTargetInr={initialTargetInr} targets={[{ label: "Minimum boost", amountInr: minimumTargetInr }, { label: "Estimated top 50", amountInr: boostTarget(50) }, { label: "Estimated top 10", amountInr: boostTarget(10) }, { label: "Estimated #1", amountInr: boostTarget(1) }]} /></div>;
  }

  return (
    <div className="shell interior-page submit-page">
      <header className="submit-page__header">
        <span className="eyebrow">Submit and sponsor</span>
        <h1>Put your product in the running.</h1>
        <p>
          Add a product, brand, website, app or service, then choose the verified promotional-spend total you want to target.
        </p>
      </header>

      <SponsoredDisclosure message="Listings and positions are sponsored. Higher eligible, server-confirmed captured spend ranks higher; placement is not an editorial endorsement." />

      <SubmitListingWizard
        categories={categories}
        subcategories={subcategories}
        minimumBidInr={minimumBidInr}
        top50TargetInr={targetForRank(50)}
        top10TargetInr={targetForRank(10)}
        top1TargetInr={targetForRank(1)}
      />
    </div>
  );
}
