import "server-only";
import { randomUUID } from "node:crypto";
import { getServiceClient, hasDatabaseConfig, mapListing } from "@/lib/data/public-repository";
import { addLocalListing, findDemoListingById, resetLocalListings } from "@/lib/data/fixtures";
import { categories } from "@/config/categories";
import type { Listing, PaymentStatus } from "@/types/domain";
import { getPendingBidById, requireListingApproval } from "@/lib/marketplace/submissions";
import { maxBidMinor, minOpeningBidMinor, rankIncrementMinor } from "@/lib/money";
import { isProductionPaymentDeployment } from "@/lib/payments/env";
import { publishEligibleCapturedListing } from "@/lib/payments/publication";

export interface StoredPayment {
  id: string;
  listingId: string;
  provider: string;
  providerOrderId: string | null;
  providerPaymentId: string | null;
  currency: string;
  amount: number;
  targetTotal: number;
  status: PaymentStatus;
  providerStatus: string | null;
  failureReason: string | null;
  createdAt: string;
  capturedAt: string | null;
  pendingBidId: string | null;
  internalReference: string | null;
  updatedAt: string;
  rawMetadata: Record<string, unknown>;
  refundAmount: number;
  needsAttention: boolean;
  attentionReason: string | null;
  expiresAt: string | null;
}

const localPayments = new Map<string, StoredPayment>();
const localEvents = new Set<string>();
const localEventRecords = new Map<string, Record<string, unknown>>();
let localSettlementQueue: Promise<void> = Promise.resolve();

function assertLocalPaymentFallbackAllowed(): void {
  if (isProductionPaymentDeployment() || process.env.PAYMENT_PROVIDER?.trim().toLowerCase() === "razorpay") {
    throw new Error("A durable database connection is required for Razorpay payments.");
  }
}

function mapPayment(row: Record<string, unknown>): StoredPayment {
  const rawMetadata = row.raw_metadata && typeof row.raw_metadata === "object" && !Array.isArray(row.raw_metadata)
    ? row.raw_metadata as Record<string, unknown>
    : {};
  return {
    id: String(row.id), listingId: String(row.listing_id), provider: String(row.provider), providerOrderId: row.provider_order_id ? String(row.provider_order_id) : null,
    providerPaymentId: row.provider_payment_id ? String(row.provider_payment_id) : null, currency: String(row.currency), amount: Number(row.amount),
    targetTotal: Number(row.target_total), status: row.status as PaymentStatus, createdAt: String(row.created_at), capturedAt: row.captured_at ? String(row.captured_at) : null,
    providerStatus: typeof row.provider_status === "string" ? row.provider_status : null,
    failureReason: typeof row.failure_reason === "string" ? row.failure_reason : null,
    pendingBidId: row.pending_bid_id ? String(row.pending_bid_id) : null,
    internalReference: row.internal_reference ? String(row.internal_reference) : null,
    updatedAt: String(row.updated_at || row.created_at),
    rawMetadata,
    refundAmount: Number(row.refunded_amount || row.refund_amount || rawMetadata.refunded_amount || 0),
    needsAttention: row.needs_attention === true || rawMetadata.needs_attention === true,
    attentionReason: typeof row.attention_reason === "string"
      ? row.attention_reason
      : typeof rawMetadata.attention_reason === "string" ? rawMetadata.attention_reason : null,
    expiresAt: typeof row.expires_at === "string" ? row.expires_at : null,
  };
}

function record(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  if (Array.isArray(value)) return record(value[0]);
  return {};
}

function requiredText(row: Record<string, unknown>, key: string): string {
  const value = row[key];
  if (typeof value !== "string" || !value.trim()) throw new Error(`Payment database returned an invalid ${key}.`);
  return value;
}

function requiredAmount(row: Record<string, unknown>, key: string): number {
  const value = Number(row[key]);
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`Payment database returned an invalid ${key}.`);
  return value;
}

export interface RazorpayPaymentAttempt {
  duplicate: boolean;
  paymentId: string;
  pendingBidId: string;
  internalReference: string;
  amount: number;
  currency: string;
  currentTotal: number;
  targetTotal: number;
  estimatedRank: number | null;
  status: string;
  providerOrderId: string | null;
  expiresAt: string | null;
  needsAttention: boolean;
  attentionReason: string | null;
  listingId: string;
  listingType: string;
}

export interface RazorpayFulfillmentResult {
  duplicate?: boolean;
  payment_id?: string;
  pending_bid_id?: string;
  listing_id?: string;
  new_total?: number;
  rank?: number;
  category_rank?: number;
  visible?: boolean;
  ranking_credited?: boolean;
  requires_refund?: boolean;
  reason?: string | null;
  status?: string;
  [key: string]: unknown;
}

export async function createRazorpayPaymentAttempt(pendingBidId: string, estimatedRank?: number | null): Promise<RazorpayPaymentAttempt> {
  if (!hasDatabaseConfig()) {
    assertLocalPaymentFallbackAllowed();
    const view = await getPendingBidById(pendingBidId, true);
    if (!view) throw new Error("Pending bid not found.");
    const pending = view.pendingBid;
    if (pending.status !== "AWAITING_PAYMENT" && pending.status !== "CREATED") throw new Error("This bid is not awaiting payment.");
    const existing = [...localPayments.values()].find((payment) => payment.pendingBidId === pendingBidId);
    if (existing) {
      return {
        duplicate: true,
        paymentId: existing.id,
        pendingBidId,
        internalReference: existing.internalReference || pending.paymentReference,
        amount: existing.amount,
        currency: existing.currency,
        currentTotal: view.listing.allTimeTotal,
        targetTotal: existing.targetTotal,
        estimatedRank: existing.rawMetadata.estimated_rank ? Number(existing.rawMetadata.estimated_rank) : view.estimatedRank,
        status: existing.status,
        providerOrderId: existing.providerOrderId,
        expiresAt: null,
        needsAttention: existing.rawMetadata.needs_attention === true,
        attentionReason: typeof existing.rawMetadata.attention_reason === "string" ? existing.rawMetadata.attention_reason : null,
        listingId: view.listing.id,
        listingType: view.listing.listingType,
      };
    }
    const now = new Date().toISOString();
    const payment: StoredPayment = {
      id: randomUUID(),
      listingId: pending.listingId,
      provider: process.env.PAYMENT_PROVIDER === "test" ? "test" : "razorpay",
      providerOrderId: null,
      providerPaymentId: null,
      currency: pending.currency,
      amount: pending.amount,
      targetTotal: pending.targetTotal,
      status: "pending",
      providerStatus: "created",
      failureReason: null,
      createdAt: now,
      capturedAt: null,
      pendingBidId,
      internalReference: pending.paymentReference,
      updatedAt: now,
      rawMetadata: { estimated_rank: estimatedRank ?? view.estimatedRank },
      refundAmount: 0,
      needsAttention: false,
      attentionReason: null,
      expiresAt: null,
    };
    localPayments.set(payment.id, payment);
    return {
      duplicate: false,
      paymentId: payment.id,
      pendingBidId,
      internalReference: pending.paymentReference,
      amount: pending.amount,
      currency: pending.currency,
      currentTotal: view.listing.allTimeTotal,
      targetTotal: pending.targetTotal,
      estimatedRank: estimatedRank ?? view.estimatedRank,
      status: payment.status,
      providerOrderId: null,
      expiresAt: null,
      needsAttention: false,
      attentionReason: null,
      listingId: view.listing.id,
      listingType: view.listing.listingType,
    };
  }
  const { data, error } = await getServiceClient().rpc("create_razorpay_payment_attempt", {
    p_pending_bid_id: pendingBidId,
    p_min_opening_amount: minOpeningBidMinor(),
    p_rank_increment: rankIncrementMinor(),
    p_max_amount: maxBidMinor(),
    p_estimated_rank: estimatedRank ?? null,
  });
  if (error) throw new Error(`Could not initialize payment: ${error.message}`);
  const row = record(data);
  const rank = row.estimated_rank == null ? null : Number(row.estimated_rank);
  return {
    duplicate: row.duplicate === true,
    paymentId: requiredText(row, "payment_id"),
    pendingBidId: requiredText(row, "pending_bid_id"),
    internalReference: requiredText(row, "internal_reference"),
    amount: requiredAmount(row, "amount"),
    currency: requiredText(row, "currency").toUpperCase(),
    currentTotal: Number(row.current_total || 0),
    targetTotal: requiredAmount(row, "target_total"),
    estimatedRank: Number.isSafeInteger(rank) && (rank as number) > 0 ? rank : null,
    status: requiredText(row, "status"),
    providerOrderId: typeof row.provider_order_id === "string" && row.provider_order_id ? row.provider_order_id : null,
    expiresAt: typeof row.expires_at === "string" ? row.expires_at : null,
    needsAttention: row.needs_attention === true,
    attentionReason: typeof row.attention_reason === "string" && row.attention_reason ? row.attention_reason : null,
    listingId: requiredText(row, "listing_id"),
    listingType: requiredText(row, "listing_type"),
  };
}

export async function attachRazorpayOrder(input: {
  paymentId: string;
  providerOrderId: string;
  amount: number;
  currency: string;
  receipt: string;
}): Promise<Record<string, unknown>> {
  if (!hasDatabaseConfig()) {
    assertLocalPaymentFallbackAllowed();
    const payment = localPayments.get(input.paymentId);
    if (!payment) throw new Error("Payment not found.");
    if (payment.providerOrderId && payment.providerOrderId !== input.providerOrderId) throw new Error("A different payment order is already attached.");
    if (payment.amount !== input.amount || payment.currency.toUpperCase() !== input.currency.toUpperCase() || payment.internalReference !== input.receipt) {
      payment.rawMetadata = { ...payment.rawMetadata, needs_attention: true, attention_reason: "provider_order_mismatch" };
      return { payment_id: payment.id, provider_order_id: null, needs_attention: true, attention_reason: "provider_order_mismatch" };
    }
    payment.providerOrderId = input.providerOrderId;
    payment.providerStatus = "created";
    payment.updatedAt = new Date().toISOString();
    return { duplicate: false, payment_id: payment.id, provider_order_id: input.providerOrderId, internal_reference: input.receipt, amount: input.amount, currency: input.currency, status: payment.status };
  }
  const { data, error } = await getServiceClient().rpc("attach_razorpay_order", {
    p_payment_id: input.paymentId,
    p_provider_order_id: input.providerOrderId,
    p_amount: input.amount,
    p_currency: input.currency,
    p_receipt: input.receipt,
  });
  if (error) throw new Error(`Could not attach payment order: ${error.message}`);
  return record(data);
}

export async function markRazorpayPaymentAttention(input: { paymentId: string; reason: string; details?: Record<string, unknown> }): Promise<Record<string, unknown>> {
  if (!hasDatabaseConfig()) {
    assertLocalPaymentFallbackAllowed();
    const payment = localPayments.get(input.paymentId);
    if (!payment) throw new Error("Payment not found.");
    payment.rawMetadata = { ...payment.rawMetadata, needs_attention: true, attention_reason: input.reason, attention_details: input.details || {} };
    payment.needsAttention = true;
    payment.attentionReason = input.reason;
    payment.updatedAt = new Date().toISOString();
    return { payment_id: payment.id, needs_attention: true, attention_reason: input.reason };
  }
  const { data, error } = await getServiceClient().rpc("mark_razorpay_payment_attention", {
    p_payment_id: input.paymentId,
    p_reason: input.reason,
    p_details: input.details || {},
  });
  if (error) throw new Error(`Could not flag payment for reconciliation: ${error.message}`);
  return record(data);
}

export async function recordRazorpayPaymentEvent(input: {
  providerEventId: string;
  eventType: string;
  payloadHash: string;
  providerOrderId?: string | null;
  providerPaymentId?: string | null;
  amount?: number | null;
  currency?: string | null;
  providerStatus?: string | null;
  errorMessage?: string | null;
}): Promise<Record<string, unknown>> {
  if (!hasDatabaseConfig()) {
    assertLocalPaymentFallbackAllowed();
    const existing = localEventRecords.get(input.providerEventId);
    if (existing) return { ...existing, duplicate: true };
    const result = { duplicate: false, processing_status: "received", needs_attention: false, status: "pending" };
    localEventRecords.set(input.providerEventId, result);
    const payment = input.providerOrderId
      ? [...localPayments.values()].find((candidate) => candidate.providerOrderId === input.providerOrderId)
      : null;
    if (payment && payment.status === "pending") {
      payment.providerStatus = input.providerStatus ?? payment.providerStatus;
      payment.failureReason = input.providerStatus === "failed" ? input.errorMessage ?? "Provider reported a failed payment." : null;
      payment.updatedAt = new Date().toISOString();
    }
    return result;
  }
  const { data, error } = await getServiceClient().rpc("record_razorpay_payment_event", {
    p_provider_event_id: input.providerEventId,
    p_event_type: input.eventType,
    p_payload_hash: input.payloadHash,
    p_provider_order_id: input.providerOrderId ?? null,
    p_provider_payment_id: input.providerPaymentId ?? null,
    p_amount: input.amount ?? null,
    p_currency: input.currency ?? null,
    p_provider_status: input.providerStatus ?? null,
    p_error_message: input.errorMessage?.slice(0, 500) ?? null,
  });
  if (error) throw new Error(`Could not durably record payment event: ${error.message}`);
  return record(data);
}

export async function fulfillRazorpayCapturedPayment(input: {
  paymentId: string;
  providerOrderId: string;
  providerPaymentId: string;
  amount: number;
  currency: string;
  providerEventId: string;
  eventType: "payment.captured" | "order.paid" | "checkout.verified" | "reconciliation.captured";
  payloadHash: string;
}): Promise<RazorpayFulfillmentResult> {
  if (!hasDatabaseConfig()) {
    assertLocalPaymentFallbackAllowed();
    return fulfillPayment({
      paymentId: input.paymentId,
      providerPaymentId: input.providerPaymentId,
      providerEventId: input.providerEventId,
      eventType: input.eventType,
      payloadHash: input.payloadHash,
    }) as Promise<RazorpayFulfillmentResult>;
  }
  const { data, error } = await getServiceClient().rpc("fulfill_razorpay_captured_payment", {
    p_payment_id: input.paymentId,
    p_provider_order_id: input.providerOrderId,
    p_provider_payment_id: input.providerPaymentId,
    p_amount: input.amount,
    p_currency: input.currency,
    p_provider_event_id: input.providerEventId,
    p_event_type: input.eventType,
    p_payload_hash: input.payloadHash,
  });
  if (error) throw new Error(`Payment fulfillment failed: ${error.message}`);
  return publishEligibleCapturedListing(record(data) as RazorpayFulfillmentResult);
}

export async function reconcileRazorpayRefund(input: {
  paymentId: string;
  providerOrderId: string;
  providerPaymentId: string;
  providerRefundId: string;
  refundAmount: number;
  cumulativeRefundAmount: number;
  currency: string;
  requestReference?: string | null;
  providerEventId: string;
  payloadHash: string;
}): Promise<Record<string, unknown>> {
  if (!hasDatabaseConfig()) throw new Error("Database is not configured.");
  const { data, error } = await getServiceClient().rpc("reconcile_razorpay_refund", {
    p_payment_id: input.paymentId,
    p_provider_order_id: input.providerOrderId,
    p_provider_payment_id: input.providerPaymentId,
    p_provider_refund_id: input.providerRefundId,
    p_refund_amount: input.refundAmount,
    p_cumulative_refund_amount: input.cumulativeRefundAmount,
    p_currency: input.currency,
    p_request_reference: input.requestReference ?? null,
    p_provider_event_id: input.providerEventId,
    p_payload_hash: input.payloadHash,
  });
  if (error) throw new Error(`Refund reconciliation failed: ${error.message}`);
  return record(data);
}

export async function reconcileRazorpayFailedRefund(input: {
  paymentId: string;
  providerOrderId: string;
  providerPaymentId: string;
  providerRefundId: string;
  refundAmount: number;
  currency: string;
  requestReference?: string | null;
  providerEventId: string;
  payloadHash: string;
}): Promise<Record<string, unknown>> {
  if (!hasDatabaseConfig()) throw new Error("Database is not configured.");
  const { data, error } = await getServiceClient().rpc("reconcile_razorpay_failed_refund", {
    p_payment_id: input.paymentId,
    p_provider_order_id: input.providerOrderId,
    p_provider_payment_id: input.providerPaymentId,
    p_provider_refund_id: input.providerRefundId,
    p_refund_amount: input.refundAmount,
    p_currency: input.currency,
    p_provider_event_id: input.providerEventId,
    p_payload_hash: input.payloadHash,
    p_request_reference: input.requestReference ?? null,
  });
  if (error) throw new Error(`Failed-refund reconciliation failed: ${error.message}`);
  return record(data);
}

export async function claimRazorpayRefundRequest(input: {
  paymentId: string;
  requestedAmount?: number | null;
  reason?: string | null;
}): Promise<Record<string, unknown>> {
  if (!hasDatabaseConfig()) throw new Error("Database is not configured.");
  const { data, error } = await getServiceClient().rpc("claim_razorpay_refund_request", {
    p_payment_id: input.paymentId,
    p_requested_amount: input.requestedAmount ?? null,
    p_reason: input.reason ?? null,
  });
  if (error) throw new Error(`Could not claim refund request: ${error.message}`);
  return record(data);
}

export async function updateRazorpayRefundRequest(input: {
  requestId: string;
  providerRefundId?: string | null;
  status?: "pending" | "ambiguous" | "failed" | "processed";
  errorMessage?: string | null;
  details?: Record<string, unknown> | null;
}): Promise<Record<string, unknown>> {
  if (!hasDatabaseConfig()) throw new Error("Database is not configured.");
  const { data, error } = await getServiceClient().rpc("update_razorpay_refund_request", {
    p_request_id: input.requestId,
    p_provider_refund_id: input.providerRefundId ?? null,
    p_status: input.status ?? "pending",
    p_error_message: input.errorMessage?.slice(0, 500) ?? null,
    p_details: input.details ?? null,
  });
  if (error) throw new Error(`Could not update refund request: ${error.message}`);
  return record(data);
}

export async function expireRazorpayPaymentAttempt(input: {
  paymentId: string;
  reconciledOrderStatus: "created_no_payments" | "attempted_no_captured_payments" | "expired_no_captured_payments" | "order_not_found_by_receipt";
  providerEventId: string;
  payloadHash: string;
}): Promise<Record<string, unknown>> {
  if (!hasDatabaseConfig()) throw new Error("Database is not configured.");
  const { data, error } = await getServiceClient().rpc("expire_razorpay_payment_attempt", {
    p_payment_id: input.paymentId,
    p_reconciled_order_status: input.reconciledOrderStatus,
    p_provider_event_id: input.providerEventId,
    p_payload_hash: input.payloadHash,
  });
  if (error) throw new Error(`Could not expire payment attempt: ${error.message}`);
  return record(data);
}

export async function createListingForCheckout(input: {
  canonicalKey: string; destinationUrl: string; domain: string; slug: string; displayName: string; description: string | null; faviconUrl: string | null; categoryId: string;
}): Promise<Listing> {
  if (!hasDatabaseConfig()) {
    assertLocalPaymentFallbackAllowed();
    const now = new Date().toISOString();
    const category = categories.find((item) => item.id === input.categoryId) || categories.at(-1)!;
    return addLocalListing({
      id: randomUUID(), canonicalKey: input.canonicalKey, destinationUrl: input.destinationUrl, domain: input.domain, slug: input.slug,
      displayName: input.displayName, description: input.description, faviconUrl: input.faviconUrl, categoryId: input.categoryId, category,
      listingType: input.canonicalKey.startsWith("x:") ? "creator" : "website",
      subcategoryId: null, subcategory: null, brandId: null, brand: null, product: null, primaryImageUrl: null,
      verified: false, moderationStatus: requireListingApproval() ? "pending" : "approved", legacyMigrated: false,
      allTimeTotal: 0, todayTotal: 0, clickCount: 0, createdAt: now, updatedAt: now, lastBidAt: null, rankAchievedAt: now, status: "active",
    });
  }
  const client = getServiceClient();
  const { error: insertError } = await client.from("listings").upsert(
    {
      canonical_key: input.canonicalKey, destination_url: input.destinationUrl, domain: input.domain, slug: input.slug,
      display_name: input.displayName, description: input.description, favicon_url: input.faviconUrl, category_id: input.categoryId,
      listing_type: input.canonicalKey.startsWith("x:") ? "creator" : "website",
      moderation_status: requireListingApproval() ? "pending" : "approved",
      legacy_migrated: false,
    },
    { onConflict: "canonical_key", ignoreDuplicates: true },
  );
  if (insertError) throw new Error(`Could not create listing: ${insertError.message}`);
  const { data, error } = await client.from("listings").select("*, categories(*)").eq("canonical_key", input.canonicalKey).single();
  if (error) throw new Error(`Could not load listing: ${error.message}`);
  return mapListing(data as Record<string, unknown>);
}

export async function createPendingPayment(input: Omit<StoredPayment,
  "id" | "status" | "createdAt" | "capturedAt" | "providerPaymentId" | "pendingBidId" | "internalReference" | "updatedAt" | "rawMetadata" | "refundAmount"
  | "providerStatus" | "failureReason"
  | "needsAttention" | "attentionReason"
  | "expiresAt"
>): Promise<StoredPayment> {
  if (!hasDatabaseConfig()) {
    assertLocalPaymentFallbackAllowed();
    const now = new Date().toISOString();
    const payment: StoredPayment = {
      ...input, id: randomUUID(), status: "pending", providerPaymentId: null, createdAt: now, capturedAt: null,
      providerStatus: "created", failureReason: null,
      pendingBidId: null, internalReference: null, updatedAt: now, rawMetadata: {},
      refundAmount: 0,
      needsAttention: false,
      attentionReason: null,
      expiresAt: null,
    };
    localPayments.set(payment.id, payment);
    return payment;
  }
  const { data, error } = await getServiceClient().from("payments").insert({
    listing_id: input.listingId, provider: input.provider, provider_order_id: input.providerOrderId, currency: input.currency,
    amount: input.amount, target_total: input.targetTotal, status: "pending", raw_metadata: {},
  }).select("*").single();
  if (error) throw new Error(`Could not create payment: ${error.message}`);
  return mapPayment(data as Record<string, unknown>);
}

export async function getPaymentById(id: string): Promise<StoredPayment | null> {
  if (!hasDatabaseConfig()) {
    assertLocalPaymentFallbackAllowed();
    return localPayments.get(id) || null;
  }
  const { data, error } = await getServiceClient().from("payments").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`Payment lookup failed: ${error.message}`);
  return data ? mapPayment(data as Record<string, unknown>) : null;
}

export async function getPaymentByOrderId(orderId: string): Promise<StoredPayment | null> {
  if (!hasDatabaseConfig()) {
    assertLocalPaymentFallbackAllowed();
    return [...localPayments.values()].find((payment) => payment.providerOrderId === orderId) || null;
  }
  const { data, error } = await getServiceClient().from("payments").select("*").eq("provider_order_id", orderId).maybeSingle();
  if (error) throw new Error(`Payment lookup failed: ${error.message}`);
  return data ? mapPayment(data as Record<string, unknown>) : null;
}

export async function getExpiredRazorpayPaymentAttempts(limit = 25): Promise<StoredPayment[]> {
  if (!hasDatabaseConfig()) {
    assertLocalPaymentFallbackAllowed();
    return [];
  }
  const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 100);
  const { data, error } = await getServiceClient()
    .from("payments")
    .select("*")
    .eq("provider", "razorpay")
    .eq("status", "pending")
    .not("provider_order_id", "is", null)
    .lte("expires_at", new Date().toISOString())
    .order("expires_at", { ascending: true })
    .limit(safeLimit);
  if (error) throw new Error(`Expired payment lookup failed: ${error.message}`);
  return (data || []).map((row) => mapPayment(row as Record<string, unknown>));
}

export async function fulfillPayment(input: { paymentId: string; providerPaymentId: string; providerEventId: string; eventType: string; payloadHash: string }) {
  if (!hasDatabaseConfig()) {
    assertLocalPaymentFallbackAllowed();
    let result: { duplicate: boolean; newTotal?: number } = { duplicate: false };
    localSettlementQueue = localSettlementQueue.then(async () => {
      const payment = localPayments.get(input.paymentId);
      if (!payment) throw new Error("Payment not found.");
      if (localEvents.has(input.providerEventId) || payment.status === "captured") { result = { duplicate: true }; return; }
      localEvents.add(input.providerEventId);
      const listing = findDemoListingById(payment.listingId);
      if (!listing) throw new Error("Listing not found.");
      const now = new Date().toISOString();
      payment.status = "captured"; payment.providerStatus = "captured"; payment.failureReason = null; payment.providerPaymentId = input.providerPaymentId; payment.capturedAt = now; payment.updatedAt = now;
      listing.allTimeTotal += payment.amount; listing.todayTotal += payment.amount; listing.lastBidAt = now; listing.rankAchievedAt = now; listing.updatedAt = now;
      result = { duplicate: false, newTotal: listing.allTimeTotal };
    });
    await localSettlementQueue;
    return result;
  }
  throw new Error("The legacy test settlement path is disabled for database-backed payments.");
}

export function resetLocalPaymentState() {
  localPayments.clear(); localEvents.clear(); localEventRecords.clear(); resetLocalListings(); localSettlementQueue = Promise.resolve();
}
