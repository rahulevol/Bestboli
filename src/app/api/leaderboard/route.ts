import { apiError } from "@/lib/api";
import { getLeaderboard } from "@/lib/data/public-repository";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const period = url.searchParams.get("period") === "today" ? "today" : "all-time";
    const page = Math.max(1, Number(url.searchParams.get("page") || 1) || 1);
    const category = url.searchParams.get("category") || undefined;
    return Response.json(await getLeaderboard(period, page, category), { headers: { "Cache-Control": "public, s-maxage=15, stale-while-revalidate=30" } });
  } catch (error) { return apiError(error, 500); }
}
