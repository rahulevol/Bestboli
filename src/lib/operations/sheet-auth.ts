import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

const TOKEN_CONTEXT = "bestboli:listings-export:v2";

export function deriveListingOperationsAccessToken(syncSecret: string, adminSecret: string): string {
  return createHmac("sha256", adminSecret)
    .update(TOKEN_CONTEXT)
    .update("\0")
    .update(syncSecret)
    .digest("hex");
}

export function expectedListingOperationsAccessToken(): string | null {
  const syncSecret = process.env.GOOGLE_SHEETS_SYNC_TOKEN?.trim();
  const adminSecret = process.env.ADMIN_BASIC_PASSWORD?.trim();
  if (!syncSecret || !adminSecret) return null;
  return deriveListingOperationsAccessToken(syncSecret, adminSecret);
}

export function listingOperationsTokenMatches(received: string | null | undefined): boolean {
  const expected = expectedListingOperationsAccessToken();
  const candidate = received?.trim();
  if (!expected || !candidate) return false;

  const expectedBytes = Buffer.from(expected);
  const candidateBytes = Buffer.from(candidate);
  return expectedBytes.length === candidateBytes.length && timingSafeEqual(expectedBytes, candidateBytes);
}
