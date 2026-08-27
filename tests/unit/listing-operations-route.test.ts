import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deriveListingOperationsAccessToken } from "@/lib/operations/sheet-auth";

const mocks = vi.hoisted(() => ({ getRows: vi.fn(), csv: vi.fn() }));
vi.mock("@/lib/operations/listing-sheet", () => ({
  getListingOperationsRows: mocks.getRows,
  listingOperationsCsv: mocks.csv,
}));

import { GET } from "@/app/api/ops/listings-export/route";

describe("listing operations export route", () => {
  const syncSecret = "a-secure-google-sheets-sync-token-value";
  const adminSecret = "a-separate-secure-admin-password-value";

  beforeEach(() => {
    vi.stubEnv("GOOGLE_SHEETS_SYNC_TOKEN", syncSecret);
    vi.stubEnv("ADMIN_BASIC_PASSWORD", adminSecret);
    mocks.getRows.mockResolvedValue([]);
    mocks.csv.mockReturnValue("Listing ID\r\n");
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it("rejects requests without the private sync token", async () => {
    const response = await GET(new Request("https://bestboli.test/api/ops/listings-export"));
    expect(response.status).toBe(401);
    expect(mocks.getRows).not.toHaveBeenCalled();
  });

  it("rejects the legacy raw sync secret", async () => {
    const response = await GET(new Request(`https://bestboli.test/api/ops/listings-export?token=${syncSecret}`));
    expect(response.status).toBe(401);
    expect(mocks.getRows).not.toHaveBeenCalled();
  });

  it("returns a private no-store CSV for an authorized sheet refresh", async () => {
    const token = deriveListingOperationsAccessToken(syncSecret, adminSecret);
    const response = await GET(new Request(`https://bestboli.test/api/ops/listings-export?token=${token}`));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/csv");
    expect(response.headers.get("cache-control")).toContain("no-store");
    await expect(response.text()).resolves.toBe("Listing ID\r\n");
  });
});
