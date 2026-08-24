import { z } from "zod";
import { apiError, readJson } from "@/lib/api";
import { getAdminMutationIdentity } from "@/lib/admin-auth";
import { mutateTaxonomy } from "@/lib/data/category-admin";
import { enforceRateLimit } from "@/lib/rate-limit";

const schema = z.object({
  kind: z.enum(["category", "subcategory"]),
  id: z.string().uuid().optional(),
  categoryId: z.string().uuid().optional(),
  name: z.string().trim().min(2).max(100),
  slug: z.string().trim().regex(/^[a-z0-9-]+$/).max(80),
  description: z.string().trim().max(500).optional(),
  displayOrder: z.number().int().min(0).max(10_000),
  active: z.boolean(),
});

export async function POST(request: Request) {
  const limited = await enforceRateLimit(request, "admin");
  if (limited) return limited;
  try {
    const input = await readJson(request, schema);
    const result = await mutateTaxonomy({ ...input, adminIdentity: getAdminMutationIdentity(request) });
    return Response.json(result, { status: input.id ? 200 : 201 });
  } catch (error) {
    return apiError(error);
  }
}
