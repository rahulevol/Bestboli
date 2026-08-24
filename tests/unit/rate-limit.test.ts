import { afterEach, describe, expect, it, vi } from "vitest";
import { checkRateLimit, enforceRateLimit, requestFingerprint } from "@/lib/rate-limit";

describe("rate-limit identity and production fail-closed behavior", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("keys limits by normalized client address, not attacker-controlled user agent", () => {
    const first = new Request("https://bestboli.example/api", {
      headers: { "x-forwarded-for": "203.0.113.10, 10.0.0.1", "user-agent": "rotated-a" },
    });
    const rotated = new Request("https://bestboli.example/api", {
      headers: { "x-forwarded-for": "203.0.113.10, 10.0.0.1", "user-agent": "rotated-b" },
    });
    const otherAddress = new Request("https://bestboli.example/api", {
      headers: { "x-forwarded-for": "203.0.113.11", "user-agent": "rotated-a" },
    });
    expect(requestFingerprint(first)).toBe(requestFingerprint(rotated));
    expect(requestFingerprint(first)).not.toBe(requestFingerprint(otherAddress));
  });

  it("reports sensitive production actions as unavailable when distributed limits are missing", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
    for (const policy of ["preview", "checkout", "upload", "payment-order", "payment-verify", "payment-status", "admin"] as const) {
      await expect(checkRateLimit(policy, `test-address-${policy}`)).resolves.toMatchObject({ allowed: false, unavailable: true });
    }

    const response = await enforceRateLimit(new Request("https://bestboli.example/api/uploads/product-image"), "upload");
    expect(response?.status).toBe(503);
    await expect(response?.json()).resolves.toEqual({ error: "This action is temporarily unavailable. Please try again shortly." });
  });

  it("keeps checkout starts, order recovery, and payment verification in independent buckets", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
    const fingerprint = `payment-flow-${Date.now()}`;

    for (let attempt = 0; attempt < 6; attempt += 1) {
      await expect(checkRateLimit("checkout", fingerprint)).resolves.toMatchObject({ allowed: true });
    }
    await expect(checkRateLimit("checkout", fingerprint)).resolves.toMatchObject({ allowed: false });
    await expect(checkRateLimit("payment-order", fingerprint)).resolves.toMatchObject({ allowed: true });
    await expect(checkRateLimit("payment-verify", fingerprint)).resolves.toMatchObject({ allowed: true });
  });
});
