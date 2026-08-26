"use client";

import { FormEvent, useState } from "react";

const reasons = [
  ["misleading_content", "Misleading content"],
  ["broken_destination", "Broken destination"],
  ["impersonation", "Impersonation"],
  ["copyright_ip", "Copyright/IP concern"],
  ["prohibited_product", "Prohibited product"],
  ["spam", "Spam"],
  ["other", "Other"],
] as const;

export function ReportListing({ listingId, listingName }: { listingId: string; listingName: string }) {
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    setState("sending");
    setMessage("");
    const form = new FormData(formElement);
    try {
      const response = await fetch(`/api/listings/${encodeURIComponent(listingId)}/reports`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reason: form.get("reason"),
          details: form.get("details"),
          email: form.get("email"),
        }),
      });
      const body = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(body.error || "We could not submit this report.");
      setState("sent");
      setMessage("Report received. Our moderation team will review it.");
      formElement.reset();
    } catch (error) {
      setState("error");
      setMessage(error instanceof Error ? error.message : "We could not submit this report.");
    }
  }

  return (
    <details className="report-listing">
      <summary>Report listing</summary>
      <form onSubmit={submit} aria-label={`Report ${listingName}`}>
        <label>
          <span>Reason</span>
          <select name="reason" required defaultValue="">
            <option value="" disabled>Choose a reason</option>
            {reasons.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label>
          <span>Details <small>(optional)</small></span>
          <textarea name="details" maxLength={2000} rows={3} placeholder="Tell us what we should review." />
        </label>
        <label>
          <span>Email <small>(optional)</small></span>
          <input name="email" type="email" autoComplete="email" maxLength={320} placeholder="For follow-up only" />
        </label>
        <button type="submit" disabled={state === "sending"}>{state === "sending" ? "Sending…" : "Send report"}</button>
        {message ? <p className={`report-listing__message report-listing__message--${state}`} role="status">{message}</p> : null}
      </form>
    </details>
  );
}
