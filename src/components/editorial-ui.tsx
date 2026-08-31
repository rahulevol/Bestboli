import type { ElementType, ReactNode } from "react";
import Link from "next/link";

export function SectionLabel({ children, inverse = false }: { children: ReactNode; inverse?: boolean }) {
  return <span className={`section-label${inverse ? " section-label--inverse" : ""}`}>{children}</span>;
}

export function LiveIndicator({ inverse = false, label = "Board live" }: { inverse?: boolean; label?: string }) {
  return (
    <span className={`live-indicator${inverse ? " live-indicator--inverse" : ""}`}>
      <span className="live-indicator__dot" aria-hidden="true" />
      {label}
    </span>
  );
}

export function AnimatedArrow() {
  return <span className="animated-arrow" aria-hidden="true">↗</span>;
}

export function EditorialLink({
  href,
  children,
  variant = "primary",
  className = "",
}: {
  href: string;
  children: ReactNode;
  variant?: "primary" | "text" | "competition";
  className?: string;
}) {
  return (
    <Link className={`editorial-link editorial-link--${variant}${className ? ` ${className}` : ""}`} href={href}>
      <span>{children}</span>
      <AnimatedArrow />
    </Link>
  );
}

export function SplitHeadline({
  lines,
  as: Tag = "h2",
  className = "",
  id,
}: {
  lines: readonly string[];
  as?: ElementType;
  className?: string;
  id?: string;
}) {
  return (
    <Tag className={`split-headline${className ? ` ${className}` : ""}`} id={id}>
      {lines.map((line) => <span key={line}>{line}</span>)}
    </Tag>
  );
}

export function Ticker({ items }: { items: readonly string[] }) {
  const repeated = [...items, ...items];
  return (
    <div className="board-ticker" aria-label={items.join(", ")}>
      <div className="board-ticker__track" aria-hidden="true">
        {repeated.map((item, index) => <span key={`${item}-${index}`}>{item}<b>↗</b></span>)}
      </div>
    </div>
  );
}

export function BoardEmptyState({
  title = ["THIS SPOT", "IS OPEN."],
  copy = "Be the first to claim it.",
}: {
  title?: readonly string[];
  copy?: string;
}) {
  return (
    <div className="board-empty-state">
      <span className="board-empty-state__rank" aria-hidden="true">#—</span>
      <SplitHeadline lines={title} as="h3" />
      <p>{copy}</p>
      <EditorialLink href="/submit" variant="competition">Enter the board</EditorialLink>
    </div>
  );
}
