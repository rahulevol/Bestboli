import { describe, expect, it } from "vitest";
import { getBidStatusPresentation } from "@/lib/marketplace/bid-status";

describe("public bid status truthfulness", () => {
  it("does not describe an uncredited capture as ranked or publication-pending", () => {
    const presentation = getBidStatusPresentation("APPROVED", {
      publiclyVisible: false,
      rankingCredited: false,
      requiresRefund: true,
    });

    expect(presentation.label).toBe("Refund required");
    expect(presentation.heading).toBe("Payment recorded; refund required.");
    expect(presentation.message).toContain("No ranking credit was applied");
    expect(presentation.message).toContain("complete the refund");
    expect(presentation.message).not.toContain("Razorpay");
    expect(presentation.message).not.toContain("publication is pending");
  });

  it("explains that post-capture ineligibility remains credited only until refund reconciliation", () => {
    const presentation = getBidStatusPresentation("APPROVED", {
      publiclyVisible: false,
      rankingCredited: true,
      requiresRefund: true,
    });

    expect(presentation.label).toBe("Refund required");
    expect(presentation.message).toContain("earlier ranking credit");
    expect(presentation.message).toContain("reversed when the completed refund is reconciled");
  });
});
