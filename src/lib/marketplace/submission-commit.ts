export interface SubmissionCommitIds {
  listing_id: string;
  submission_id: string;
  pending_bid_id: string;
}

type RequestError = { message?: string } | null;
type CreateResponse = { data: unknown; error: RequestError };
type RecoveryResponse = {
  data: { id: unknown; listing_id: unknown; submission_id: unknown } | null;
  error: RequestError;
};

export class SubmissionCommitAbsentError extends Error {}

/**
 * Resolve an RPC whose transaction may have committed even if its HTTP
 * response was lost. Only a successful, empty unique-key lookup proves that
 * compensating storage is safe.
 */
export async function resolveSubmissionCommit(
  create: () => PromiseLike<CreateResponse>,
  recover: () => PromiseLike<RecoveryResponse>,
): Promise<unknown> {
  let createData: unknown = null;
  let createError: unknown = null;
  try {
    const response = await create();
    createData = response.data;
    createError = response.error;
  } catch (error) {
    createError = error;
  }
  if (!createError) return createData;

  let recovery: RecoveryResponse;
  try {
    recovery = await recover();
  } catch {
    throw new Error("The submission commit state could not be confirmed; its claimed image was retained for safe recovery.");
  }
  if (recovery.error) {
    throw new Error("The submission commit state could not be confirmed; its claimed image was retained for safe recovery.");
  }
  if (!recovery.data) {
    const message = createError instanceof Error
      ? createError.message
      : typeof createError === "object" && createError && "message" in createError
        ? String(createError.message)
        : "Database request failed";
    throw new SubmissionCommitAbsentError(`Could not create product submission: ${message}`);
  }
  return {
    listing_id: String(recovery.data.listing_id),
    submission_id: String(recovery.data.submission_id),
    pending_bid_id: String(recovery.data.id),
  } satisfies SubmissionCommitIds;
}
