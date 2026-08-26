import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { redisConfigured, redisPipeline } from "@/lib/redis";

type LimitName = "preview" | "checkout" | "upload" | "payment-order" | "payment-verify" | "payment-status" | "presence" | "click" | "report" | "admin";
type RateLimitPolicy = { limit: number; window: number; distributedInProduction?: boolean };
const policies: Record<LimitName, RateLimitPolicy> = {
  preview: { limit: 12, window: 60, distributedInProduction: true },
  checkout: { limit: 6, window: 60, distributedInProduction: true },
  upload: { limit: 10, window: 3_600, distributedInProduction: true },
  "payment-order": { limit: 6, window: 60, distributedInProduction: true },
  "payment-verify": { limit: 12, window: 60, distributedInProduction: true },
  "payment-status": { limit: 60, window: 60, distributedInProduction: true },
  presence: { limit: 20, window: 60 },
  click: { limit: 180, window: 60 },
  report: { limit: 5, window: 3_600, distributedInProduction: true },
  admin: { limit: 30, window: 60, distributedInProduction: true },
};
const localCounters = new Map<string, { count: number; expires: number }>();

type RateLimitResult = { allowed: boolean; remaining: number; retryAfter: number; unavailable?: boolean };

export function requestFingerprint(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const raw = request.headers.get("x-real-ip")?.trim() || forwarded || "unknown";
  const bracketed = /^\[([^\]]+)](?::\d+)?$/.exec(raw)?.[1];
  const withoutIpv4Port = /^([^:]+):\d+$/.exec(raw)?.[1];
  const address = [raw, bracketed, withoutIpv4Port].find((candidate) => candidate && isIP(candidate)) || "unknown";
  return createHash("sha256").update(`ip:${address}`).digest("hex").slice(0, 24);
}

export async function checkRateLimit(name: LimitName, fingerprint: string): Promise<RateLimitResult> {
  const policy = policies[name];
  if (policy.distributedInProduction && process.env.NODE_ENV === "production" && !redisConfigured()) {
    return { allowed: false, remaining: 0, retryAfter: policy.window, unavailable: true };
  }
  const bucket = Math.floor(Date.now() / (policy.window * 1000));
  const key = `rl:${name}:${fingerprint}:${bucket}`;
  const pipeline = await redisPipeline([["INCR", key], ["EXPIRE", key, policy.window + 2]]);
  let count: number;
  if (pipeline) count = Number(pipeline[0]?.result || 0);
  else {
    if (localCounters.size >= 5_000) {
      const now = Date.now();
      for (const [counterKey, counter] of localCounters) {
        if (counter.expires <= now) localCounters.delete(counterKey);
      }
    }
    const existing = localCounters.get(key);
    if (!existing && localCounters.size >= 5_000) {
      return { allowed: false, remaining: 0, retryAfter: policy.window };
    }
    count = existing && existing.expires > Date.now() ? existing.count + 1 : 1;
    localCounters.set(key, { count, expires: Date.now() + policy.window * 1000 });
  }
  return { allowed: count <= policy.limit, remaining: Math.max(0, policy.limit - count), retryAfter: policy.window };
}

export async function enforceRateLimit(request: Request, name: LimitName): Promise<Response | null> {
  const result = await checkRateLimit(name, requestFingerprint(request));
  if (result.allowed) return null;
  if (result.unavailable) {
    return Response.json(
      { error: "This action is temporarily unavailable. Please try again shortly." },
      { status: 503, headers: { "Retry-After": String(result.retryAfter) } },
    );
  }
  return Response.json({ error: "Too many requests. Please try again shortly." }, { status: 429, headers: { "Retry-After": String(result.retryAfter) } });
}
