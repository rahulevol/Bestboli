import type { Listing } from "@/types/domain";
import { minOpeningBidMinor, rankIncrementMinor, topSpotIncrementMinor } from "@/lib/money";

export function compareListings(a: Pick<Listing, "allTimeTotal" | "rankAchievedAt">, b: Pick<Listing, "allTimeTotal" | "rankAchievedAt">): number {
  if (a.allTimeTotal !== b.allTimeTotal) return b.allTimeTotal - a.allTimeTotal;
  return new Date(a.rankAchievedAt).getTime() - new Date(b.rankAchievedAt).getTime();
}

export function calculatePayableDelta(currentTotal: number, targetTotal: number, isNewListing: boolean): number {
  if (!Number.isSafeInteger(currentTotal) || !Number.isSafeInteger(targetTotal)) throw new Error("Invalid amount.");
  const minimumTarget = isNewListing ? minOpeningBidMinor() : currentTotal + rankIncrementMinor();
  if (targetTotal < minimumTarget) {
    throw new Error(isNewListing ? "Target is below the minimum opening bid." : "A boost must meet the configured rank increment.");
  }
  const delta = targetTotal - currentTotal;
  if (delta <= 0) throw new Error("Target must be higher than the listing total.");
  return delta;
}

export function targetForTopSpot(leaderTotal: number): number {
  if (!Number.isSafeInteger(leaderTotal) || leaderTotal < 0) throw new Error("Invalid leader total.");
  return leaderTotal + topSpotIncrementMinor();
}

export function targetToTakeRank(entries: Pick<Listing, "allTimeTotal">[], rank: number): number {
  if (!Number.isSafeInteger(rank) || rank < 1 || rank > entries.length) throw new Error("Rank is unavailable.");
  return entries[rank - 1].allTimeTotal + (rank === 1 ? topSpotIncrementMinor() : rankIncrementMinor());
}

export function targetToEnterRank(entries: Pick<Listing, "allTimeTotal">[], rank: number): number {
  if (!Number.isSafeInteger(rank) || rank < 1) throw new Error("Rank must be a positive whole number.");
  if (rank === 1) return targetForTopSpot(entries[0]?.allTimeTotal || 0);
  if (entries.length < rank) return minOpeningBidMinor();
  return entries[rank - 1].allTimeTotal + rankIncrementMinor();
}

export function payableForTarget(currentTotal: number, targetTotal: number): number {
  if (!Number.isSafeInteger(currentTotal) || currentTotal < 0 || !Number.isSafeInteger(targetTotal) || targetTotal <= 0) throw new Error("Invalid rank target.");
  return Math.max(0, targetTotal - currentTotal);
}

export function estimateRank(entries: Pick<Listing, "id" | "allTimeTotal" | "rankAchievedAt">[], listingId: string, targetTotal: number, now = new Date()): number {
  const projected = entries
    .map((entry) => (entry.id === listingId ? { ...entry, allTimeTotal: targetTotal, rankAchievedAt: now.toISOString() } : entry))
    .sort(compareListings);
  const index = projected.findIndex((entry) => entry.id === listingId);
  if (index >= 0) return index + 1;
  const newEntry = { id: listingId, allTimeTotal: targetTotal, rankAchievedAt: now.toISOString() };
  return [...entries, newEntry].sort(compareListings).findIndex((entry) => entry.id === listingId) + 1;
}

export function rankForPeriod(a: Listing, period: "all-time" | "today"): number {
  return period === "today" ? a.todayTotal : a.allTimeTotal;
}
