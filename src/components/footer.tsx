import Link from "next/link";
import { AnimatedArrow, LiveIndicator } from "@/components/editorial-ui";
import { brand } from "@/config/brand";
import { FooterVisitorCount } from "@/components/footer-visitor-count";

const footerGroups = [
  { label: "The board", links: [["Discover", "/discover"], ["Categories", "/categories"], ["Leaderboard", "/leaderboard"], ["How It Works", "/rules"]] },
  { label: "Make a move", links: [["Enter the Board", "/submit"], ["Contact", "/support"], ["Report Listing", "/support#report-listing"]] },
  { label: "The fine print", links: [["Terms", "/terms"], ["Privacy", "/privacy"], ["Refunds", "/refunds"]] },
] as const;

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="shell footer-inner">
        <div className="footer-statement" aria-label="Attention moves fast. The board keeps score.">
          <span>Attention</span>
          <span>moves fast.</span>
          <strong>The board</strong>
          <strong>keeps score.</strong>
        </div>
        <div className="footer-grid">
          <div className="footer-brand">
            <strong>{brand.name}</strong>
            <p>An open board for sponsored discovery.</p>
            <FooterVisitorCount />
            <p className="footer-brand__support">Questions? <a href={`mailto:${brand.supportEmail}`}>{brand.supportEmail}</a></p>
          </div>
          <nav aria-label="Footer navigation">
            {footerGroups.map((group) => (
              <div key={group.label}>
                <strong>{group.label}</strong>
                {group.links.map(([label, href]) => <Link href={href} key={href}>{label}<AnimatedArrow /></Link>)}
              </div>
            ))}
          </nav>
        </div>
        <div className="footer-base">
          <span>{brand.name} © {new Date().getFullYear()}</span>
          <LiveIndicator inverse />
          <span>Open sponsored rankings</span>
        </div>
      </div>
    </footer>
  );
}
