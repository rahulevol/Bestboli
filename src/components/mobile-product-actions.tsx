import Link from "next/link";
import { OutboundLink } from "@/components/outbound-link";

export interface MobileProductActionsProps {
  productName: string;
  listingId: string;
  visitHref: string;
  bidHref: string;
  visitLabel?: string;
  bidLabel?: string;
  className?: string;
}

export function MobileProductActions({
  productName,
  listingId,
  visitHref,
  bidHref,
  visitLabel = "Visit product",
  bidLabel = "Outbid",
  className = "",
}: MobileProductActionsProps) {
  return (
    <nav
      className={`mobile-product-actions${className ? ` ${className}` : ""}`}
      aria-label={`Actions for ${productName}`}
    >
      <OutboundLink
        className="mobile-product-actions__visit"
        href={visitHref}
        listingId={listingId}
        aria-label={`${visitLabel}: ${productName}`}
      >
        {visitLabel}
      </OutboundLink>
      <Link
        className="mobile-product-actions__bid"
        href={bidHref}
        aria-label={`${bidLabel}: ${productName}`}
      >
        {bidLabel}
      </Link>
    </nav>
  );
}
