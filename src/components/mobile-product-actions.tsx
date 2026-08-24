import Link from "next/link";

export interface MobileProductActionsProps {
  productName: string;
  visitHref: string;
  bidHref: string;
  visitLabel?: string;
  bidLabel?: string;
  className?: string;
}

export function MobileProductActions({
  productName,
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
      <a
        className="mobile-product-actions__visit"
        href={visitHref}
        rel="sponsored nofollow noopener noreferrer"
        aria-label={`${visitLabel}: ${productName}`}
      >
        {visitLabel}
      </a>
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
