import { flushClickCounters } from "@/lib/click-counter";
import { purgeUnclaimedProductImages } from "@/lib/storage";
import { reconcileExpiredRazorpayPaymentAttempts } from "@/lib/payments/service";

export async function GET(request: Request) {
  const expected = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization");
  if (!expected || authorization !== `Bearer ${expected}`) return Response.json({ error: "Unauthorized." }, { status: 401 });
  const [flushed, purgedProductImages, expiredPayments] = await Promise.all([
    flushClickCounters(),
    purgeUnclaimedProductImages(),
    reconcileExpiredRazorpayPaymentAttempts(),
  ]);
  return Response.json({ flushed, purgedProductImages, expiredPayments });
}
