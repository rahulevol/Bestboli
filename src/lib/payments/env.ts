import "server-only";

export type RazorpayMode = "test" | "live";

export interface RazorpayServerConfig {
  mode: RazorpayMode;
  keyId: string;
  keySecret: string;
  publicKeyId: string;
  webhookSecret: string;
  isTest: boolean;
}

export function isProductionPaymentDeployment(): boolean {
  const vercelEnvironment = process.env.VERCEL_ENV?.trim().toLowerCase();
  if (vercelEnvironment) return vercelEnvironment === "production";
  if (process.env.RENDER === "true") return true;
  return process.env.NODE_ENV === "production";
}

function serverOnly() {
  if (typeof window !== "undefined") throw new Error("Payment credentials are server-only.");
}

function nonEmpty(name: string, value: string | undefined, required: boolean): string {
  if (value && value.trim()) return value.trim();
  if (required) throw new Error(`${name} is required.`);
  return "";
}

function inferMode(keyId: string): RazorpayMode {
  if (keyId.startsWith("rzp_live_")) return "live";
  return "test";
}

export function getRazorpayServerConfig(options: {
  requireApiSecret?: boolean;
  requireWebhookSecret?: boolean;
} = {}): RazorpayServerConfig {
  serverOnly();
  const production = isProductionPaymentDeployment();
  const keyId = nonEmpty("RAZORPAY_KEY_ID", process.env.RAZORPAY_KEY_ID, true);
  const configuredMode = process.env.RAZORPAY_MODE?.trim().toLowerCase();
  if (configuredMode && configuredMode !== "test" && configuredMode !== "live") {
    throw new Error("RAZORPAY_MODE must be either test or live.");
  }
  if (production && !configuredMode) throw new Error("RAZORPAY_MODE must be set explicitly in production.");
  const mode = (configuredMode || inferMode(keyId)) as RazorpayMode;
  const expectedPrefix = mode === "live" ? "rzp_live_" : "rzp_test_";
  if (!keyId.startsWith(expectedPrefix)) throw new Error(`RAZORPAY_KEY_ID does not match RAZORPAY_MODE=${mode}.`);
  if (production && mode !== "live") throw new Error("Razorpay test mode is disabled in production.");
  if (!production && mode === "live") throw new Error("Razorpay live mode is disabled outside the production deployment.");

  const configuredPublicKey = nonEmpty("NEXT_PUBLIC_RAZORPAY_KEY_ID", process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID, production);
  const publicKeyId = configuredPublicKey || keyId;
  if (publicKeyId !== keyId) throw new Error("NEXT_PUBLIC_RAZORPAY_KEY_ID must match RAZORPAY_KEY_ID.");

  return {
    mode,
    keyId,
    publicKeyId,
    keySecret: nonEmpty("RAZORPAY_KEY_SECRET", process.env.RAZORPAY_KEY_SECRET, options.requireApiSecret !== false),
    webhookSecret: nonEmpty("RAZORPAY_WEBHOOK_SECRET", process.env.RAZORPAY_WEBHOOK_SECRET, options.requireWebhookSecret === true),
    isTest: mode === "test",
  };
}

export function getRazorpayPublicConfig(): Pick<RazorpayServerConfig, "keyId" | "publicKeyId" | "mode" | "isTest"> {
  const config = getRazorpayServerConfig({ requireApiSecret: false });
  return { keyId: config.keyId, publicKeyId: config.publicKeyId, mode: config.mode, isTest: config.isTest };
}

export function getRazorpayWebhookSecret(): string {
  serverOnly();
  return nonEmpty("RAZORPAY_WEBHOOK_SECRET", process.env.RAZORPAY_WEBHOOK_SECRET, true);
}
