import { randomUUID } from "node:crypto";
import { getServiceClient, hasDatabaseConfig, mapListing } from "@/lib/data/public-repository";
import { addLocalListing, findDemoListingById, resetLocalListings } from "@/lib/data/fixtures";
import { categories } from "@/config/categories";
import type { Listing, PaymentStatus } from "@/types/domain";

export interface StoredPayment {
  id: string;
  listingId: string;
  provider: string;
  providerOrderId: string;
  providerPaymentId: string | null;
  currency: string;
  amount: number;
  targetTotal: number;
  status: PaymentStatus;
  createdAt: string;
  capturedAt: string | null;
}

const localPayments = new Map<string, StoredPayment>();
const localEvents = new Set<string>();
let localSettlementQueue: Promise<void> = Promise.resolve();

function mapPayment(row: Record<string, unknown>): StoredPayment {
  return {
    id: String(row.id), listingId: String(row.listing_id), provider: String(row.provider), providerOrderId: String(row.provider_order_id),
    providerPaymentId: row.provider_payment_id ? String(row.provider_payment_id) : null, currency: String(row.currency), amount: Number(row.amount),
    targetTotal: Number(row.target_total), status: row.status as PaymentStatus, createdAt: String(row.created_at), capturedAt: row.captured_at ? String(row.captured_at) : null,
  };
}

export async function createListingForCheckout(input: {
  canonicalKey: string; destinationUrl: string; domain: string; slug: string; displayName: string; description: string | null; faviconUrl: string | null; categoryId: string;
}): Promise<Listing> {
  if (!hasDatabaseConfig()) {
    if (process.env.NODE_ENV === "production") throw new Error("A database connection is required to accept bids.");
    const now = new Date().toISOString();
    const category = categories.find((item) => item.id === input.categoryId) || categories.at(-1)!;
    return addLocalListing({
      id: randomUUID(), canonicalKey: input.canonicalKey, destinationUrl: input.destinationUrl, domain: input.domain, slug: input.slug,
      displayName: input.displayName, description: input.description, faviconUrl: input.faviconUrl, categoryId: input.categoryId, category,
      allTimeTotal: 0, todayTotal: 0, clickCount: 0, createdAt: now, updatedAt: now, lastBidAt: null, rankAchievedAt: now, status: "active",
    });
  }
  const client = getServiceClient();
  const { error: insertError } = await client.from("listings").upsert(
    {
      canonical_key: input.canonicalKey, destination_url: input.destinationUrl, domain: input.domain, slug: input.slug,
      display_name: input.displayName, description: input.description, favicon_url: input.faviconUrl, category_id: input.categoryId,
    },
    { onConflict: "canonical_key", ignoreDuplicates: true },
  );
  if (insertError) throw new Error(`Could not create listing: ${insertError.message}`);
  const { data, error } = await client.from("listings").select("*, categories(*)").eq("canonical_key", input.canonicalKey).single();
  if (error) throw new Error(`Could not load listing: ${error.message}`);
  return mapListing(data as Record<string, unknown>);
}

export async function createPendingPayment(input: Omit<StoredPayment, "id" | "status" | "createdAt" | "capturedAt" | "providerPaymentId">): Promise<StoredPayment> {
  if (!hasDatabaseConfig()) {
    if (process.env.NODE_ENV === "production") throw new Error("Database is not configured.");
    const payment: StoredPayment = { ...input, id: randomUUID(), status: "pending", providerPaymentId: null, createdAt: new Date().toISOString(), capturedAt: null };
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
  if (!hasDatabaseConfig()) return localPayments.get(id) || null;
  const { data, error } = await getServiceClient().from("payments").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`Payment lookup failed: ${error.message}`);
  return data ? mapPayment(data as Record<string, unknown>) : null;
}

export async function getPaymentByOrderId(orderId: string): Promise<StoredPayment | null> {
  if (!hasDatabaseConfig()) return [...localPayments.values()].find((payment) => payment.providerOrderId === orderId) || null;
  const { data, error } = await getServiceClient().from("payments").select("*").eq("provider_order_id", orderId).maybeSingle();
  if (error) throw new Error(`Payment lookup failed: ${error.message}`);
  return data ? mapPayment(data as Record<string, unknown>) : null;
}

export async function fulfillPayment(input: { paymentId: string; providerPaymentId: string; providerEventId: string; eventType: string; payloadHash: string }) {
  if (!hasDatabaseConfig()) {
    let result: { duplicate: boolean; newTotal?: number } = { duplicate: false };
    localSettlementQueue = localSettlementQueue.then(async () => {
      const payment = localPayments.get(input.paymentId);
      if (!payment) throw new Error("Payment not found.");
      if (localEvents.has(input.providerEventId) || payment.status === "captured") { result = { duplicate: true }; return; }
      localEvents.add(input.providerEventId);
      const listing = findDemoListingById(payment.listingId);
      if (!listing) throw new Error("Listing not found.");
      const now = new Date().toISOString();
      payment.status = "captured"; payment.providerPaymentId = input.providerPaymentId; payment.capturedAt = now;
      listing.allTimeTotal += payment.amount; listing.todayTotal += payment.amount; listing.lastBidAt = now; listing.rankAchievedAt = now; listing.updatedAt = now;
      result = { duplicate: false, newTotal: listing.allTimeTotal };
    });
    await localSettlementQueue;
    return result;
  }
  const { data, error } = await getServiceClient().rpc("fulfill_payment", {
    p_payment_id: input.paymentId, p_provider_payment_id: input.providerPaymentId, p_provider_event_id: input.providerEventId,
    p_event_type: input.eventType, p_payload_hash: input.payloadHash,
  });
  if (error) throw new Error(`Payment fulfillment failed: ${error.message}`);
  return data;
}

export function resetLocalPaymentState() {
  localPayments.clear(); localEvents.clear(); resetLocalListings(); localSettlementQueue = Promise.resolve();
}

export async function refundPayment(input: { paymentId: string; providerEventId: string; payloadHash: string }) {
  if (!hasDatabaseConfig()) throw new Error("Database is not configured.");
  const { data, error } = await getServiceClient().rpc("refund_payment", {
    p_payment_id: input.paymentId, p_provider_event_id: input.providerEventId, p_payload_hash: input.payloadHash,
  });
  if (error) throw new Error(`Refund reconciliation failed: ${error.message}`);
  return data;
}
