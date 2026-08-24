import { getServiceClient, hasDatabaseConfig, mapListing } from "@/lib/data/public-repository";
import { log } from "@/lib/logger";
import { fetchPublicMetadata } from "@/lib/metadata/fetch-metadata";

export interface AdminProviderPayment {
  id: string;
  listingId: string;
  listingName: string;
  listingSlug: string | null;
  provider: string;
  providerOrderId: string | null;
  providerPaymentId: string | null;
  internalReference: string;
  currency: string;
  amount: number;
  targetTotal: number;
  status: string;
  providerStatus: string | null;
  estimatedRank: number | null;
  needsAttention: boolean;
  attentionReason: string | null;
  failureReason: string | null;
  refundAmount: number;
  createdAt: string;
  updatedAt: string;
  authorizedAt: string | null;
  capturedAt: string | null;
  refundedAt: string | null;
  expiresAt: string | null;
}

export interface AdminUnmatchedPaymentEvent {
  id: number;
  paymentId: string | null;
  providerEventId: string;
  eventType: string;
  providerOrderId: string | null;
  providerPaymentId: string | null;
  processingStatus: string;
  errorMessage: string | null;
  receivedAt: string;
  processedAt: string | null;
}

export interface AdminProviderRefundRequest {
  id: string;
  paymentId: string;
  requestReference: string;
  providerRefundId: string | null;
  requestedAmount: number;
  cumulativeTarget: number;
  currency: string;
  status: string;
  providerStatus: string | null;
  needsAttention: boolean;
  attentionReason: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface AdminProviderPaymentLedger {
  payments: AdminProviderPayment[];
  refundRequests: AdminProviderRefundRequest[];
  unmatchedEvents: AdminUnmatchedPaymentEvent[];
  metrics: {
    attempts: number;
    processing: number;
    failed: number;
    captured: number;
    capturedAmount: number;
    capturedToday: number;
    capturedAmountToday: number;
    successRate: number;
    refunded: number;
    refundedAmount: number;
    refundPending: number;
    refundFailed: number;
    needsAttention: number;
  };
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function nullableText(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

export async function getAdminProviderPayments(limit = 250): Promise<AdminProviderPaymentLedger> {
  if (!hasDatabaseConfig()) {
    return {
      payments: [],
      refundRequests: [],
      unmatchedEvents: [],
      metrics: {
        attempts: 0,
        processing: 0,
        failed: 0,
        captured: 0,
        capturedAmount: 0,
        capturedToday: 0,
        capturedAmountToday: 0,
        successRate: 0,
        refunded: 0,
        refundedAmount: 0,
        refundPending: 0,
        refundFailed: 0,
        needsAttention: 0,
      },
    };
  }

  const client = getServiceClient();
  const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 500);
  const indiaNow = new Date(Date.now() + 5.5 * 60 * 60 * 1_000);
  const startOfTodayIndia = new Date(Date.UTC(
    indiaNow.getUTCFullYear(),
    indiaNow.getUTCMonth(),
    indiaNow.getUTCDate(),
  ) - 5.5 * 60 * 60 * 1_000).toISOString();
  const staleReceivedBefore = new Date(Date.now() - 10 * 60 * 1_000).toISOString();
  const [paymentsResult, refundRequestsResult, eventsResult, staleEventsResult, metricsResult] = await Promise.all([
    client
      .from("payments")
      .select("id,listing_id,provider,provider_order_id,provider_payment_id,internal_reference,currency,amount,target_total,status,provider_status,estimated_rank,needs_attention,attention_reason,failure_reason,refund_amount,created_at,updated_at,authorized_at,captured_at,refunded_at,expires_at,listings(display_name,slug,listing_type)")
      .in("provider", ["razorpay", "test"])
      .order("created_at", { ascending: false })
      .limit(safeLimit),
    client
      .from("payment_refund_requests")
      .select("id,payment_id,request_reference,provider_refund_id,requested_amount,cumulative_target,currency,status,provider_status,needs_attention,attention_reason,created_at,updated_at,completed_at")
      .order("created_at", { ascending: false })
      .limit(safeLimit),
    client
      .from("payment_events")
      .select("id,payment_id,provider_event_id,event_type,provider_order_id,provider_payment_id,processing_status,error_message,received_at,processed_at")
      .eq("provider", "razorpay")
      .eq("processing_status", "needs_attention")
      .order("received_at", { ascending: false })
      .limit(safeLimit),
    client
      .from("payment_events")
      .select("id,payment_id,provider_event_id,event_type,provider_order_id,provider_payment_id,processing_status,error_message,received_at,processed_at")
      .eq("provider", "razorpay")
      .eq("processing_status", "received")
      .lt("received_at", staleReceivedBefore)
      .order("received_at", { ascending: false })
      .limit(safeLimit),
    client.rpc("get_razorpay_admin_metrics", { p_since: startOfTodayIndia }),
  ]);
  const error = paymentsResult.error || refundRequestsResult.error || eventsResult.error || staleEventsResult.error || metricsResult.error;
  if (error) throw new Error(`Admin provider payment query failed: ${error.message}`);

  const payments = (paymentsResult.data || []).map((value) => {
    const row = record(value);
    const joinedListing = Array.isArray(row.listings) ? record(row.listings[0]) : record(row.listings);
    return {
      id: String(row.id),
      listingId: String(row.listing_id),
      listingName: String(joinedListing.display_name || row.listing_id),
      listingSlug: nullableText(joinedListing.slug),
      provider: String(row.provider),
      providerOrderId: nullableText(row.provider_order_id),
      providerPaymentId: nullableText(row.provider_payment_id),
      internalReference: String(row.internal_reference),
      currency: String(row.currency),
      amount: Number(row.amount),
      targetTotal: Number(row.target_total),
      status: String(row.status),
      providerStatus: nullableText(row.provider_status),
      estimatedRank: Number.isSafeInteger(Number(row.estimated_rank)) ? Number(row.estimated_rank) : null,
      needsAttention: row.needs_attention === true,
      attentionReason: nullableText(row.attention_reason),
      failureReason: nullableText(row.failure_reason),
      refundAmount: Number(row.refund_amount || 0),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
      authorizedAt: nullableText(row.authorized_at),
      capturedAt: nullableText(row.captured_at),
      refundedAt: nullableText(row.refunded_at),
      expiresAt: nullableText(row.expires_at),
    } satisfies AdminProviderPayment;
  });

  const refundRequests = (refundRequestsResult.data || []).map((value) => {
    const row = record(value);
    const status = String(row.status);
    const updatedAt = String(row.updated_at);
    const staleClaim = status === "claimed" && Date.parse(updatedAt) < Date.now() - 10 * 60 * 1_000;
    return {
      id: String(row.id),
      paymentId: String(row.payment_id),
      requestReference: String(row.request_reference),
      providerRefundId: nullableText(row.provider_refund_id),
      requestedAmount: Number(row.requested_amount),
      cumulativeTarget: Number(row.cumulative_target),
      currency: String(row.currency),
      status,
      providerStatus: nullableText(row.provider_status),
      needsAttention: row.needs_attention === true || status === "ambiguous" || staleClaim,
      attentionReason: nullableText(row.attention_reason) || (staleClaim ? "Refund claim has not reached a durable provider result." : null),
      createdAt: String(row.created_at),
      updatedAt,
      completedAt: nullableText(row.completed_at),
    } satisfies AdminProviderRefundRequest;
  });

  const eventRows = [...(eventsResult.data || []), ...(staleEventsResult.data || [])];
  const unmatchedEvents = [...new Map(eventRows.map((value) => {
    const row = record(value);
    const event = {
      id: Number(row.id),
      paymentId: nullableText(row.payment_id),
      providerEventId: String(row.provider_event_id),
      eventType: String(row.event_type),
      providerOrderId: nullableText(row.provider_order_id),
      providerPaymentId: nullableText(row.provider_payment_id),
      processingStatus: String(row.processing_status),
      errorMessage: nullableText(row.error_message),
      receivedAt: String(row.received_at),
      processedAt: nullableText(row.processed_at),
    } satisfies AdminUnmatchedPaymentEvent;
    return [event.id, event] as const;
  })).values()];

  const metric = record(metricsResult.data);
  const captured = Number(metric.captured || 0);
  const failed = Number(metric.failed || 0);
  const decidedPayments = captured + failed;
  return {
    payments,
    refundRequests,
    unmatchedEvents,
    metrics: {
      attempts: Number(metric.attempts || 0),
      processing: Number(metric.processing || 0),
      failed,
      captured,
      capturedAmount: Number(metric.captured_amount || 0),
      capturedToday: Number(metric.captured_today || 0),
      capturedAmountToday: Number(metric.captured_amount_today || 0),
      successRate: decidedPayments > 0 ? Math.round((captured / decidedPayments) * 10_000) / 100 : 0,
      refunded: Number(metric.refunded || 0),
      refundedAmount: Number(metric.refunded_amount || 0),
      refundPending: Number(metric.refund_pending || 0),
      refundFailed: Number(metric.refund_failed || 0),
      needsAttention: Number(metric.needs_attention || 0),
    },
  };
}

export async function getAdminOverview(search = "") {
  if (!hasDatabaseConfig()) return { listings: [], payments: [], activity: [] };
  const client = getServiceClient();
  let listingsQuery = client.from("listings").select("*, categories(*)").order("updated_at", { ascending: false }).limit(100);
  if (search) listingsQuery = listingsQuery.or(`display_name.ilike.%${search.replace(/[%_,]/g, "")}%,domain.ilike.%${search.replace(/[%_,]/g, "")}%`);
  const [listingsResult, paymentsResult, activityResult] = await Promise.all([
    listingsQuery,
    client.from("payments").select("id,listing_id,provider,provider_order_id,provider_payment_id,currency,amount,status,created_at,captured_at,raw_metadata,listings(display_name)").order("created_at", { ascending: false }).limit(100),
    client.from("moderation_logs").select("id,listing_id,admin_identity,action,reason,created_at,listings(display_name)").order("created_at", { ascending: false }).limit(50),
  ]);
  const error = listingsResult.error || paymentsResult.error || activityResult.error;
  if (error) throw new Error(`Admin query failed: ${error.message}`);
  return { listings: (listingsResult.data || []).map((row) => mapListing(row as Record<string, unknown>)), payments: paymentsResult.data || [], activity: activityResult.data || [] };
}

export async function moderateListing(listingId: string, input: {
  adminIdentity: string;
  status?: "active" | "suspended" | "removed";
  moderationStatus?: "pending" | "approved" | "rejected";
  verified?: boolean;
  categoryId?: string;
  subcategoryId?: string | null;
  reason: string;
  refreshMetadata?: boolean;
}) {
  if (!hasDatabaseConfig()) throw new Error("Database is not configured.");
  const client = getServiceClient();
  let metadata: { title: string; description: string | null; faviconUrl: string | null } | null = null;
  if (input.refreshMetadata) {
    const { data: listing, error: lookupError } = await client
      .from("listings")
      .select("destination_url")
      .eq("id", listingId)
      .single();
    if (lookupError) throw new Error(`Listing lookup failed: ${lookupError.message}`);
    metadata = await fetchPublicMetadata(String(listing.destination_url));
  }

  const { data, error } = await client.rpc("moderate_marketplace_listing", {
    p_listing_id: listingId,
    p_admin_identity: input.adminIdentity,
    p_reason: input.reason,
    p_status: input.status ?? null,
    p_moderation_status: input.moderationStatus ?? null,
    p_verified: input.verified ?? null,
    p_update_category: input.categoryId !== undefined,
    p_category_id: input.categoryId ?? null,
    p_update_subcategory: input.subcategoryId !== undefined,
    p_subcategory_id: input.subcategoryId ?? null,
    p_refresh_metadata: input.refreshMetadata === true,
    p_metadata_display_name: metadata?.title ?? null,
    p_metadata_description: metadata?.description ?? null,
    p_metadata_favicon_url: metadata?.faviconUrl ?? null,
  });
  if (error) throw new Error(`Listing moderation failed: ${error.message}`);
  const action = data && typeof data === "object" && !Array.isArray(data) && typeof data.action === "string"
    ? data.action
    : "listing_reviewed";
  log("info", "moderation_event", { listingId, action });
  return data;
}
