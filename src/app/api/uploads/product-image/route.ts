import { apiError } from "@/lib/api";
import { enforceRateLimit } from "@/lib/rate-limit";
import { storeImageUpload } from "@/lib/storage";

export async function POST(request: Request) {
  const limited = await enforceRateLimit(request, "upload");
  if (limited) return limited;
  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return Response.json({ error: "Choose a product image." }, { status: 400 });
    const stored = await storeImageUpload(file, "product-image");
    return Response.json({ path: stored.path, url: stored.url }, { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}
