const redisConfigured = () => Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);

export async function redisCommand<T = unknown>(command: Array<string | number>): Promise<T | null> {
  if (!redisConfigured()) return null;
  const response = await fetch(process.env.UPSTASH_REDIS_REST_URL!, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(command),
    cache: "no-store",
    signal: AbortSignal.timeout(2_500),
  });
  if (!response.ok) throw new Error(`Redis command failed (${response.status}).`);
  const payload = (await response.json()) as { result: T };
  return payload.result;
}

export async function redisPipeline(commands: Array<Array<string | number>>): Promise<Array<{ result: unknown }> | null> {
  if (!redisConfigured()) return null;
  const response = await fetch(`${process.env.UPSTASH_REDIS_REST_URL}/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(commands),
    cache: "no-store",
    signal: AbortSignal.timeout(2_500),
  });
  if (!response.ok) throw new Error(`Redis pipeline failed (${response.status}).`);
  return (await response.json()) as Array<{ result: unknown }>;
}

export { redisConfigured };
