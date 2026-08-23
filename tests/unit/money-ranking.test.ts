import { afterEach, describe, expect, it } from "vitest";
import { parseWholeUnits, unitsToMinor } from "@/lib/money";
import { calculatePayableDelta, compareListings, targetForTopSpot } from "@/lib/ranking";

afterEach(() => { delete process.env.MIN_OPENING_BID; delete process.env.TOP_SPOT_INCREMENT; });

describe("money and ranking rules", () => {
  it("stores whole units as integer minor units", () => {
    expect(parseWholeUnits("500")).toBe(500);
    expect(unitsToMinor(500)).toBe(50_000);
    expect(() => parseWholeUnits("5.5")).toThrow(/whole amount/i);
    expect(() => parseWholeUnits("NaN")).toThrow();
    expect(() => parseWholeUnits(-1)).toThrow();
  });

  it("enforces the minimum opening bid", () => {
    process.env.MIN_OPENING_BID = "5";
    expect(calculatePayableDelta(0, 500, true)).toBe(500);
    expect(() => calculatePayableDelta(0, 400, true)).toThrow(/minimum/i);
  });

  it("charges only the incremental boost", () => {
    expect(calculatePayableDelta(12_000, 20_100, false)).toBe(8_100);
  });

  it("adds the configured top-spot increment", () => {
    process.env.TOP_SPOT_INCREMENT = "5";
    expect(targetForTopSpot(100_000)).toBe(100_500);
  });

  it("keeps the earlier achiever ahead when totals tie", () => {
    const early = { allTimeTotal: 10_000, rankAchievedAt: "2026-08-23T10:00:00.000Z" };
    const later = { allTimeTotal: 10_000, rankAchievedAt: "2026-08-23T10:00:01.000Z" };
    expect([later, early].sort(compareListings)).toEqual([early, later]);
  });
});
