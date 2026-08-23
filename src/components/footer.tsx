import Link from "next/link";
import { brand } from "@/config/brand";

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="shell footer-inner">
        <div><strong>{brand.name}</strong><p>Transparent paid placement. Every position has a public price.</p></div>
        <nav aria-label="Legal navigation"><Link href="/terms">Terms</Link><Link href="/privacy">Privacy</Link><Link href="/refunds">Refunds</Link></nav>
      </div>
    </footer>
  );
}
