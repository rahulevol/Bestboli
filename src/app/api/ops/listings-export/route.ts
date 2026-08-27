import { apiError } from "@/lib/api";
import { reportError } from "@/lib/logger";
import { getListingOperationsRows, listingOperationsCsv, liveListingOperationsRows } from "@/lib/operations/listing-sheet";
import { listingOperationsTokenMatches } from "@/lib/operations/sheet-auth";
import { reconcileExpiredRazorpayPaymentAttempts } from "@/lib/payments/service";

function authorized(request: Request): boolean {
  const received = new URL(request.url).searchParams.get("token")?.trim();
  return listingOperationsTokenMatches(received);
}

export async function GET(request: Request) {
  if (!authorized(request)) {
    return Response.json({ error: "Spreadsheet sync authorization is required." }, {
      status: 401,
      headers: { "Cache-Control": "private, no-store, max-age=0" },
    });
  }
  try {
    try {
      await reconcileExpiredRazorpayPaymentAttempts(25);
    } catch (error) {
      reportError("sheet_expired_payment_reconciliation_failed", error);
    }
    const view = new URL(request.url).searchParams.get("view")?.trim().toLowerCase();
    const rows = await getListingOperationsRows();
    const csv = listingOperationsCsv(view === "live" ? liveListingOperationsRows(rows) : rows);
    return new Response(csv, {
      headers: {
        "Cache-Control": "private, no-store, max-age=0",
        "Content-Disposition": `inline; filename="best-boli-${view === "live" ? "live-listings" : "payment-attempts"}.csv"`,
        "Content-Type": "text/csv; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return apiError(error, 500);
  }
}
