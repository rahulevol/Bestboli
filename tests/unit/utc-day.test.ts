import { describe, expect, it } from "vitest";
import { todayUtc } from "@/lib/data/public-repository";

describe("UTC daily cycle", () => {
  it("uses the UTC calendar day across a local-date boundary", () => {
    expect(todayUtc(new Date("2026-08-26T23:59:59.999Z"))).toBe("2026-08-26");
    expect(todayUtc(new Date("2026-08-27T00:00:00.000Z"))).toBe("2026-08-27");
  });
});
