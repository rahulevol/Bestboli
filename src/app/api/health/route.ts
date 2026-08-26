export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(
    {
      status: "ok",
      service: "best-boli",
      revision: process.env.RENDER_GIT_COMMIT?.slice(0, 12) || "local",
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
