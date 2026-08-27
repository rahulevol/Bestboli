import { timingSafeEqual } from "node:crypto";
import { apiError } from "@/lib/api";
import { getListingOperationsRows, listingOperationsCsv } from "@/lib/operations/listing-sheet";

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

function authorized(request: Request): boolean {
  const expected = process.env.GOOGLE_SHEETS_SYNC_TOKEN?.trim();
  const received = new URL(request.url).searchParams.get("token")?.trim();
  return Boolean(expected && received && safeEqual(expected, received));
}

export async function GET(request: Request) {
  if (!authorized(request)) {
    return Response.json({ error: "Spreadsheet sync authorization is required." }, {
      status: 401,
      headers: { "Cache-Control": "private, no-store, max-age=0" },
    });
  }
  try {
    const csv = listingOperationsCsv(await getListingOperationsRows());
    return new Response(csv, {
      headers: {
        "Cache-Control": "private, no-store, max-age=0",
        "Content-Disposition": 'inline; filename="best-boli-listings.csv"',
        "Content-Type": "text/csv; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return apiError(error, 500);
  }
}
