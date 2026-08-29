import { redisCommand, redisPipeline } from "@/lib/redis";

export interface AudienceStats {
  online: number;
  visitors: number;
  configured: boolean;
}

export async function heartbeatPresence(sessionId: string): Promise<AudienceStats> {
  const now = Date.now();
  const results = await redisPipeline([
    ["ZADD", "presence:active", now + 90_000, sessionId],
    ["ZREMRANGEBYSCORE", "presence:active", 0, now],
    ["PFADD", "visitors:all", sessionId],
    ["ZCARD", "presence:active"],
    ["PFCOUNT", "visitors:all"],
  ]);
  return {
    online: Number(results?.[3]?.result || 0),
    visitors: Number(results?.[4]?.result || 0),
    configured: Boolean(results),
  };
}

export async function getAudienceStats(): Promise<AudienceStats> {
  try {
    await redisCommand(["ZREMRANGEBYSCORE", "presence:active", 0, Date.now()]);
    const [online, visitors] = await Promise.all([
      redisCommand<number>(["ZCARD", "presence:active"]),
      redisCommand<number>(["PFCOUNT", "visitors:all"]),
    ]);
    return { online: Number(online || 0), visitors: Number(visitors || 0), configured: online !== null || visitors !== null };
  } catch {
    return { online: 0, visitors: 0, configured: false };
  }
}
