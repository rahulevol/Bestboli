import Link from "next/link";
import { brand } from "@/config/brand";
import { FooterVisitorCount } from "@/components/footer-visitor-count";

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="shell footer-inner">
        <div className="footer-brand">
          <strong>{brand.name}</strong>
          <p>An open board for sponsored discovery.</p>
          <FooterVisitorCount />
          <p className="footer-brand__support">For queries, reach out to <a href={`mailto:${brand.supportEmail}`}>{brand.supportEmail}</a>.</p>
          <small>Attention moves fast. The board keeps score.</small>
        </div>
        <nav aria-label="Footer navigation">
          <div><strong>Explore</strong><Link href="/discover">Discover</Link><Link href="/categories">Categories</Link><Link href="/#leaderboard-title">Top Rankings</Link><Link href="/rules">How It Works</Link></div>
          <div><strong>Promote</strong><Link href="/submit">Enter the Board</Link></div>
          <div><strong>Support</strong><Link href="/support">Contact</Link><Link href="/support#report-listing">Report Listing</Link></div>
          <div><strong>Legal</strong><Link href="/terms">Terms</Link><Link href="/privacy">Privacy</Link><Link href="/refunds">Refunds</Link></div>
        </nav>
      </div>
    </footer>
  );
}
