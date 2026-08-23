import { createHash } from "node:crypto";
import { redisPipeline } from "@/lib/redis";

type LimitName = "preview" | "checkout" | "payment-status" | "presence" | "click" | "admin";
const policies: Record<LimitName, { limit: number; window: number }> = {
  preview: { limit: 12, window: 60 }, checkout: { limit: 6, window: 60 }, "payment-status": { limit: 60, window: 60 },
  presence: { limit: 20, window: 60 }, click: { limit: 180, window: 60 }, admin: { limit: 30, window: 60 },
};
const localCounters = new Map<string, { count: number; expires: number }>();

export function requestFingerprint(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const agent = request.headers.get("user-agent") || "unknown";
  return createHash("sha256").update(`${forwarded}:${agent}`).digest("hex").slice(0, 24);
}

export async function checkRateLimit(name: LimitName, fingerprint: string): Promise<{ allowed: boolean; remaining: number; retryAfter: number }> {
  const policy = policies[name];
  const bucket = Math.floor(Date.now() / (policy.window * 1000));
  const key = `rl:${name}:${fingerprint}:${bucket}`;
  const pipeline = await redisPipeline([["INCR", key], ["EXPIRE", key, policy.window + 2]]);
  let count: number;
  if (pipeline) count = Number(pipeline[0]?.result || 0);
  else {
    const existing = localCounters.get(key);
    count = existing && existing.expires > Date.now() ? existing.count + 1 : 1;
    localCounters.set(key, { count, expires: Date.now() + policy.window * 1000 });
  }
  return { allowed: count <= policy.limit, remaining: Math.max(0, policy.limit - count), retryAfter: policy.window };
}

export async function enforceRateLimit(request: Request, name: LimitName): Promise<Response | null> {
  const result = await checkRateLimit(name, requestFingerprint(request));
  if (result.allowed) return null;
  return Response.json({ error: "Too many requests. Please try again shortly." }, { status: 429, headers: { "Retry-After": String(result.retryAfter) } });
}
