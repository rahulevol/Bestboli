import Link from "next/link";
import { brand } from "@/config/brand";

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="shell footer-inner">
        <div><strong>{brand.name}</strong><p>India-first sponsored discovery. Verified promotional spend decides rank.</p></div>
        <nav aria-label="Footer navigation"><Link href="/about">About</Link><Link href="/rules">How it works</Link><Link href="/terms">Terms</Link><Link href="/privacy">Privacy</Link><Link href="/refunds">Refunds</Link></nav>
      </div>
    </footer>
  );
}
