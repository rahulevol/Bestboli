import { afterEach, describe, expect, it } from "vitest";
import { formatMoney, parseWholeUnits, rankIncrementMinor, unitsToMinor } from "@/lib/money";
import { calculatePayableDelta, compareListings, payableForTarget, targetForTopSpot, targetToEnterRank } from "@/lib/ranking";

afterEach(() => {
  delete process.env.MIN_OPENING_BID;
  delete process.env.TOP_SPOT_INCREMENT;
  delete process.env.MIN_OPENING_BID_INR;
  delete process.env.TOP_SPOT_INCREMENT_INR;
  delete process.env.RANK_INCREMENT_INR;
});

describe("money and ranking rules", () => {
  it("stores whole units as integer minor units", () => {
    expect(parseWholeUnits("500")).toBe(500);
    expect(unitsToMinor(500)).toBe(50_000);
    expect(() => parseWholeUnits("5.5")).toThrow(/whole amount/i);
    expect(() => parseWholeUnits("NaN")).toThrow();
    expect(() => parseWholeUnits(-1)).toThrow();
  });

  it("enforces the minimum opening bid", () => {
    process.env.MIN_OPENING_BID_INR = "100";
    expect(calculatePayableDelta(0, 10_000, true)).toBe(10_000);
    expect(() => calculatePayableDelta(0, 9_900, true)).toThrow(/minimum/i);
  });

  it("charges only the incremental boost", () => {
    expect(calculatePayableDelta(12_000, 20_100, false)).toBe(8_100);
  });

  it("charges an existing listing only the delta needed for number one", () => {
    process.env.TOP_SPOT_INCREMENT_INR = "100";
    const target = targetToEnterRank([{ allTimeTotal: 1_000_000 }], 1);
    expect(target).toBe(1_010_000);
    expect(payableForTarget(700_000, target)).toBe(310_000);
  });

  it("adds the configured top-spot increment", () => {
    process.env.TOP_SPOT_INCREMENT_INR = "100";
    expect(targetForTopSpot(1_000_000)).toBe(1_010_000);
  });

  it("uses the configurable regular rank increment", () => {
    process.env.RANK_INCREMENT_INR = "10";
    expect(rankIncrementMinor()).toBe(1_000);
  });

  it("formats INR with the Indian grouping system", () => {
    expect(formatMoney(10_000_000)).toBe("₹1,00,000");
  });

  it("keeps the earlier achiever ahead when totals tie", () => {
    const early = { allTimeTotal: 10_000, rankAchievedAt: "2026-08-23T10:00:00.000Z" };
    const later = { allTimeTotal: 10_000, rankAchievedAt: "2026-08-23T10:00:01.000Z" };
    expect([later, early].sort(compareListings)).toEqual([early, later]);
  });
});
