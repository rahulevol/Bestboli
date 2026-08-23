import { z } from "zod";
import { heartbeatPresence } from "@/lib/analytics";
import { apiError, readJson } from "@/lib/api";
import { enforceRateLimit } from "@/lib/rate-limit";

const schema = z.object({ sessionId: z.string().uuid() });

export async function POST(request: Request) {
  const limited = await enforceRateLimit(request, "presence");
  if (limited) return limited;
  try { const { sessionId } = await readJson(request, schema); await heartbeatPresence(sessionId); return new Response(null, { status: 204 }); }
  catch (error) { return apiError(error); }
}
