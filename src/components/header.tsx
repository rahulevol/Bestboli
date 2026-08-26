import Link from "next/link";
import { brand } from "@/config/brand";

export function Header() {
  return (
    <header className="site-header">
      <div className="shell header-inner">
        <Link href="/" className="wordmark" aria-label={`${brand.name} home`}>
          <span className="wordmark-mark" aria-hidden="true">B</span>
          <span>{brand.name}</span>
        </Link>
        <nav className="desktop-nav" aria-label="Main navigation">
          <Link href="/discover">Discover</Link>
          <Link href="/categories">Categories</Link>
          <Link href="/#leaderboard-title">Leaderboard</Link>
          <Link href="/rules">How It Works</Link>
          <Link href="/submit" className="nav-submit">Enter the Board <span aria-hidden="true">↗</span></Link>
        </nav>
        <details className="mobile-menu">
          <summary aria-label="Open navigation">Menu</summary>
          <nav aria-label="Mobile navigation">
            <Link href="/discover">Discover</Link><Link href="/categories">Categories</Link><Link href="/#leaderboard-title">Leaderboard</Link><Link href="/rules">How It Works</Link><Link className="nav-submit" href="/submit">Enter the Board ↗</Link>
          </nav>
        </details>
      </div>
    </header>
  );
}
