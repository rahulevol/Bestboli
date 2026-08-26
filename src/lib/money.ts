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

export function parseWholeUnits(value: unknown, maximum = maxBidInr()): number {
  const text = typeof value === "number" ? String(value) : String(value ?? "").trim();
  if (!/^\d+$/.test(text)) throw new Error("Use a whole amount without decimals.");
  const parsed = Number(text);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) throw new Error("Amount must be greater than zero.");
  if (parsed > maximum) throw new Error(`Amount cannot exceed ${maximum.toLocaleString("en-IN")}.`);
  return parsed;
}

export function parseOptionalInrPrice(value: unknown): number | null {
  const text = String(value ?? "").trim().replace(/,/g, "");
  if (!text) return null;
  const match = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) throw new Error("Price must be a valid INR amount with at most two decimal places.");
  const minor = Number(match[1]) * MINOR_UNITS + Number((match[2] || "").padEnd(2, "0") || 0);
  if (!Number.isSafeInteger(minor) || minor < 0) throw new Error("Price is too large.");
  return minor;
}

export function formatMoney(minor: number, options: { compact?: boolean; showDecimals?: boolean } = {}): string {
  return formatCurrency(minor, brand.currency, options);
}

export function formatCurrency(
  minor: number,
  currency = brand.currency,
  options: { compact?: boolean; showDecimals?: boolean; locale?: string } = {},
): string {
  const amount = minorToUnits(minor);
  return new Intl.NumberFormat(options.locale || brand.locale, {
    style: "currency",
    currency: currency.toUpperCase(),
    notation: options.compact ? "compact" : "standard",
    minimumFractionDigits: options.showDecimals ? 2 : 0,
    maximumFractionDigits: options.showDecimals ? 2 : 0,
  }).format(amount);
}

export function minOpeningBidMinor(): number {
  return unitsToMinor(readPositiveWholeEnv("MIN_OPENING_BID_INR", process.env.MIN_OPENING_BID, 100));
}

export function topSpotIncrementMinor(): number {
  return unitsToMinor(readPositiveWholeEnv("TOP_SPOT_INCREMENT_INR", process.env.TOP_SPOT_INCREMENT, 100));
}

export function rankIncrementMinor(): number {
  return unitsToMinor(readPositiveWholeEnv("RANK_INCREMENT_INR", undefined, 10));
}

export function maxBidInr(): number {
  return readPositiveWholeEnv("MAX_BID_INR", process.env.MAX_BID, 1_000_000);
}

export function maxBidMinor(): number {
  return unitsToMinor(maxBidInr());
}

export function formatMinorAsDecimal(minor: number): string {
  if (!Number.isSafeInteger(minor) || minor < 0) throw new Error("Invalid stored amount.");
  return `${Math.floor(minor / MINOR_UNITS)}.${String(minor % MINOR_UNITS).padStart(2, "0")}`;
}

function readPositiveWholeEnv(name: string, legacyValue: string | undefined, fallback: number): number {
  const raw = process.env[name] || legacyValue;
  if (!raw) return fallback;
  if (!/^\d+$/.test(raw)) throw new Error(`${name} must be a positive whole INR amount.`);
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) throw new Error(`${name} must be a positive whole INR amount.`);
  return parsed;
}
