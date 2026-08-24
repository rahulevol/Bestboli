import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  fetchPublicMetadata: vi.fn(),
  log: vi.fn(),
}));

vi.mock("@/lib/data/public-repository", () => ({
  getServiceClient: () => ({ rpc: mocks.rpc, from: mocks.from }),
  hasDatabaseConfig: () => true,
  mapListing: vi.fn((row) => row),
}));

vi.mock("@/lib/metadata/fetch-metadata", () => ({
  fetchPublicMetadata: mocks.fetchPublicMetadata,
}));

vi.mock("@/lib/logger", () => ({ log: mocks.log }));

import { moderateListing } from "@/lib/data/admin-repository";
import { mutateTaxonomy } from "@/lib/data/category-admin";

const LISTING_ID = "11111111-1111-4111-8111-111111111111";
const CATEGORY_ID = "22222222-2222-4222-8222-222222222222";
const SUBCATEGORY_ID = "33333333-3333-4333-8333-333333333333";

beforeEach(() => {
  mocks.rpc.mockReset();
  mocks.from.mockReset();
  mocks.fetchPublicMetadata.mockReset();
  mocks.log.mockReset();
  mocks.rpc.mockResolvedValue({ data: { action: "moderation_approved" }, error: null });
});

describe("atomic administrator repository RPC contracts", () => {
  it("sends listing, taxonomy, identity, and reason changes through one moderation RPC", async () => {
    await moderateListing(LISTING_ID, {
      adminIdentity: "ops-admin",
      status: "active",
      moderationStatus: "approved",
      verified: true,
      categoryId: CATEGORY_ID,
      subcategoryId: SUBCATEGORY_ID,
      reason: "Reviewed against marketplace policy",
    });

    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.rpc).toHaveBeenCalledOnce();
    expect(mocks.rpc).toHaveBeenCalledWith("moderate_marketplace_listing", {
      p_listing_id: LISTING_ID,
      p_admin_identity: "ops-admin",
      p_reason: "Reviewed against marketplace policy",
      p_status: "active",
      p_moderation_status: "approved",
      p_verified: true,
      p_update_category: true,
      p_category_id: CATEGORY_ID,
      p_update_subcategory: true,
      p_subcategory_id: SUBCATEGORY_ID,
      p_refresh_metadata: false,
      p_metadata_display_name: null,
      p_metadata_description: null,
      p_metadata_favicon_url: null,
    });
  });

  it("fetches public metadata before the atomic moderation RPC and passes only derived fields", async () => {
    const single = vi.fn().mockResolvedValue({
      data: { destination_url: "https://seller.example/product" },
      error: null,
    });
    const eq = vi.fn(() => ({ single }));
    const select = vi.fn(() => ({ eq }));
    mocks.from.mockReturnValue({ select });
    mocks.fetchPublicMetadata.mockResolvedValue({
      title: "Fresh title",
      description: "Fresh description",
      faviconUrl: "https://seller.example/favicon.png",
      finalUrl: "https://seller.example/product",
    });

    await moderateListing(LISTING_ID, {
      adminIdentity: "ops-admin",
      reason: "Refresh trusted public metadata",
      refreshMetadata: true,
    });

    expect(mocks.fetchPublicMetadata).toHaveBeenCalledWith("https://seller.example/product");
    expect(mocks.rpc).toHaveBeenCalledWith("moderate_marketplace_listing", expect.objectContaining({
      p_refresh_metadata: true,
      p_metadata_display_name: "Fresh title",
      p_metadata_description: "Fresh description",
      p_metadata_favicon_url: "https://seller.example/favicon.png",
    }));
  });

  it("uses one fixed taxonomy RPC instead of selecting a client-supplied table", async () => {
    mocks.rpc.mockResolvedValue({ data: { id: SUBCATEGORY_ID }, error: null });

    await mutateTaxonomy({
      kind: "subcategory",
      id: SUBCATEGORY_ID,
      categoryId: CATEGORY_ID,
      name: "Personal Finance",
      slug: "personal-finance",
      description: "Books about managing money.",
      displayOrder: 5,
      active: true,
      adminIdentity: "taxonomy-admin",
    });

    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.rpc).toHaveBeenCalledOnce();
    expect(mocks.rpc).toHaveBeenCalledWith("mutate_marketplace_taxonomy", {
      p_kind: "subcategory",
      p_id: SUBCATEGORY_ID,
      p_category_id: CATEGORY_ID,
      p_name: "Personal Finance",
      p_slug: "personal-finance",
      p_description: "Books about managing money.",
      p_display_order: 5,
      p_active: true,
      p_admin_identity: "taxonomy-admin",
    });
  });
});
