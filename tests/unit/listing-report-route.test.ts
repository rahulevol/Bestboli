import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getListingById: vi.fn(),
  isPublicListing: vi.fn(),
  insert: vi.fn(),
  enforceRateLimit: vi.fn(),
  requestFingerprint: vi.fn(),
}));

vi.mock("@/lib/data/public-repository", () => ({
  getListingById: mocks.getListingById,
  isPublicListing: mocks.isPublicListing,
  getServiceClient: () => ({ from: () => ({ insert: mocks.insert }) }),
}));
vi.mock("@/lib/rate-limit", () => ({
  enforceRateLimit: mocks.enforceRateLimit,
  requestFingerprint: mocks.requestFingerprint,
}));

import { POST } from "@/app/api/listings/[id]/reports/route";

const id = "11111111-1111-4111-8111-111111111111";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.enforceRateLimit.mockResolvedValue(null);
  mocks.requestFingerprint.mockReturnValue("a".repeat(24));
  mocks.getListingById.mockResolvedValue({ id });
  mocks.isPublicListing.mockReturnValue(true);
  mocks.insert.mockResolvedValue({ error: null });
});

describe("listing report API", () => {
  it("stores a pending report with a one-way request fingerprint", async () => {
    const request = new Request(`http://localhost/api/listings/${id}/reports`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "203.0.113.2" },
      body: JSON.stringify({ reason: "broken_destination", details: "The store returns 404.", email: "reporter@example.com" }),
    });
    const response = await POST(request, { params: Promise.resolve({ id }) });
    expect(response.status).toBe(201);
    expect(mocks.insert).toHaveBeenCalledWith({
      listing_id: id,
      reason: "broken_destination",
      details: "The store returns 404.",
      reporter_email: "reporter@example.com",
      reporter_fingerprint: "a".repeat(24),
      status: "pending",
    });
  });

  it("rejects unknown reasons before writing", async () => {
    const request = new Request(`http://localhost/api/listings/${id}/reports`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "take_it_down" }),
    });
    const response = await POST(request, { params: Promise.resolve({ id }) });
    expect(response.status).toBe(400);
    expect(mocks.insert).not.toHaveBeenCalled();
  });
});
