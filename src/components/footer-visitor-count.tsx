"use client";

import { useEffect, useState } from "react";

function validVisitorCount(value: unknown): number | null {
  return Number.isSafeInteger(value) && Number(value) >= 0 ? Number(value) : null;
}

export function FooterVisitorCount() {
  const [visitors, setVisitors] = useState<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const updateVisitors = (next: unknown) => {
      const count = validVisitorCount(next);
      if (count !== null) setVisitors((current) => current === null ? count : Math.max(current, count));
    };
    const receiveHeartbeat = (event: Event) => {
      updateVisitors((event as CustomEvent<{ visitors?: unknown }>).detail?.visitors);
    };

    window.addEventListener("bestboli:audience", receiveHeartbeat);
    void fetch("/api/presence", { signal: controller.signal })
      .then(async (response) => response.ok ? response.json() as Promise<{ visitors?: unknown }> : null)
      .then((payload) => updateVisitors(payload?.visitors))
      .catch(() => undefined);

    return () => {
      controller.abort();
      window.removeEventListener("bestboli:audience", receiveHeartbeat);
    };
  }, []);

  return (
    <p className="footer-brand__visitors" aria-live="polite" title="Approximate unique browser sessions">
      {visitors === null
        ? "Loading total visitors…"
        : <><strong>{visitors.toLocaleString("en-IN")}</strong> people visited this website since its launch.</>}
    </p>
  );
}
