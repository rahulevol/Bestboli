"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatedArrow, LiveIndicator } from "@/components/editorial-ui";
import { brand } from "@/config/brand";

const navigation = [
  ["Discover", "/discover"],
  ["Categories", "/categories"],
  ["Leaderboard", "/leaderboard"],
  ["How It Works", "/rules"],
] as const;

export function Header() {
  const [compact, setCompact] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const menuPanelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const updateHeader = () => setCompact(window.scrollY > 42);
    updateHeader();
    window.addEventListener("scroll", updateHeader, { passive: true });
    return () => window.removeEventListener("scroll", updateHeader);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const previousOverflow = document.body.style.overflow;
    const focusable = Array.from(menuPanelRef.current?.querySelectorAll<HTMLElement>("a[href], button:not([disabled])") || []);
    focusable[0]?.focus();
    const handleMenuKeys = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
      if (event.key !== "Tab" || !focusable.length) return;
      const first = focusable[0];
      const last = focusable.at(-1)!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleMenuKeys);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleMenuKeys);
    };
  }, [menuOpen]);

  return (
    <>
      <div className="scroll-progress" aria-hidden="true" />
      <header className={`site-header${compact ? " site-header--compact" : ""}${menuOpen ? " site-header--menu-open" : ""}`}>
        <div className="shell header-inner">
          <Link href="/" className="wordmark" aria-label={`${brand.name} home`} onClick={() => setMenuOpen(false)}>
            <span className="wordmark__name">{brand.name}</span>
            <LiveIndicator />
          </Link>
          <nav className="desktop-nav" aria-label="Main navigation">
            {navigation.map(([label, href]) => <Link key={href} href={href}>{label}</Link>)}
          </nav>
          <Link href="/submit" className="nav-submit">
            <span>Enter the board</span>
            <AnimatedArrow />
          </Link>
          <button
            ref={menuButtonRef}
            className="mobile-menu-toggle"
            type="button"
            aria-expanded={menuOpen}
            aria-controls="mobile-navigation"
            aria-label={menuOpen ? "Close navigation" : "Open navigation"}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <span>{menuOpen ? "Close" : "Menu"}</span>
            <i aria-hidden="true" />
          </button>
        </div>
        <div ref={menuPanelRef} className={`mobile-menu-panel${menuOpen ? " is-open" : ""}`} id="mobile-navigation" role="dialog" aria-modal={menuOpen || undefined} aria-label="Site navigation" aria-hidden={!menuOpen}>
          <nav aria-label="Mobile navigation">
            {navigation.map(([label, href], index) => (
              <Link key={href} href={href} onClick={() => setMenuOpen(false)}>
                <small>0{index + 1}</small><span>{label}</span><AnimatedArrow />
              </Link>
            ))}
            <Link className="mobile-menu-panel__submit" href="/submit" onClick={() => setMenuOpen(false)}>
              <small>05</small><span>Enter the board</span><AnimatedArrow />
            </Link>
          </nav>
          <div className="mobile-menu-panel__status"><LiveIndicator inverse /><span>Attention moves fast.</span></div>
        </div>
      </header>
    </>
  );
}
