import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getAdminMutationIdentity } from "@/lib/admin-auth";

const ADMIN_USERNAME = "security-test-admin";
const ADMIN_PASSWORD = "security-test-password";
const ADMIN_ORIGIN = "https://admin.bestboli.test";

function basicAuthorization(username = ADMIN_USERNAME, password = ADMIN_PASSWORD): string {
  return `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`;
}

function mutationRequest(input: {
  origin?: string;
  secFetchSite?: string;
  contentType?: string | null;
  authorization?: string;
  requestUrl?: string;
  host?: string;
  forwardedHost?: string;
  forwardedProtocol?: string;
} = {}): Request {
  const headers = new Headers({
    Authorization: input.authorization || basicAuthorization(),
  });
  if (input.contentType !== null) headers.set("Content-Type", input.contentType || "application/json");
  if (input.origin) headers.set("Origin", input.origin);
  if (input.secFetchSite) headers.set("Sec-Fetch-Site", input.secFetchSite);
  if (input.host) headers.set("Host", input.host);
  if (input.forwardedHost) headers.set("X-Forwarded-Host", input.forwardedHost);
  if (input.forwardedProtocol) headers.set("X-Forwarded-Proto", input.forwardedProtocol);
  return new Request(input.requestUrl || `${ADMIN_ORIGIN}/api/admin/payments/payment-123/refund`, {
    method: "POST",
    headers,
    body: input.contentType === null
      ? new Blob(["{}"])
      : input.contentType === "application/x-www-form-urlencoded"
        ? "decision=approve"
        : "{}",
  });
}

beforeEach(() => {
  vi.stubEnv("ADMIN_BASIC_USERNAME", ADMIN_USERNAME);
  vi.stubEnv("ADMIN_BASIC_PASSWORD", ADMIN_PASSWORD);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("administrator mutation request validation", () => {
  it("rejects an authenticated JSON request with a cross-origin Origin header", () => {
    const request = mutationRequest({
      origin: "https://attacker.example",
      secFetchSite: "same-origin",
    });

    expect(() => getAdminMutationIdentity(request)).toThrow(/cross-origin administrator requests/i);
  });

  it("rejects an authenticated JSON request explicitly marked cross-site by the browser", () => {
    const request = mutationRequest({
      secFetchSite: "cross-site",
    });

    expect(() => getAdminMutationIdentity(request)).toThrow(/cross-site administrator requests/i);
  });

  it.each([
    ["form-encoded", "application/x-www-form-urlencoded"],
    ["plain text", "text/plain"],
    ["missing", null],
  ])("rejects %s mutation content instead of treating it as JSON", (_label, contentType) => {
    const request = mutationRequest({
      contentType,
      origin: ADMIN_ORIGIN,
      secFetchSite: "same-origin",
    });

    expect(() => getAdminMutationIdentity(request)).toThrow(/require a JSON request/i);
  });

  it("accepts same-origin JSON with valid Basic authentication and returns the admin identity", () => {
    const request = mutationRequest({
      contentType: "application/json; charset=utf-8",
      origin: ADMIN_ORIGIN,
      secFetchSite: "same-origin",
    });

    expect(getAdminMutationIdentity(request)).toBe(ADMIN_USERNAME);
  });

  it("allows an authenticated non-browser JSON operator when browser provenance headers are absent", () => {
    expect(getAdminMutationIdentity(mutationRequest())).toBe(ADMIN_USERNAME);
  });

  it("accepts the public forwarded origin when the framework request URL uses an internal host", () => {
    const request = mutationRequest({
      requestUrl: "http://localhost:3000/api/admin/payments/payment-123/refund",
      origin: "https://admin.bestboli.test",
      secFetchSite: "same-origin",
      forwardedHost: "admin.bestboli.test",
      forwardedProtocol: "https",
    });

    expect(getAdminMutationIdentity(request)).toBe(ADMIN_USERNAME);
  });
});
