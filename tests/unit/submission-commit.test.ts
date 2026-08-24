import { describe, expect, it, vi } from "vitest";
import {
  resolveSubmissionCommit,
  SubmissionCommitAbsentError,
} from "@/lib/marketplace/submission-commit";

describe("marketplace submission commit reconciliation", () => {
  it("recovers a committed RPC by its unique payment reference after the response is lost", async () => {
    const recovered = await resolveSubmissionCommit(
      vi.fn().mockRejectedValue(new Error("connection reset after commit")),
      vi.fn().mockResolvedValue({
        data: { id: "bid-1", listing_id: "listing-1", submission_id: "submission-1" },
        error: null,
      }),
    );

    expect(recovered).toEqual({
      pending_bid_id: "bid-1",
      listing_id: "listing-1",
      submission_id: "submission-1",
    });
  });

  it("retains compensation resources when the commit lookup is also unknown", async () => {
    await expect(resolveSubmissionCommit(
      vi.fn().mockResolvedValue({ data: null, error: { message: "timeout" } }),
      vi.fn().mockResolvedValue({ data: null, error: { message: "read unavailable" } }),
    )).rejects.toThrow(/claimed image was retained/i);
  });

  it("marks compensation safe only after a successful lookup proves no commit", async () => {
    await expect(resolveSubmissionCommit(
      vi.fn().mockResolvedValue({ data: null, error: { message: "validation failed" } }),
      vi.fn().mockResolvedValue({ data: null, error: null }),
    )).rejects.toBeInstanceOf(SubmissionCommitAbsentError);
  });
});
