export interface VerifiedBadgeProps {
  verified?: boolean;
  className?: string;
  label?: string;
}

export function VerifiedBadge({
  verified = true,
  className = "",
  label = "Verified",
}: VerifiedBadgeProps) {
  if (!verified) return null;

  return (
    <span
      className={`verified-badge${className ? ` ${className}` : ""}`}
      aria-label={`${label}. Identity verification is separate from sponsored ranking.`}
    >
      <span className="verified-badge__label" aria-hidden="true">
        {label}
      </span>
    </span>
  );
}
