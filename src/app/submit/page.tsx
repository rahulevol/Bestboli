import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BoostListingForm } from "@/components/boost-listing-form";
import { SectionLabel, SplitHeadline } from "@/components/editorial-ui";
import { SponsoredDisclosure } from "@/components/sponsored-disclosure";
import { SubmitListingWizard } from "@/components/submit-listing-wizard";
import { getCategories, getLeaderboard, getListingBySlug, getListingStats, getSubcategories } from "@/lib/data/public-repository";
import { MINOR_UNITS, minOpeningBidMinor, rankIncrementMinor } from "@/lib/money";
import { targetToEnterRank } from "@/lib/ranking";

export const metadata: Metadata = {
  title: "Enter the board",
  description: "Put a product, brand, website, app or service on the open sponsored discovery board.",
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
    return <div className="shell interior-page submit-page submit-page--editorial boost-page"><header className="submit-page__header"><SectionLabel>Raise your position</SectionLabel><h1>Move {existingListing.displayName} higher.</h1><p>Choose a new sponsored total. You pay only the difference from its current total.</p></header><SponsoredDisclosure message="Targets are estimates. The board can move before payment completes, so no position is reserved." /><BoostListingForm listingSlug={existingListing.slug} listingName={existingListing.displayName} currentRank={stats.overallRank} currentTotalInr={currentTotalInr} minimumTargetInr={minimumTargetInr} initialTargetInr={initialTargetInr} targets={[{ label: "Minimum move", amountInr: minimumTargetInr }, { label: "Reach top 50", amountInr: boostTarget(50) }, { label: "Reach top 10", amountInr: boostTarget(10) }, { label: "Take the lead", amountInr: boostTarget(1) }]} /></div>;
  }

  return (
    <div className="shell interior-page submit-page submit-page--editorial">
      <header className="submit-page__header">
        <SectionLabel>Enter the board</SectionLabel>
        <SplitHeadline as="h1" lines={["Think it", "deserves", "attention?"]} />
        <p><strong>Put it on the board.</strong> List your product, brand, website, app or service and choose where you want to compete.</p>
      </header>

      <SponsoredDisclosure />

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
