import { z } from "zod";
import { getAudienceStats, heartbeatPresence } from "@/lib/analytics";
import { apiError, readJson } from "@/lib/api";
import { enforceRateLimit } from "@/lib/rate-limit";

const schema = z.object({ sessionId: z.string().uuid() });
const publicCache = { "Cache-Control": "public, max-age=15, s-maxage=60, stale-while-revalidate=300" };

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { visitors } = await getAudienceStats();
    return Response.json({ visitors }, { headers: publicCache });
  } catch (error) {
    return apiError(error, 500);
  }
}

export async function POST(request: Request) {
  const limited = await enforceRateLimit(request, "presence");
  if (limited) return limited;
  try {
    const { sessionId } = await readJson(request, schema);
    const { visitors } = await heartbeatPresence(sessionId);
    return Response.json({ visitors }, { headers: { "Cache-Control": "no-store" } });
  }
  catch (error) { return apiError(error); }
}
