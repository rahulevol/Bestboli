"use client";

import { useEffect, useState } from "react";

function validVisitorCount(value: unknown): number | null {
  return Number.isSafeInteger(value) && Number(value) >= 0 ? Number(value) : null;
}

export function FooterVisitorCount() {
  const [visitors, setVisitors] = useState<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let fallbackTimer: number | null = null;
    const updateVisitors = (next: unknown) => {
      const count = validVisitorCount(next);
      if (count !== null) setVisitors((current) => current === null ? count : Math.max(current, count));
    };
    const receiveHeartbeat = (event: Event) => {
      if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
      updateVisitors((event as CustomEvent<{ visitors?: unknown }>).detail?.visitors);
    };

    window.addEventListener("bestboli:audience", receiveHeartbeat);
    fallbackTimer = window.setTimeout(() => {
      void fetch("/api/presence", { signal: controller.signal })
        .then(async (response) => response.ok ? response.json() as Promise<{ visitors?: unknown }> : null)
        .then((payload) => updateVisitors(payload?.visitors))
        .catch(() => undefined);
    }, 1_500);

    return () => {
      if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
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
