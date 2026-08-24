import { z } from "zod";
import { apiError, readJson } from "@/lib/api";
import { getAdminMutationIdentity } from "@/lib/admin-auth";
import { moderateListing } from "@/lib/data/admin-repository";
import { enforceRateLimit } from "@/lib/rate-limit";

const schema = z.object({
  status: z.enum(["active", "suspended", "removed"]).optional(),
  moderationStatus: z.enum(["pending", "approved", "rejected"]).optional(),
  verified: z.boolean().optional(),
  categoryId: z.string().uuid().optional(),
  subcategoryId: z.string().uuid().nullable().optional(),
  refreshMetadata: z.boolean().optional(),
  reason: z.string().trim().min(3).max(500),
}).refine((value) => value.status || value.moderationStatus || typeof value.verified === "boolean" || value.categoryId || value.subcategoryId !== undefined || value.refreshMetadata, { message: "No moderation action was supplied." });
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const limited = await enforceRateLimit(request, "admin");
  if (limited) return limited;
  try {
    const adminIdentity = getAdminMutationIdentity(request);
    const [{ id }, input] = await Promise.all([params, readJson(request, schema)]);
    const result = await moderateListing(id, { ...input, adminIdentity });
    const requiresRefund = Boolean(
      result && typeof result === "object" && !Array.isArray(result) && result.requires_refund === true,
    );
    return Response.json({
      updated: true,
      requiresRefund,
      message: requiresRefund
        ? "Saved. One or more captured payments now require a Razorpay refund; initiate and monitor each refund in Payments."
        : "Saved",
    });
  }
  catch (error) { return apiError(error); }
}
