import { flushClickCounters } from "@/lib/click-counter";

export async function GET(request: Request) {
  const expected = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization");
  if (!expected || authorization !== `Bearer ${expected}`) return Response.json({ error: "Unauthorized." }, { status: 401 });
  return Response.json({ flushed: await flushClickCounters() });
}
