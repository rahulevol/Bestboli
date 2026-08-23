export type ListingStatus = "active" | "suspended" | "removed";
export type PaymentStatus = "pending" | "captured" | "failed" | "refunded";
export type LeaderboardPeriod = "all-time" | "today";

export interface Category {
  id: string;
  slug: string;
  name: string;
  description: string;
  createdAt: string;
}

export interface Listing {
  id: string;
  canonicalKey: string;
  destinationUrl: string;
  domain: string | null;
  slug: string;
  displayName: string;
  description: string | null;
  faviconUrl: string | null;
  categoryId: string;
  category: Category;
  allTimeTotal: number;
  todayTotal: number;
  clickCount: number;
  createdAt: string;
  updatedAt: string;
  lastBidAt: string | null;
  rankAchievedAt: string;
  status: ListingStatus;
}

export interface LeaderboardEntry extends Listing {
  rank: number;
  score: number;
}

export interface ActivityItem {
  id: string;
  listingId: string;
  listingSlug: string;
  listingName: string;
  amountAdded: number;
  newTotal: number;
  rankSnapshot: number;
  createdAt: string;
}

export interface LeaderboardPage {
  entries: LeaderboardEntry[];
  total: number;
  page: number;
  pageSize: number;
  period: LeaderboardPeriod;
  categorySlug?: string;
}

export interface NormalizedDestination {
  kind: "website" | "x";
  canonicalKey: string;
  destinationUrl: string;
  domain: string;
  suggestedName: string;
}

export interface ListingPreview extends NormalizedDestination {
  title: string;
  description: string | null;
  faviconUrl: string | null;
  existingListing: Listing | null;
}
