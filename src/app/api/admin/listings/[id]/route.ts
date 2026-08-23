import { z } from "zod";
import { apiError, readJson } from "@/lib/api";
import { moderateListing } from "@/lib/data/admin-repository";

const schema = z.object({ status: z.enum(["active", "suspended", "removed"]).optional(), categoryId: z.string().uuid().optional(), refreshMetadata: z.boolean().optional(), reason: z.string().trim().min(3).max(500) }).refine((value) => value.status || value.categoryId || value.refreshMetadata, { message: "No moderation action was supplied." });
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try { const [{ id }, input] = await Promise.all([params, readJson(request, schema)]); await moderateListing(id, input); return Response.json({ updated: true }); }
  catch (error) { return apiError(error); }
}
