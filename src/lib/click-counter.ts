import { randomUUID } from "node:crypto";
import { getServiceClient, hasDatabaseConfig } from "@/lib/data/public-repository";
import { redisCommand, redisConfigured, redisPipeline } from "@/lib/redis";

const redisStrategy = () => redisConfigured() && process.env.CLICK_COUNTER_STRATEGY === "redis";

export async function incrementListingClick(listingId: string) {
  if (!hasDatabaseConfig()) return;
  if (redisStrategy()) {
    await redisPipeline([["INCR", `listing:${listingId}:clicks`], ["SADD", "clicks:dirty", listingId]]);
    return;
  }
  const { error } = await getServiceClient().rpc("increment_listing_click", { p_listing_id: listingId });
  if (error) throw new Error(`Click increment failed: ${error.message}`);
}

async function drainCounter(listingId: string) {
  const token = randomUUID();
  const liveKey = `listing:${listingId}:clicks`;
  const pendingKey = `listing:${listingId}:clicks:pending`;
  const tokenKey = `listing:${listingId}:clicks:pending-token`;
  const script = [
    "local pending=redis.call('GET',KEYS[2])",
    "local token=redis.call('GET',KEYS[3])",
    "if pending then return {pending,token} end",
    "local live=redis.call('GET',KEYS[1]) or '0'",
    "if tonumber(live)==0 then return {'0',''} end",
    "redis.call('SET',KEYS[1],'0')",
    "redis.call('SET',KEYS[2],live)",
    "redis.call('SET',KEYS[3],ARGV[1])",
    "return {live,ARGV[1]}",
  ].join(" ");
  const result = await redisCommand<[string, string]>(["EVAL", script, 3, liveKey, pendingKey, tokenKey, token]);
  return { amount: Number(result?.[0] || 0), token: result?.[1] || token, liveKey, pendingKey, tokenKey };
}

export async function flushClickCounters(limit = 100): Promise<number> {
  if (!redisStrategy() || !hasDatabaseConfig()) return 0;
  const ids = (await redisCommand<string[]>(["SMEMBERS", "clicks:dirty"])) || [];
  let flushed = 0;
  for (const listingId of ids.slice(0, limit)) {
    const pending = await drainCounter(listingId);
    if (pending.amount > 0) {
      const { error } = await getServiceClient().rpc("flush_listing_clicks", { p_listing_id: listingId, p_delta: pending.amount, p_flush_token: pending.token });
      if (error) continue;
      flushed += pending.amount;
      await redisPipeline([["DEL", pending.pendingKey, pending.tokenKey], ["SREM", "clicks:dirty", listingId]]);
      const remaining = Number((await redisCommand<string>(["GET", pending.liveKey])) || 0);
      if (remaining > 0) await redisCommand(["SADD", "clicks:dirty", listingId]);
    } else await redisCommand(["SREM", "clicks:dirty", listingId]);
  }
  return flushed;
}
