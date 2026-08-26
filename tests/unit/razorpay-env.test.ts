import { afterEach, describe, expect, it, vi } from "vitest";
import { getRazorpayServerConfig, isProductionPaymentDeployment } from "@/lib/payments/env";
import { getPaymentById } from "@/lib/payments/store";

function liveCredentials() {
  vi.stubEnv("RAZORPAY_MODE", "live");
  vi.stubEnv("RAZORPAY_KEY_ID", "rzp_live_server_key");
  vi.stubEnv("NEXT_PUBLIC_RAZORPAY_KEY_ID", "rzp_live_server_key");
  vi.stubEnv("RAZORPAY_KEY_SECRET", "live-secret");
  vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", "webhook-secret");
}

describe("Razorpay server environment", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("fails closed when actual production has no explicit mode", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_live_server_key");
    vi.stubEnv("NEXT_PUBLIC_RAZORPAY_KEY_ID", "rzp_live_server_key");
    vi.stubEnv("RAZORPAY_KEY_SECRET", "live-secret");
    expect(() => getRazorpayServerConfig()).toThrow(/RAZORPAY_MODE/);
  });

  it("rejects test credentials on actual production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("RAZORPAY_MODE", "test");
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_server_key");
    vi.stubEnv("NEXT_PUBLIC_RAZORPAY_KEY_ID", "rzp_test_server_key");
    vi.stubEnv("RAZORPAY_KEY_SECRET", "test-secret");
    expect(() => getRazorpayServerConfig()).toThrow(/test mode is disabled/i);
  });

  it("rejects public and server key mismatches", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL_ENV", "production");
    liveCredentials();
    vi.stubEnv("NEXT_PUBLIC_RAZORPAY_KEY_ID", "rzp_live_different_key");
    expect(() => getRazorpayServerConfig()).toThrow(/must match/);
  });

  it("accepts test mode on a Vercel preview even though Next uses NODE_ENV=production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("RAZORPAY_MODE", "test");
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_preview_key");
    vi.stubEnv("NEXT_PUBLIC_RAZORPAY_KEY_ID", "rzp_test_preview_key");
    vi.stubEnv("RAZORPAY_KEY_SECRET", "test-secret");
    expect(isProductionPaymentDeployment()).toBe(false);
    expect(getRazorpayServerConfig()).toMatchObject({ mode: "test", isTest: true, publicKeyId: "rzp_test_preview_key" });
  });

  it("rejects live Razorpay credentials on a Vercel preview", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL_ENV", "preview");
    liveCredentials();
    expect(() => getRazorpayServerConfig()).toThrow(/live mode is disabled outside/i);
  });

  it("treats a Render service as production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("RENDER", "true");
    liveCredentials();
    expect(isProductionPaymentDeployment()).toBe(true);
    expect(getRazorpayServerConfig({ requireWebhookSecret: true })).toMatchObject({ mode: "live", isTest: false });
  });

  it("requires a durable database for Razorpay even outside production", async () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("PAYMENT_PROVIDER", "razorpay");
    vi.stubEnv("SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    await expect(getPaymentById("payment-test-id")).rejects.toThrow(/durable database/i);
  });

  it("accepts matching live credentials on actual production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL_ENV", "production");
    liveCredentials();
    expect(getRazorpayServerConfig({ requireWebhookSecret: true })).toMatchObject({ mode: "live", isTest: false });
  });
});
