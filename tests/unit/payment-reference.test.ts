import { describe, expect, it } from "vitest";
import { createPaymentReference } from "@/lib/payments/reference";

describe("payment references", () => {
  it("generates non-guessable public-safe bid references", () => {
    expect(createPaymentReference()).toMatch(/^BID-[A-Z0-9]{8}$/);
    expect(new Set(Array.from({ length: 100 }, () => createPaymentReference())).size).toBe(100);
  });

  it("rejects reference lengths outside the public status contract", () => {
    expect(() => createPaymentReference(5)).toThrow(/length/i);
    expect(() => createPaymentReference(21)).toThrow(/length/i);
  });
});
