import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  client: { rpc: vi.fn(), from: vi.fn(), storage: { from: vi.fn() } },
  bucket: {
    getPublicUrl: vi.fn(),
    move: vi.fn(),
    list: vi.fn(),
    remove: vi.fn(),
  },
  productMaybeSingle: vi.fn(),
  queueLimit: vi.fn(),
  dequeueIn: vi.fn(),
}));

vi.mock("@/lib/data/public-repository", () => ({
  getServiceClient: () => mocks.client,
  hasDatabaseConfig: () => true,
}));

import { finalizeProductImageClaim, purgeUnclaimedProductImages } from "@/lib/storage";

function selfReturningQuery(methods: Record<string, ReturnType<typeof vi.fn>>) {
  const query: Record<string, unknown> = {};
  for (const [name, fn] of Object.entries(methods)) query[name] = fn.mockReturnValue(query);
  return query;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.bucket.getPublicUrl.mockImplementation((path: string) => ({ data: { publicUrl: `https://storage.example/${path}` } }));
  mocks.bucket.move.mockResolvedValue({ error: null });
  mocks.bucket.list.mockResolvedValue({ data: [], error: null });
  mocks.bucket.remove.mockResolvedValue({ error: null });
  mocks.client.storage.from.mockReturnValue(mocks.bucket);

  const productQuery = selfReturningQuery({ select: vi.fn(), eq: vi.fn() }) as Record<string, unknown>;
  productQuery.maybeSingle = mocks.productMaybeSingle;
  const queueRead = selfReturningQuery({ select: vi.fn(), eq: vi.fn(), order: vi.fn() }) as Record<string, unknown>;
  queueRead.limit = mocks.queueLimit;
  const queueDelete = { in: mocks.dequeueIn };
  (queueRead as { delete?: () => unknown }).delete = () => queueDelete;
  mocks.client.from.mockImplementation((table: string) => table === "products" ? productQuery : queueRead);
});

describe("product image lifecycle", () => {
  const claim = {
    originalPath: "products/unassigned/11111111-1111-4111-8111-111111111111.png",
    claimPath: "products/claims/11111111-1111-4111-8111-111111111111.png",
    claimUrl: "https://storage.example/products/claims/11111111-1111-4111-8111-111111111111.png",
  };

  it("does not roll an object back when a committed finalize response and reconciliation read are both lost", async () => {
    mocks.client.rpc.mockResolvedValue({ data: null, error: { message: "response lost" } });
    mocks.productMaybeSingle.mockResolvedValue({ data: null, error: { message: "read unavailable" } });

    await expect(finalizeProductImageClaim(
      claim,
      "22222222-2222-4222-8222-222222222222",
      "33333333-3333-4333-8333-333333333333",
    )).rejects.toThrow(/could not be confirmed/i);

    expect(mocks.client.rpc).toHaveBeenCalledTimes(3);
    expect(mocks.bucket.move).toHaveBeenCalledTimes(1);
  });

  it("retries the idempotent finalize RPC after a lost response", async () => {
    mocks.client.rpc
      .mockResolvedValueOnce({ data: null, error: { message: "response lost" } })
      .mockResolvedValueOnce({ data: { duplicate: true }, error: null });

    await expect(finalizeProductImageClaim(
      claim,
      "22222222-2222-4222-8222-222222222222",
      "33333333-3333-4333-8333-333333333333",
    )).resolves.toMatchObject({ path: expect.stringContaining("products/22222222-") });
    expect(mocks.client.rpc).toHaveBeenCalledTimes(2);
    expect(mocks.bucket.move).toHaveBeenCalledTimes(1);
  });

  it("drains a large deletion queue in URI-safe bounded chunks", async () => {
    const queued = Array.from({ length: 120 }, (_, index) => ({
      path: `products/claims/${String(index).padStart(8, "0")}-1111-4111-8111-111111111111.png`,
    }));
    mocks.client.rpc.mockResolvedValue({ data: 0, error: null });
    mocks.queueLimit.mockResolvedValue({ data: queued, error: null });
    mocks.dequeueIn.mockResolvedValue({ error: null });

    await expect(purgeUnclaimedProductImages()).resolves.toBe(120);
    expect(mocks.bucket.remove).toHaveBeenCalledTimes(3);
    expect(mocks.bucket.remove.mock.calls.map(([paths]) => paths.length)).toEqual([50, 50, 20]);
    expect(mocks.dequeueIn).toHaveBeenCalledTimes(3);
    expect(mocks.dequeueIn.mock.calls.map(([, paths]) => paths.length)).toEqual([50, 50, 20]);
  });
});
