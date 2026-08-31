import Image from "next/image";
import type { LeaderboardEntry } from "@/types/domain";

function firstNonEmpty(...values: Array<string | null | undefined>) {
  return values.find((value) => value?.trim())?.trim() || null;
}

function fallbackInitials(value: string) {
  return value.trim().split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase() || "BB";
}

export function listingImageSource(listing: LeaderboardEntry) {
  return firstNonEmpty(listing.primaryImageUrl, listing.product?.productImageUrl, listing.brand?.logoUrl, listing.faviconUrl);
}

export function ListingVisual({ listing, priority = false, className = "" }: { listing: LeaderboardEntry; priority?: boolean; className?: string }) {
  const source = listingImageSource(listing);
  if (!source) {
    return (
      <div className={`listing-visual listing-visual--fallback${className ? ` ${className}` : ""}`} role="img" aria-label={`No image is available for ${listing.displayName}`}>
        <strong aria-hidden="true">{fallbackInitials(listing.displayName)}</strong>
        <span aria-hidden="true">Position / {String(listing.rank).padStart(2, "0")}</span>
      </div>
    );
  }
  return (
    <div className={`listing-visual${className ? ` ${className}` : ""}`}>
      <Image src={source} alt={`${listing.displayName} listing image`} fill sizes="(max-width: 760px) 92vw, 42vw" priority={priority} unoptimized={source.startsWith("http")} />
    </div>
  );
}
