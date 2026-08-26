import type { Metadata } from "next";
import Link from "next/link";
import { brand } from "@/config/brand";

export const metadata: Metadata = {
  title: "Support and contact",
  description: "Get help with a Best Boli listing, sponsored move, report or refund enquiry.",
  alternates: { canonical: "/support" },
};

const subjects = ["Listing help", "Payment help", "Report a listing", "Refund enquiry", "Partnership", "Technical issue"];

export default function SupportPage() {
  const socialName = brand.socialHandle.replace(/^@/, "");
  return (
    <article className="shell prose-page support-page">
      <span className="eyebrow">Support</span>
      <h1>How can we help?</h1>
      <p>Choose the subject that fits. Include the listing URL or payment reference when it is safe to do so—never send card, bank or password details.</p>
      <div className="support-subjects" aria-label="Support subjects">{subjects.map((subject) => <span key={subject}>{subject}</span>)}</div>
      <h2>Contact Best Boli</h2>
      {brand.supportEmail ? <p><a className="primary-link" href={`mailto:${brand.supportEmail}`}>Email {brand.supportEmail}</a></p> : null}
      {socialName ? <p><a className={brand.supportEmail ? "secondary-button" : "primary-link"} href={`https://x.com/${encodeURIComponent(socialName)}`} target="_blank" rel="noopener noreferrer">Message {brand.socialHandle} on X ↗</a></p> : null}
      {!brand.supportEmail ? <p className="support-operator-note">Email support is not yet configured. The site operator can enable it with <code>NEXT_PUBLIC_SUPPORT_EMAIL</code>; until then, use the public account above.</p> : null}
      <h2 id="report-listing">Report a listing</h2>
      <p>Open the listing&apos;s detail page and use <strong>Report listing</strong>. Reports enter moderation review and do not automatically remove a listing.</p>
      <Link href="/discover">Find the listing →</Link>
    </article>
  );
}
