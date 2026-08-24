import Link from "next/link";

export type MarketplaceSearchParams = Record<string, string | string[] | undefined>;

export interface MarketplacePaginationProps {
  page: number;
  pageSize: number;
  total: number;
  basePath: string;
  searchParams: MarketplaceSearchParams;
  className?: string;
}

function pageHref(basePath: string, searchParams: MarketplaceSearchParams, page: number) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams)) {
    if (key === "page" || value === undefined) continue;
    if (Array.isArray(value)) {
      for (const item of value) query.append(key, item);
    } else {
      query.set(key, value);
    }
  }
  query.set("page", String(page));
  return `${basePath}?${query.toString()}`;
}

export function MarketplacePagination({
  page,
  pageSize,
  total,
  basePath,
  searchParams,
  className = "",
}: MarketplacePaginationProps) {
  const safePageSize = Number.isFinite(pageSize) ? Math.max(1, Math.floor(pageSize)) : 1;
  const safeTotal = Number.isFinite(total) ? Math.max(0, Math.floor(total)) : 0;
  const totalPages = Math.max(1, Math.ceil(safeTotal / safePageSize));
  const requestedPage = Number.isFinite(page) ? Math.max(1, Math.floor(page)) : 1;
  const currentPage = Math.min(totalPages, requestedPage);
  const firstResult = safeTotal ? (currentPage - 1) * safePageSize + 1 : 0;
  const lastResult = Math.min(safeTotal, currentPage * safePageSize);

  if (totalPages === 1) {
    return (
      <p className={`marketplace-pagination marketplace-pagination--single${className ? ` ${className}` : ""}`}>
        {safeTotal ? `Showing ${safeTotal.toLocaleString("en-IN")} ${safeTotal === 1 ? "listing" : "listings"}` : "No listings found"}
      </p>
    );
  }

  return (
    <nav
      className={`marketplace-pagination${className ? ` ${className}` : ""}`}
      aria-label="Marketplace result pages"
    >
      <p className="marketplace-pagination__summary">
        Showing {firstResult.toLocaleString("en-IN")}–{lastResult.toLocaleString("en-IN")} of {safeTotal.toLocaleString("en-IN")}
      </p>
      <div className="marketplace-pagination__controls">
        {currentPage > 1 ? (
          <Link className="marketplace-pagination__link marketplace-pagination__link--previous" href={pageHref(basePath, searchParams, currentPage - 1)} rel="prev">
            Previous
          </Link>
        ) : (
          <span className="marketplace-pagination__link marketplace-pagination__link--disabled" aria-disabled="true">Previous</span>
        )}
        <span className="marketplace-pagination__position" aria-current="page">
          Page {currentPage.toLocaleString("en-IN")} of {totalPages.toLocaleString("en-IN")}
        </span>
        {currentPage < totalPages ? (
          <Link className="marketplace-pagination__link marketplace-pagination__link--next" href={pageHref(basePath, searchParams, currentPage + 1)} rel="next">
            Next
          </Link>
        ) : (
          <span className="marketplace-pagination__link marketplace-pagination__link--disabled" aria-disabled="true">Next</span>
        )}
      </div>
    </nav>
  );
}
