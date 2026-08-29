import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  redisCommand: vi.fn(),
  redisPipeline: vi.fn(),
}));

vi.mock("@/lib/redis", () => mocks);

import { getAudienceStats, heartbeatPresence } from "@/lib/analytics";

describe("audience analytics", () => {
  beforeEach(() => vi.clearAllMocks());

  it("records one anonymous session and returns the aggregate visitor count in one pipeline", async () => {
    mocks.redisPipeline.mockResolvedValue([
      { result: 1 }, { result: 0 }, { result: 1 }, { result: 3 }, { result: 42 },
    ]);

    await expect(heartbeatPresence("80ff9224-0ff8-4d56-9ba9-b9659276eff7")).resolves.toEqual({
      online: 3,
      visitors: 42,
      configured: true,
    });
    expect(mocks.redisPipeline).toHaveBeenCalledWith(expect.arrayContaining([
      ["PFADD", "visitors:all", "80ff9224-0ff8-4d56-9ba9-b9659276eff7"],
      ["PFCOUNT", "visitors:all"],
    ]));
  });

  it("returns a safe unavailable state when Redis is not configured", async () => {
    mocks.redisPipeline.mockResolvedValue(null);
    await expect(heartbeatPresence("80ff9224-0ff8-4d56-9ba9-b9659276eff7")).resolves.toEqual({
      online: 0,
      visitors: 0,
      configured: false,
    });
  });

  it("reads the existing all-time HyperLogLog without exposing session identifiers", async () => {
    mocks.redisCommand
      .mockResolvedValueOnce(0)
      .mockResolvedValueOnce(4)
      .mockResolvedValueOnce(57);

    await expect(getAudienceStats()).resolves.toEqual({ online: 4, visitors: 57, configured: true });
  });
});
