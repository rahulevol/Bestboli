"use client";

import { useState } from "react";

export function AdminRefundButton({ paymentId, provider, disabled }: { paymentId: string; provider: string; disabled: boolean }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function refund() {
    const providerName = provider === "test" ? "the test provider" : "Razorpay";
    if (!window.confirm(`Issue a full refund through ${providerName}? Rank changes only after the server verifies the refund webhook.`)) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/payments/${encodeURIComponent(paymentId)}/refund`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const payload = await response.json().catch(() => ({})) as { error?: string };
      setMessage(response.ok
        ? "Refund requested. Waiting for verified provider confirmation."
        : payload.error || "The refund request failed.");
    } catch {
      setMessage("The refund request could not reach the server.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="refund-control">
      <button type="button" disabled={disabled || busy} onClick={refund}>{busy ? "Requesting…" : "Issue refund"}</button>
      {message ? <small role="status">{message}</small> : null}
    </span>
  );
}
