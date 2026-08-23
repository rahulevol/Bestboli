"use client";

import { useState } from "react";

export function AdminControls({ listingId, status, categories, categoryId }: { listingId: string; status: string; categories: Array<{ id: string; name: string }>; categoryId: string }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function update(nextStatus: string) {
    setBusy(true); setMessage("");
    const reason = window.prompt(`Reason for changing this listing to ${nextStatus}:`);
    if (!reason) { setBusy(false); return; }
    const response = await fetch(`/api/admin/listings/${listingId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: nextStatus, reason }) });
    const payload = await response.json();
    setMessage(response.ok ? "Saved" : payload.error || "Failed"); setBusy(false);
    if (response.ok) window.location.reload();
  }
  async function patch(body: Record<string, unknown>) {
    setBusy(true); setMessage("");
    const response = await fetch(`/api/admin/listings/${listingId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, reason: String(body.reason || "Administrator action") }) });
    const payload = await response.json(); setMessage(response.ok ? "Saved" : payload.error || "Failed"); setBusy(false); if (response.ok) window.location.reload();
  }
  return <div className="admin-actions"><select defaultValue={categoryId} disabled={busy} onChange={(event) => patch({ categoryId: event.target.value, reason: "Category corrected by administrator" })}>{categories.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select><button disabled={busy} onClick={() => patch({ refreshMetadata: true, reason: "Metadata refreshed by administrator" })}>Refresh metadata</button><button disabled={busy || status === "suspended"} onClick={() => update("suspended")}>Suspend</button><button disabled={busy || status === "removed"} onClick={() => update("removed")}>Remove</button><button disabled={busy || status === "active"} onClick={() => update("active")}>Restore</button>{message && <span>{message}</span>}</div>;
}
