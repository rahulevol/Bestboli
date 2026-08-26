import type { PendingBidStatus } from "@/types/domain";

export type BidStatusPresentation = {
  label: string;
  heading: string;
  message: string;
};

const statusPresentation: Record<PendingBidStatus, BidStatusPresentation> = {
  CREATED: {
    label: "Awaiting payment",
    heading: "Your move is ready.",
    message: "Nothing has changed on the board until payment is completed.",
  },
  AWAITING_PAYMENT: {
    label: "Awaiting payment",
    heading: "Confirm your move.",
    message: "No position is reserved until payment is successfully completed.",
  },
  PAYMENT_SUBMITTED: {
    label: "Confirming payment",
    heading: "Your payment is being confirmed.",
    message: "Nothing is added to the board until confirmation is complete.",
  },
  UNDER_REVIEW: {
    label: "Needs review",
    heading: "This payment needs a closer look.",
    message: "No ranking change has been made. Contact support before trying again.",
  },
  APPROVED: {
    label: "Confirmed",
    heading: "Your move is confirmed.",
    message: "The position reflects the current leaderboard.",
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
      message: `The payment completed, but the placement became ineligible. ${creditMessage} The operator must complete the refund.`,
    };
  }
  if (status === "APPROVED" && !options.publiclyVisible) {
    return {
      label: "Payment confirmed",
      heading: "Your payment is confirmed; publication is pending.",
      message: "The amount was recorded once, but this listing is not public until its content and category placement are approved.",
    };
  }
  return statusPresentation[status];
}
