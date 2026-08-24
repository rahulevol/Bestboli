import "server-only";

import { randomBytes } from "node:crypto";

const REFERENCE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function createPaymentReference(length = 8): string {
  if (!Number.isSafeInteger(length) || length < 6 || length > 20) throw new Error("Invalid payment reference length.");
  const bytes = randomBytes(length);
  let value = "";
  for (let index = 0; index < length; index += 1) value += REFERENCE_ALPHABET[bytes[index] % REFERENCE_ALPHABET.length];
  return `BID-${value}`;
}
