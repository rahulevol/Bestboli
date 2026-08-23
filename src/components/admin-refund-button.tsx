"use client";

import { useState } from "react";

export function AdminRefundButton({ paymentId, disabled }: { paymentId: string; disabled: boolean }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function refund() {
    if (!window.confirm("Issue a full provider refund? Rank changes only after the verified refund webhook.")) return;
    setBusy(true);
    const response = await fetch(`/api/admin/payments/${paymentId}/refund`, { method: "POST" });
    const payload = await response.json(); setMessage(response.ok ? "Requested" : payload.error || "Failed"); setBusy(false);
  }
  return <span className="refund-control"><button disabled={disabled || busy} onClick={refund}>{busy ? "Requesting…" : "Refund"}</button>{message && <small>{message}</small>}</span>;
}
