"use client";

import { useEffect } from "react";

function sessionId() {
  const key = "best-boli-session";
  let value = localStorage.getItem(key);
  if (!value) {
    value = crypto.randomUUID();
    localStorage.setItem(key, value);
  }
  return value;
}

export function PresenceHeartbeat() {
  useEffect(() => {
    const beat = async () => {
      try {
        const response = await fetch("/api/presence", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId: sessionId() }),
        });
        if (!response.ok) return;
        const payload = await response.json() as { visitors?: unknown };
        if (Number.isSafeInteger(payload.visitors) && Number(payload.visitors) >= 0) {
          window.dispatchEvent(new CustomEvent("bestboli:audience", { detail: { visitors: Number(payload.visitors) } }));
        }
      } catch {
        // Presence is best-effort and must never interrupt the visitor experience.
      }
    };
    void beat();
    const timer = window.setInterval(() => { void beat(); }, 45_000);
    return () => window.clearInterval(timer);
  }, []);
  return null;
}
