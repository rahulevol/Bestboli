import type { Listing, ListingType } from "@/types/domain";

export interface ListingDestination {
  href: string;
  domain: string;
  label: string;
}

const destinationLabels: Record<ListingType, string> = {
  product: "See the Product",
  brand: "Meet the Brand",
  website: "Visit Website",
  app: "Explore App",
  service: "Visit Service",
  creator: "Meet the Creator",
  other: "Explore Destination",
};

export function safeExternalUrl(value: string | null | undefined): string | null {
  if (!value?.trim()) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function externalDomain(value: string): string | null {
  const safe = safeExternalUrl(value);
  if (!safe) return null;
  return new URL(safe).hostname.replace(/^www\./i, "");
}

export function destinationLabel(type: ListingType): string {
  return destinationLabels[type];
}

export function getListingDestination(listing: Listing): ListingDestination | null {
  const product = listing.product;
  const candidates = [
    product?.productUrl,
    product?.sellerUrl,
    product?.amazonUrl,
    product?.flipkartUrl,
    product?.websiteUrl,
    listing.brand?.websiteUrl,
    listing.destinationUrl,
    product?.instagramUrl,
    listing.brand?.instagramUrl,
  ];

  for (const candidate of candidates) {
    const href = safeExternalUrl(candidate);
    if (!href) continue;
    return {
      href,
      domain: externalDomain(href) || "External destination",
      label: destinationLabel(listing.listingType),
    };
  }
  return null;
}
