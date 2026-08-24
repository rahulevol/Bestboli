export interface SponsoredDisclosureProps {
  className?: string;
  compact?: boolean;
  message?: string;
}

export function SponsoredDisclosure({
  className = "",
  compact = false,
  message,
}: SponsoredDisclosureProps) {
  const disclosure =
    message ||
    (compact
      ? "Verified promotional spend determines rank."
      : "Ranked by verified promotional spend, not by editorial recommendation.");

  return (
    <aside
      className={`sponsored-disclosure${compact ? " sponsored-disclosure--compact" : ""}${className ? ` ${className}` : ""}`}
      aria-label="Sponsored ranking disclosure"
    >
      <strong className="sponsored-disclosure__title">Sponsored ranking</strong>
      <span className="sponsored-disclosure__message">{disclosure}</span>
    </aside>
  );
}
