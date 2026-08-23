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
    const beat = () => fetch("/api/presence", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sessionId: sessionId() }) }).catch(() => undefined);
    beat();
    const timer = window.setInterval(beat, 45_000);
    return () => window.clearInterval(timer);
  }, []);
  return null;
}
