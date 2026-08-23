import { redisCommand, redisPipeline } from "@/lib/redis";

export async function heartbeatPresence(sessionId: string) {
  const now = Date.now();
  await redisPipeline([
    ["ZADD", "presence:active", now + 90_000, sessionId],
    ["ZREMRANGEBYSCORE", "presence:active", 0, now],
    ["PFADD", "visitors:all", sessionId],
  ]);
}

export async function getAudienceStats() {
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
