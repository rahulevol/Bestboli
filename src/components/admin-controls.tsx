"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { Category, ListingStatus, ModerationStatus, Subcategory } from "@/types/domain";

export function AdminControls({ listingId, listingType, status, moderationStatus, verified, categories, subcategories, categoryId, subcategoryId }: {
  listingId: string;
  listingType: string;
  status: ListingStatus;
  moderationStatus: ModerationStatus;
  verified: boolean;
  categories: Category[];
  subcategories: Subcategory[];
  categoryId: string;
  subcategoryId: string | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [selectedCategory, setSelectedCategory] = useState(categoryId);
  const availableSubcategories = useMemo(() => subcategories.filter((entry) => entry.categoryId === selectedCategory), [selectedCategory, subcategories]);

  async function patch(body: Record<string, unknown>) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/listings/${encodeURIComponent(listingId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = await response.json().catch(() => ({})) as { error?: string; message?: string; requiresRefund?: boolean };
      if (!response.ok) throw new Error(payload.error || "The listing could not be updated.");
      setMessage(payload.message || "Saved");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The listing could not be updated.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const nextSubcategory = String(form.get("subcategoryId") || "");
    await patch({
      status: String(form.get("status")),
      moderationStatus: String(form.get("moderationStatus")),
      verified: form.get("verified") === "on",
      categoryId: String(form.get("categoryId")),
      subcategoryId: nextSubcategory || null,
      reason: String(form.get("reason") || ""),
    });
  }

  return (
    <form className="admin-actions admin-listing-controls" onSubmit={submit} aria-busy={busy}>
      <label><span>Public status</span><select name="status" defaultValue={status} disabled={busy}><option value="active">Active</option><option value="suspended">Suspended</option><option value="removed">Removed</option></select></label>
      <label><span>Moderation</span><select name="moderationStatus" defaultValue={moderationStatus} disabled={busy}><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select></label>
      <label><span>Category</span><select name="categoryId" value={selectedCategory} disabled={busy} onChange={(event) => setSelectedCategory(event.target.value)}>{categories.map((item) => <option value={item.id} key={item.id}>{item.name}{item.active ? "" : " (disabled)"}</option>)}</select></label>
      <label><span>Subcategory</span><select name="subcategoryId" defaultValue={subcategoryId || ""} disabled={busy} key={selectedCategory}><option value="">None</option>{availableSubcategories.map((item) => <option value={item.id} key={item.id}>{item.name}{item.active ? "" : " (disabled)"}</option>)}</select></label>
      <label className="admin-listing-controls__verified"><input name="verified" type="checkbox" defaultChecked={verified} disabled={busy} /><span>{listingType === "product" ? "Identity and brand association verified" : "Identity verified"}</span></label>
      <label className="admin-listing-controls__reason"><span>Audit reason</span><input name="reason" minLength={3} maxLength={500} placeholder="Required reason for this change" disabled={busy} required /></label>
      <div className="admin-listing-controls__buttons"><button type="submit" disabled={busy}>{busy ? "Saving…" : "Save moderation"}</button><button type="button" disabled={busy} onClick={() => void patch({ refreshMetadata: true, reason: "Administrator requested a metadata refresh" })}>Refresh metadata</button></div>
      {message ? <span className="admin-listing-controls__message" role={message === "Saved" ? "status" : "alert"}>{message}</span> : null}
    </form>
  );
}
