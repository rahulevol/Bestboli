import "server-only";
import { getServiceClient } from "@/lib/data/public-repository";

type UnknownRecord = Record<string, unknown>;
type CsvValue = string | number | boolean | null;

export type ListingOperationsRow = {
  operationalStatus: string;
  currentRank: number | null;
  listingId: string;
  listingName: string;
  submitterEmail: string;
  payerEmail: string;
  listingType: string;
  destinationUrl: string;
  domain: string;
  category: string;
  subcategory: string;
  listingStatus: string;
  moderationStatus: string;
  verified: boolean;
  sponsoredTotalInr: number;
  visits: number;
  listingCreatedAt: string;
  listingUpdatedAt: string;
  lastBidAt: string;
  latestPaymentId: string;
  paymentStatus: string;
  paymentOutcome: string;
  paymentAmountInr: number | null;
  paymentProvider: string;
  providerOrderId: string;
  providerPaymentId: string;
  paymentProviderStatus: string;
  rankingCredited: boolean | null;
  needsAttention: boolean;
  attentionReason: string;
  requiresRefund: boolean;
  paymentFailureReason: string;
  paymentCreatedAt: string;
  paymentCapturedAt: string;
  paymentExpiresAt: string;
};

const columns: ReadonlyArray<{ header: string; key: keyof ListingOperationsRow }> = [
  { header: "Operational Status", key: "operationalStatus" },
  { header: "Current Rank", key: "currentRank" },
  { header: "Listing ID", key: "listingId" },
  { header: "Listing Name", key: "listingName" },
  { header: "Submitter Email", key: "submitterEmail" },
  { header: "Payer Email", key: "payerEmail" },
  { header: "Listing Type", key: "listingType" },
  { header: "Destination URL", key: "destinationUrl" },
  { header: "Domain", key: "domain" },
  { header: "Category", key: "category" },
  { header: "Subcategory", key: "subcategory" },
  { header: "Listing Status", key: "listingStatus" },
  { header: "Moderation Status", key: "moderationStatus" },
  { header: "Verified", key: "verified" },
  { header: "Sponsored Total (INR)", key: "sponsoredTotalInr" },
  { header: "Visits", key: "visits" },
  { header: "Listing Created At", key: "listingCreatedAt" },
  { header: "Listing Updated At", key: "listingUpdatedAt" },
  { header: "Last Bid At", key: "lastBidAt" },
  { header: "Latest Payment ID", key: "latestPaymentId" },
  { header: "Payment Status", key: "paymentStatus" },
  { header: "Payment Outcome", key: "paymentOutcome" },
  { header: "Payment Amount (INR)", key: "paymentAmountInr" },
  { header: "Payment Provider", key: "paymentProvider" },
  { header: "Provider Order ID", key: "providerOrderId" },
  { header: "Provider Payment ID", key: "providerPaymentId" },
  { header: "Provider Status", key: "paymentProviderStatus" },
  { header: "Ranking Credited", key: "rankingCredited" },
  { header: "Needs Attention", key: "needsAttention" },
  { header: "Attention Reason", key: "attentionReason" },
  { header: "Requires Refund", key: "requiresRefund" },
  { header: "Payment Failure Reason", key: "paymentFailureReason" },
  { header: "Payment Created At", key: "paymentCreatedAt" },
  { header: "Payment Captured At", key: "paymentCapturedAt" },
  { header: "Payment Expires At", key: "paymentExpiresAt" },
];

function records(value: unknown): UnknownRecord[] {
  return Array.isArray(value)
    ? value.filter((item): item is UnknownRecord => Boolean(item) && typeof item === "object" && !Array.isArray(item))
    : [];
}

function relation(value: unknown): UnknownRecord {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as UnknownRecord;
  return records(value)[0] || {};
}

function text(value: unknown): string {
  return typeof value === "string" ? value : value === null || value === undefined ? "" : String(value);
}

function integer(value: unknown): number {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : 0;
}

function metadata(value: unknown): UnknownRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as UnknownRecord : {};
}

function metadataBoolean(value: unknown): boolean | null {
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  return null;
}

function operationalStatus(listing: UnknownRecord, payment: UnknownRecord | undefined): string {
  const paymentMetadata = metadata(payment?.raw_metadata);
  const requiresRefund = metadataBoolean(paymentMetadata.requires_refund) === true;
  const needsAttention = payment?.needs_attention === true || metadataBoolean(paymentMetadata.needs_attention) === true;
  if (requiresRefund) return "Needs refund";
  if (needsAttention) return "Needs attention";
  if (text(listing.status) !== "active") return `Listing ${text(listing.status) || "inactive"}`;
  if (text(listing.moderation_status) !== "approved") {
    return text(payment?.status) === "captured" ? "Paid — hidden pending approval" : "Pending approval";
  }
  if (integer(listing.all_time_total) > 0) return "Live";
  if (payment && text(payment.status) === "failed") return "Payment failed";
  if (payment && text(payment.status) === "pending") return "Awaiting customer payment";
  return "Awaiting payment";
}

function paymentOutcome(payment: UnknownRecord | undefined): string {
  if (!payment) return "No payment record";
  const status = text(payment.status).toLowerCase();
  const providerStatus = text(payment.provider_status).toLowerCase();
  if (status === "captured") return "Captured — listing credit confirmed";
  if (status === "refunded") return "Refunded";
  if (status === "failed" || providerStatus === "failed" || providerStatus === "expired") {
    return text(payment.failure_reason) || (providerStatus === "expired" ? "Checkout expired without a captured payment" : "Payment failed");
  }
  if (payment.needs_attention === true) return "Operator reconciliation required";
  if (text(payment.provider_payment_id)) return `Provider payment ${providerStatus || "pending"}`;
  if (text(payment.provider_order_id)) return "Awaiting customer payment — no capture confirmed";
  return "Preparing checkout";
}

function timestamp(value: unknown): number {
  const parsed = Date.parse(text(value));
  return Number.isFinite(parsed) ? parsed : Number.MAX_SAFE_INTEGER;
}

export function buildListingOperationsRows(
  listingData: unknown,
  paymentData: unknown,
  submissionData: unknown = [],
): ListingOperationsRow[] {
  const listingRows = records(listingData);
  const paymentRows = records(paymentData);
  const submissionRows = records(submissionData);
  const latestPaymentByListing = new Map<string, UnknownRecord>();
  for (const payment of paymentRows) {
    const listingId = text(payment.listing_id);
    if (listingId && !latestPaymentByListing.has(listingId)) latestPaymentByListing.set(listingId, payment);
  }
  const latestSubmissionByListing = new Map<string, UnknownRecord>();
  for (const submission of submissionRows) {
    const listingId = text(submission.listing_id);
    if (listingId && !latestSubmissionByListing.has(listingId)) latestSubmissionByListing.set(listingId, submission);
  }

  const rankByListing = new Map<string, number>();
  listingRows
    .filter((listing) => text(listing.status) === "active"
      && text(listing.moderation_status) === "approved"
      && integer(listing.all_time_total) > 0)
    .sort((left, right) => integer(right.all_time_total) - integer(left.all_time_total)
      || timestamp(left.rank_achieved_at) - timestamp(right.rank_achieved_at)
      || text(left.id).localeCompare(text(right.id)))
    .forEach((listing, index) => rankByListing.set(text(listing.id), index + 1));

  return listingRows.map((listing) => {
    const listingId = text(listing.id);
    const payment = latestPaymentByListing.get(listingId);
    const submission = latestSubmissionByListing.get(listingId);
    const paymentMetadata = metadata(payment?.raw_metadata);
    const rankingCredited = metadataBoolean(paymentMetadata.ranking_credited);
    const requiresRefund = metadataBoolean(paymentMetadata.requires_refund) === true;
    const category = relation(listing.categories);
    const subcategory = relation(listing.subcategories);
    return {
      operationalStatus: operationalStatus(listing, payment),
      currentRank: rankByListing.get(listingId) || null,
      listingId,
      listingName: text(listing.display_name),
      submitterEmail: text(submission?.submitter_email),
      payerEmail: text(payment?.payer_email),
      listingType: text(listing.listing_type),
      destinationUrl: text(listing.destination_url),
      domain: text(listing.domain),
      category: text(category.name),
      subcategory: text(subcategory.name),
      listingStatus: text(listing.status),
      moderationStatus: text(listing.moderation_status),
      verified: listing.verified === true,
      sponsoredTotalInr: integer(listing.all_time_total) / 100,
      visits: integer(listing.click_count),
      listingCreatedAt: text(listing.created_at),
      listingUpdatedAt: text(listing.updated_at),
      lastBidAt: text(listing.last_bid_at),
      latestPaymentId: text(payment?.id),
      paymentStatus: text(payment?.status),
      paymentOutcome: paymentOutcome(payment),
      paymentAmountInr: payment ? integer(payment.amount) / 100 : null,
      paymentProvider: text(payment?.provider),
      providerOrderId: text(payment?.provider_order_id),
      providerPaymentId: text(payment?.provider_payment_id),
      paymentProviderStatus: text(payment?.provider_status),
      rankingCredited,
      needsAttention: payment?.needs_attention === true || metadataBoolean(paymentMetadata.needs_attention) === true,
      attentionReason: text(payment?.attention_reason) || text(paymentMetadata.attention_reason),
      requiresRefund,
      paymentFailureReason: text(payment?.failure_reason),
      paymentCreatedAt: text(payment?.created_at),
      paymentCapturedAt: text(payment?.captured_at),
      paymentExpiresAt: text(payment?.expires_at),
    };
  });
}

export function liveListingOperationsRows(rows: ListingOperationsRow[]): ListingOperationsRow[] {
  return rows
    .filter((row) => row.operationalStatus === "Live" && row.currentRank !== null)
    .sort((left, right) => (left.currentRank || Number.MAX_SAFE_INTEGER) - (right.currentRank || Number.MAX_SAFE_INTEGER));
}

function csvCell(value: CsvValue): string {
  if (value === null) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  const safe = /^[=+\-@]/.test(value.trimStart()) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function listingOperationsCsv(rows: ListingOperationsRow[]): string {
  const lines = [columns.map((column) => csvCell(column.header)).join(",")];
  for (const row of rows) lines.push(columns.map((column) => csvCell(row[column.key])).join(","));
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export async function getListingOperationsRows(): Promise<ListingOperationsRow[]> {
  const client = getServiceClient();
  const [listingsResult, paymentsResult, submissionsResult] = await Promise.all([
    client.from("listings")
      .select("id,listing_type,display_name,slug,destination_url,domain,status,moderation_status,verified,all_time_total,click_count,rank_achieved_at,last_bid_at,created_at,updated_at,categories(name),subcategories(name)")
      .order("created_at", { ascending: false })
      .limit(2_000),
    client.from("payments")
      .select("id,listing_id,payer_email,provider,provider_order_id,provider_payment_id,amount,currency,status,provider_status,needs_attention,attention_reason,failure_reason,raw_metadata,created_at,captured_at,expires_at,updated_at")
      .order("created_at", { ascending: false })
      .limit(5_000),
    client.from("listing_submissions")
      .select("id,listing_id,submitter_email,created_at")
      .not("listing_id", "is", null)
      .order("created_at", { ascending: false })
      .limit(5_000),
  ]);
  const error = listingsResult.error || paymentsResult.error || submissionsResult.error;
  if (error) throw new Error(`Listing operations export failed: ${error.message}`);
  return buildListingOperationsRows(listingsResult.data, paymentsResult.data, submissionsResult.data);
}
