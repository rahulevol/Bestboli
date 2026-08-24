import { afterEach, describe, expect, it, vi } from "vitest";
import { hasDatabaseConfig } from "@/lib/data/public-repository";

describe("Supabase server credentials", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("accepts the current Supabase secret key", () => {
    vi.stubEnv("SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("SUPABASE_SECRET_KEY", "sb_secret_example");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");

    expect(hasDatabaseConfig()).toBe(true);
  });

  it("continues to accept a legacy service-role key", () => {
    vi.stubEnv("SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "legacy-service-role-key");

    expect(hasDatabaseConfig()).toBe(true);
  });

  it("requires a server credential", () => {
    vi.stubEnv("SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");

    expect(hasDatabaseConfig()).toBe(false);
  });
});
