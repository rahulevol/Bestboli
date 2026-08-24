import type { PendingBidStatus } from "@/types/domain";

export type BidStatusPresentation = {
  label: string;
  heading: string;
  message: string;
};

const statusPresentation: Record<PendingBidStatus, BidStatusPresentation> = {
  CREATED: {
    label: "Awaiting payment",
    heading: "Your bid is ready for payment.",
    message: "No payment has been submitted or credited, so the listing and leaderboard have not changed.",
  },
  AWAITING_PAYMENT: {
    label: "Awaiting payment",
    heading: "Complete secure Razorpay checkout.",
    message: "UPI is available in Razorpay Checkout. No position is reserved until the server confirms capture.",
  },
  PAYMENT_SUBMITTED: {
    label: "Confirming payment",
    heading: "Razorpay confirmation is in progress.",
    message: "The server is checking the captured provider payment. No amount is credited from browser state alone.",
  },
  UNDER_REVIEW: {
    label: "Reconciliation needed",
    heading: "This payment needs provider reconciliation.",
    message: "No ranking change has been made. Support can reconcile the signed provider record without asking you for payment proof.",
  },
  APPROVED: {
    label: "Captured",
    heading: "Your payment is confirmed.",
    message: "The captured Razorpay payment was verified and credited exactly once. The rank reflects the current leaderboard.",
  },
  REJECTED: {
    label: "Rejected",
    heading: "Payment couldn’t be verified.",
    message: "Nothing was credited and the ranking did not change. Contact support if you believe this is incorrect.",
  },
  EXPIRED: {
    label: "Expired",
    heading: "This payment request expired.",
    message: "Nothing was credited and the ranking did not change. Start again if you still want to sponsor this listing.",
  },
  REFUNDED: {
    label: "Refunded",
    heading: "This payment was refunded.",
    message: "The sponsored total and leaderboard position may have been adjusted after the confirmed refund.",
  },
};

export function getBidStatusPresentation(
  status: PendingBidStatus,
  options: { publiclyVisible: boolean; rankingCredited: boolean | null; requiresRefund: boolean },
): BidStatusPresentation {
  if (status === "APPROVED" && options.requiresRefund) {
    const creditMessage = options.rankingCredited === false
      ? "No ranking credit was applied."
      : "Its earlier ranking credit is excluded from public placement and will be reversed when the completed refund is reconciled.";
    return {
      label: "Refund required",
      heading: "Payment recorded; refund required.",
      message: `The captured payment was verified, but the placement became ineligible. ${creditMessage} The operator must complete the refund through Razorpay.`,
    };
  }
  if (status === "APPROVED" && !options.publiclyVisible) {
    return {
      label: "Payment captured",
      heading: "Your payment is confirmed; publication is pending.",
      message: "The verified amount was credited once, but this listing is not public until its content and active category placement are approved.",
    };
  }
  return statusPresentation[status];
}
