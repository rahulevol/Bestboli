import { brand } from "@/config/brand";

export const MINOR_UNITS = 100;

export function unitsToMinor(units: number): number {
  if (!Number.isSafeInteger(units) || units < 0) throw new Error("Amount must be a non-negative whole number.");
  const minor = units * MINOR_UNITS;
  if (!Number.isSafeInteger(minor)) throw new Error("Amount is too large.");
  return minor;
}

export function minorToUnits(minor: number): number {
  if (!Number.isSafeInteger(minor)) throw new Error("Invalid stored amount.");
  return minor / MINOR_UNITS;
}

export function parseWholeUnits(value: unknown, maximum = Number(process.env.MAX_BID || 1_000_000)): number {
  const text = typeof value === "number" ? String(value) : String(value ?? "").trim();
  if (!/^\d+$/.test(text)) throw new Error("Use a whole amount without decimals.");
  const parsed = Number(text);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) throw new Error("Amount must be greater than zero.");
  if (parsed > maximum) throw new Error(`Amount cannot exceed ${maximum.toLocaleString("en-IN")}.`);
  return parsed;
}

export function formatMoney(minor: number, options: { compact?: boolean; showDecimals?: boolean } = {}): string {
  const amount = minorToUnits(minor);
  return new Intl.NumberFormat(brand.locale, {
    style: "currency",
    currency: brand.currency,
    notation: options.compact ? "compact" : "standard",
    minimumFractionDigits: options.showDecimals ? 2 : 0,
    maximumFractionDigits: options.showDecimals ? 2 : 0,
  }).format(amount);
}

export function minOpeningBidMinor(): number {
  return unitsToMinor(Number(process.env.MIN_OPENING_BID || 5));
}

export function topSpotIncrementMinor(): number {
  return unitsToMinor(Number(process.env.TOP_SPOT_INCREMENT || 5));
}
