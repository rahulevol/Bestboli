import Image from "next/image";
import Link from "next/link";
import { SponsoredDisclosure } from "@/components/sponsored-disclosure";
import { VerifiedBadge } from "@/components/verified-badge";
import { formatMoney } from "@/lib/money";
import type { LeaderboardEntry } from "@/types/domain";

export type ProductCardVariant = "compact" | "visual";

export interface ProductCardProps {
  listing: LeaderboardEntry;
  variant?: ProductCardVariant;
  detailHref?: string;
  bidHref?: string;
  sponsoredAmount?: number;
  sponsoredAmountLabel?: string;
  imageAlt?: string;
  preloadImage?: boolean;
  className?: string;
}

function firstNonEmpty(...values: Array<string | null | undefined>) {
  return values.find((value) => value?.trim())?.trim() || null;
}

function fallbackInitials(value: string) {
  return (
    value
      .trim()
      .split(/\s+/)
      .map((part) => part[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "BB"
  );
}

function isRemoteImage(source: string) {
  return source.startsWith("https://") || source.startsWith("http://");
}

function isManagedProductImage(source: string) {
  if (!process.env.SUPABASE_URL) return false;
  try {
    const image = new URL(source);
    const storage = new URL(process.env.SUPABASE_URL);
    return image.origin === storage.origin && image.pathname.startsWith("/storage/v1/object/public/product-images/");
  } catch { return false; }
}

export function ProductCard({
  listing,
  variant = "visual",
  detailHref,
  bidHref,
  sponsoredAmount,
  sponsoredAmountLabel = "sponsored",
  imageAlt,
  preloadImage = false,
  className = "",
}: ProductCardProps) {
  const resolvedDetailHref =
    detailHref || (listing.listingType === "brand" ? `/brand/${listing.brand?.slug || listing.slug}` : `/product/${listing.slug}`);
  const resolvedBidHref = bidHref || `/submit?listing=${encodeURIComponent(listing.slug)}`;
  const imageSource = firstNonEmpty(
    listing.primaryImageUrl,
    listing.product?.productImageUrl,
    listing.brand?.logoUrl,
    listing.faviconUrl,
  );
  const brandName = firstNonEmpty(listing.brand?.name, listing.product?.brandName);
  const taxonomyLabel = listing.subcategory?.name || listing.category.name;
  const amount = sponsoredAmount ?? listing.allTimeTotal;
  const resolvedImageAlt = imageAlt || `${listing.displayName} ${listing.listingType} image`;
  const imageDimensions = variant === "compact" ? { width: 112, height: 112 } : { width: 640, height: 800 };
  const imageSizes = variant === "compact" ? "112px" : "(max-width: 760px) 50vw, (max-width: 1200px) 33vw, 280px";

  return (
    <article
      className={`product-card product-card--${variant}${className ? ` ${className}` : ""}`}
      data-listing-type={listing.listingType}
    >
      <div className="product-card__media">
        {imageSource ? (
          <Image
            className="product-card__image"
            src={imageSource}
            alt={resolvedImageAlt}
            width={imageDimensions.width}
            height={imageDimensions.height}
            sizes={imageSizes}
            preload={preloadImage}
            unoptimized={isRemoteImage(imageSource) && !isManagedProductImage(imageSource)}
          />
        ) : (
          <div
            className="product-card__image-fallback"
            role="img"
            aria-label={`No image is available for ${listing.displayName}`}
          >
            <strong aria-hidden="true">{fallbackInitials(listing.displayName)}</strong>
            <span aria-hidden="true">Best Boli</span>
          </div>
        )}
        <span className="product-card__rank" aria-label={`Sponsored rank ${listing.rank}`}>
          #{listing.rank}
        </span>
      </div>

      <div className="product-card__body">
        <div className="product-card__identity">
          <div className="product-card__title-row">
            <h3 className="product-card__title">
              <Link href={resolvedDetailHref}>{listing.displayName}</Link>
            </h3>
            <VerifiedBadge verified={listing.verified} />
          </div>
          {brandName ? (
            listing.brand?.slug ? (
              <Link className="product-card__brand" href={`/brand/${listing.brand.slug}`}>
                {brandName}
              </Link>
            ) : (
              <span className="product-card__brand">{brandName}</span>
            )
          ) : null}
          <span className="product-card__taxonomy">{taxonomyLabel}</span>
        </div>

        {variant === "visual" && listing.description ? (
          <p className="product-card__description">{listing.description}</p>
        ) : null}

        <div className="product-card__metrics">
          <span className="product-card__sponsored-total">
            <strong>{formatMoney(amount)}</strong>
            <small>{sponsoredAmountLabel}</small>
          </span>
          <span className="product-card__visits">
            <strong>{listing.clickCount.toLocaleString("en-IN")}</strong>
            <small>visits</small>
          </span>
        </div>

        <SponsoredDisclosure compact />

        <div className="product-card__actions">
          <Link className="product-card__view" href={resolvedDetailHref}>
            View {listing.listingType === "product" ? "product" : "listing"}
          </Link>
          <Link
            className="product-card__bid"
            href={resolvedBidHref}
            aria-label={`Outbid ${listing.displayName}`}
          >
            Outbid
          </Link>
        </div>
      </div>
    </article>
  );
}

export function CompactProductCard(props: Omit<ProductCardProps, "variant">) {
  return <ProductCard {...props} variant="compact" />;
}

export function VisualProductCard(props: Omit<ProductCardProps, "variant">) {
  return <ProductCard {...props} variant="visual" />;
}
