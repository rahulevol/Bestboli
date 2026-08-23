"use client";

import { useState } from "react";

export function ShareButton({ title, url }: { title: string; url?: string }) {
  const [copied, setCopied] = useState(false);
  async function share() {
    const shareUrl = url ? new URL(url, location.origin).toString() : location.href;
    if (navigator.share) await navigator.share({ title, url: shareUrl });
    else { await navigator.clipboard.writeText(shareUrl); setCopied(true); window.setTimeout(() => setCopied(false), 1_500); }
  }
  return <button className="secondary-button" type="button" onClick={share}>{copied ? "Copied" : "Share"}</button>;
}
