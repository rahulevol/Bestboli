"use client";

import { useEffect } from "react";
import type { MarketplaceEventType } from "@/lib/marketplace-analytics";

export function MarketplaceViewTracker({ eventType, listingId, categoryId, subcategoryId }: {
  eventType: Extract<MarketplaceEventType, "category_view" | "product_view">;
  listingId?: string;
  categoryId?: string;
  subcategoryId?: string;
}) {
  useEffect(() => {
    const uuid = (value?: string) => value && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
      ? value
      : undefined;
    void fetch("/api/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        eventType,
        listingId: uuid(listingId),
        categoryId: uuid(categoryId),
        subcategoryId: uuid(subcategoryId),
      }),
      keepalive: true,
    }).catch(() => {
      // Analytics is best-effort and must never surface as an application error.
    });
  }, [eventType, listingId, categoryId, subcategoryId]);
  return null;
}
