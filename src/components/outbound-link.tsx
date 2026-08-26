"use client";

import type { AnchorHTMLAttributes, MouseEvent } from "react";

type OutboundLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  href: string;
  listingId: string;
};

export function OutboundLink({ href, listingId, onClick, children, ...props }: OutboundLinkProps) {
  function recordVisit(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event);
    if (event.defaultPrevented) return;
    const endpoint = `/api/listings/${encodeURIComponent(listingId)}/click`;
    if (typeof navigator.sendBeacon === "function" && navigator.sendBeacon(endpoint)) return;
    void fetch(endpoint, { method: "POST", keepalive: true }).catch(() => {
      // Outbound navigation always wins over best-effort analytics.
    });
  }

  return (
    <a
      {...props}
      href={href}
      target="_blank"
      rel="sponsored nofollow noopener noreferrer"
      onClick={recordVisit}
    >
      {children}
    </a>
  );
}
