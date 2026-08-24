export type ListingStatus = "active" | "suspended" | "removed";
export type PaymentStatus = "pending" | "authorized" | "captured" | "failed" | "refunded" | "expired";
export type LeaderboardPeriod = "all-time" | "today";
export type ListingType = "brand" | "product" | "website" | "app" | "service" | "creator" | "other";
export type ModerationStatus = "pending" | "approved" | "rejected";
export type PendingBidStatus =
  | "CREATED"
  | "AWAITING_PAYMENT"
  | "PAYMENT_SUBMITTED"
  | "UNDER_REVIEW"
  | "APPROVED"
  | "REJECTED"
  | "EXPIRED"
  | "REFUNDED";

export interface Category {
  id: string;
  slug: string;
  name: string;
  description: string;
  icon: string | null;
  displayOrder: number;
  active: boolean;
  createdAt: string;
}

export interface Subcategory {
  id: string;
  categoryId: string;
  slug: string;
  name: string;
  description: string;
  displayOrder: number;
  active: boolean;
  createdAt: string;
}

export interface BrandProfile {
  id: string;
  slug: string;
  name: string;
  normalizedName: string;
  description: string | null;
  logoUrl: string | null;
  websiteUrl: string | null;
  instagramUrl: string | null;
  verified: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProductDetails {
  listingId: string;
  productName: string;
  brandName: string | null;
  longDescription: string | null;
  productImageUrl: string | null;
  additionalImages: string[];
  productUrl: string | null;
  sellerUrl: string | null;
  instagramUrl: string | null;
  amazonUrl: string | null;
  flipkartUrl: string | null;
  websiteUrl: string | null;
  contactDestination: string | null;
  price: number | null;
  discountedPrice: number | null;
  currency: string;
  availabilityStatus: string | null;
  location: string | null;
  shippingIndia: boolean;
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
  listingType: ListingType;
  categoryId: string;
  category: Category;
  subcategoryId: string | null;
  subcategory: Subcategory | null;
  brandId: string | null;
  brand: BrandProfile | null;
  product: ProductDetails | null;
  primaryImageUrl: string | null;
  verified: boolean;
  moderationStatus: ModerationStatus;
  legacyMigrated: boolean;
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
  subcategorySlug?: string;
  listingType?: ListingType;
}

export interface MarketplaceFilters {
  query?: string;
  categorySlug?: string;
  subcategorySlug?: string;
  listingType?: ListingType;
  verified?: boolean;
  minPrice?: number;
  maxPrice?: number;
  sort?: "highest-bid" | "today" | "trending" | "newest" | "most-clicked";
  page?: number;
}

export interface MarketplacePage {
  entries: LeaderboardEntry[];
  total: number;
  page: number;
  pageSize: number;
  filters: MarketplaceFilters;
}

export interface ListingSubmission {
  id: string;
  listingId: string;
  listingType: ListingType;
  submitterEmail: string;
  submitterPhone: string | null;
  status: "draft" | "payment_pending" | "submitted" | "approved" | "rejected";
  createdAt: string;
  updatedAt: string;
}

export interface PendingBid {
  id: string;
  listingId: string;
  submissionId: string;
  amount: number;
  targetTotal: number;
  currency: string;
  paymentMethod: "manual_upi" | "razorpay";
  paymentReference: string;
  payerEmail: string;
  payerPhone: string | null;
  status: PendingBidStatus;
  createdAt: string;
  approvedPaymentId: string | null;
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
