import { createHash, randomUUID } from "node:crypto";
import { isIP } from "node:net";
import { createPaymentReference } from "@/lib/payments/reference";
import { calculatePayableDelta, estimateRank } from "@/lib/ranking";
import { parseOptionalInrPrice, parseWholeUnits, unitsToMinor } from "@/lib/money";
import {
  getCategory,
  getLeaderboard,
  getListingById,
  getListingBySlug,
  getListingStats,
  getServiceClient,
  getSubcategory,
  hasDatabaseConfig,
  mapListing,
} from "@/lib/data/public-repository";
import {
  addLocalBrand,
  addLocalListing,
  findDemoBrandBySlug,
  findDemoListingById,
} from "@/lib/data/fixtures";
import {
  claimStagedProductImage,
  finalizeProductImageClaim,
  getLocalUpload,
  releaseProductImageClaim,
  type ProductImageClaim,
} from "@/lib/storage";
import { isPublicIp } from "@/lib/security/ip";
import { resolveSubmissionCommit, SubmissionCommitAbsentError } from "@/lib/marketplace/submission-commit";
import type {
  BrandProfile,
  Listing,
  ListingSubmission,
  ListingType,
  PendingBid,
  PendingBidStatus,
  ProductDetails,
} from "@/types/domain";

export interface MarketplaceSubmissionInput {
  listingType: ListingType;
  productName: string;
  brandName?: string;
  categorySlug: string;
  subcategorySlug?: string;
  shortDescription: string;
  longDescription?: string;
  productImageUrl?: string;
  productImagePath?: string;
  productUrl?: string;
  sellerUrl?: string;
  instagramUrl?: string;
  amazonUrl?: string;
  flipkartUrl?: string;
  websiteUrl?: string;
  contactDestination?: string;
  price?: string | number;
  discountedPrice?: string | number;
  availabilityStatus?: string;
  location?: string;
  shippingIndia?: boolean;
  bidTargetInr: string | number;
  email: string;
  phone?: string;
  /** Server-derived canonical identity used by the compact website/X bid flow. */
  canonicalKey?: string;
}

export interface MarketplaceBoostInput {
  listingSlug: string;
  bidTargetInr: string | number;
  email: string;
  phone?: string;
}

export interface PendingBidView {
  pendingBid: PendingBid;
  listing: Listing;
  payment: PendingBidPaymentView | null;
  rankingCredited: boolean | null;
  requiresRefund: boolean;
  estimatedRank: number;
}

export interface PendingBidPaymentView {
  paymentId: string;
  orderId: string | null;
  keyId: string;
  currency: string;
  amount: number;
  status: string;
  capturedAt: string | null;
  newTotal: number | null;
  currentRank: number | null;
  categoryRank: number | null;
  rankingCredited: boolean | null;
  requiresRefund: boolean;
  moderationStatus: Listing["moderationStatus"];
  statusUrl: string;
  isTest: boolean;
  isSimulated: boolean;
  internalReference: string;
}

type LocalState = {
  submissions: Map<string, ListingSubmission>;
  pendingBids: Map<string, PendingBid>;
};

const globalState = globalThis as typeof globalThis & { __bestBoliMarketplace?: LocalState };
const localState: LocalState = globalState.__bestBoliMarketplace ??= {
  submissions: new Map<string, ListingSubmission>(),
  pendingBids: new Map<string, PendingBid>(),
};

export function requireListingApproval(): boolean {
  return process.env.REQUIRE_LISTING_APPROVAL !== "false";
}

export async function createMarketplaceSubmission(input: MarketplaceSubmissionInput): Promise<PendingBidView> {
  validateMarketplaceSubmission(input);
  if (input.listingType === "product") await validateStoredProductImage(input.productImagePath, input.productImageUrl);
  const [category, board] = await Promise.all([getCategory(input.categorySlug), getLeaderboard("all-time", 1)]);
  if (!category?.active) throw new Error("Choose an active category.");
  const subcategory = input.subcategorySlug ? await getSubcategory(category.id, input.subcategorySlug) : null;
  if (input.listingType === "product" && !subcategory) throw new Error("Choose a valid subcategory.");
  if (input.subcategorySlug && !subcategory) throw new Error("The selected subcategory does not belong to this category.");

  const targetTotal = unitsToMinor(parseWholeUnits(input.bidTargetInr));
  const amount = calculatePayableDelta(0, targetTotal, true);
  const price = parseOptionalInrPrice(input.price);
  const discountedPrice = parseOptionalInrPrice(input.discountedPrice);
  if (price !== null && discountedPrice !== null && discountedPrice > price) throw new Error("Discounted price cannot exceed the regular price.");
  const destinationUrl = chooseDestination(input);
  const brandName = cleanName(input.brandName || (input.listingType === "brand" ? input.productName : ""));
  const normalizedBrand = normalizeBrandName(brandName);
  const canonicalKey = input.canonicalKey || canonicalKeyFor(input.listingType, input.productName, normalizedBrand, destinationUrl);
  const slug = stableSlug(input.productName, canonicalKey);
  const paymentReference = createPaymentReference();
  const requireApproval = requireListingApproval();

  let pendingBid: PendingBid;
  let listing: Listing;
  if (!hasDatabaseConfig()) {
    if (process.env.NODE_ENV === "production") throw new Error("The production database is not configured.");
    const now = new Date().toISOString();
    let brand: BrandProfile | null = null;
    if (brandName) {
      const brandSlug = stableBrandSlug(brandName);
      brand = findDemoBrandBySlug(brandSlug) || addLocalBrand({
        id: randomUUID(),
        slug: brandSlug,
        name: brandName,
        normalizedName: normalizedBrand,
        description: null,
        logoUrl: null,
        websiteUrl: input.websiteUrl || null,
        instagramUrl: input.instagramUrl || null,
        verified: false,
        createdAt: now,
        updatedAt: now,
      });
    }
    const listingId = randomUUID();
    const product: ProductDetails | null = input.listingType === "product" ? {
      listingId,
      productName: cleanName(input.productName),
      brandName: brand?.name || brandName || null,
      longDescription: cleanOptional(input.longDescription),
      productImageUrl: input.productImageUrl!,
      additionalImages: [],
      productUrl: cleanOptional(input.productUrl),
      sellerUrl: cleanOptional(input.sellerUrl),
      instagramUrl: cleanOptional(input.instagramUrl),
      amazonUrl: cleanOptional(input.amazonUrl),
      flipkartUrl: cleanOptional(input.flipkartUrl),
      websiteUrl: cleanOptional(input.websiteUrl),
      contactDestination: cleanOptional(input.contactDestination),
      price,
      discountedPrice,
      currency: "INR",
      availabilityStatus: cleanOptional(input.availabilityStatus),
      location: cleanOptional(input.location),
      shippingIndia: input.shippingIndia !== false,
    } : null;
    listing = addLocalListing({
      id: listingId,
      canonicalKey,
      destinationUrl,
      domain: httpDomain(destinationUrl),
      slug,
      displayName: cleanName(input.productName),
      description: cleanOptional(input.shortDescription),
      faviconUrl: null,
      listingType: input.listingType,
      categoryId: category.id,
      category,
      subcategoryId: subcategory?.id || null,
      subcategory,
      brandId: brand?.id || null,
      brand,
      product,
      primaryImageUrl: input.productImageUrl || null,
      verified: false,
      moderationStatus: requireApproval ? "pending" : "approved",
      legacyMigrated: false,
      allTimeTotal: 0,
      todayTotal: 0,
      clickCount: 0,
      createdAt: now,
      updatedAt: now,
      lastBidAt: null,
      rankAchievedAt: now,
      status: "active",
    });
    const submission: ListingSubmission = {
      id: randomUUID(),
      listingId,
      listingType: input.listingType,
      submitterEmail: input.email.trim().toLowerCase(),
      submitterPhone: cleanOptional(input.phone),
      status: "payment_pending",
      createdAt: now,
      updatedAt: now,
    };
    localState.submissions.set(submission.id, submission);
    pendingBid = {
      id: randomUUID(),
      listingId,
      submissionId: submission.id,
      amount,
      targetTotal,
      currency: "INR",
      paymentMethod: "razorpay",
      paymentReference,
      payerEmail: submission.submitterEmail,
      payerPhone: submission.submitterPhone,
      status: "AWAITING_PAYMENT",
      createdAt: now,
      approvedPaymentId: null,
    };
    localState.pendingBids.set(pendingBid.id, pendingBid);
  } else {
    let imageClaim: ProductImageClaim | null = null;
    let submissionCreated = false;
    try {
      if (input.listingType === "product") {
        imageClaim = await claimStagedProductImage(input.productImagePath!, input.productImageUrl!);
      }
      const payload = {
        listing_type: input.listingType,
        canonical_key: canonicalKey,
        destination_url: destinationUrl,
        domain: httpDomain(destinationUrl),
        slug,
        display_name: cleanName(input.productName),
        short_description: cleanOptional(input.shortDescription),
        long_description: cleanOptional(input.longDescription),
        category_id: category.id,
        subcategory_id: subcategory?.id || null,
        brand_name: brandName || null,
        normalized_brand_name: normalizedBrand || null,
        product_image_url: imageClaim?.claimUrl || input.productImageUrl || null,
        product_image_path: imageClaim?.claimPath || input.productImagePath || null,
        product_url: cleanOptional(input.productUrl),
        seller_url: cleanOptional(input.sellerUrl),
        instagram_url: cleanOptional(input.instagramUrl),
        amazon_url: cleanOptional(input.amazonUrl),
        flipkart_url: cleanOptional(input.flipkartUrl),
        website_url: cleanOptional(input.websiteUrl),
        contact_destination: cleanOptional(input.contactDestination),
        price,
        discounted_price: discountedPrice,
        availability_status: cleanOptional(input.availabilityStatus),
        location: cleanOptional(input.location),
        shipping_india: input.shippingIndia !== false,
        submitter_email: input.email.trim().toLowerCase(),
        submitter_phone: cleanOptional(input.phone),
      };
      const client = getServiceClient();
      const data = await resolveSubmissionCommit(
        () => client.rpc("create_marketplace_submission", {
          p_payload: payload,
          p_amount: amount,
          p_target_total: targetTotal,
          p_payment_reference: paymentReference,
          p_require_approval: requireApproval,
        }),
        () => client.from("pending_bids")
          .select("id,listing_id,submission_id")
          .eq("payment_reference", paymentReference)
          .maybeSingle(),
      );
      submissionCreated = true;
      const result = object(Array.isArray(data) ? data[0] : data);
      const listingId = String(result.listing_id);
      const submissionId = String(result.submission_id);
      if (imageClaim) await finalizeProductImageClaim(imageClaim, listingId, submissionId);
      const loaded = await Promise.all([getListingById(listingId), getPendingBidById(String(result.pending_bid_id), true)]);
      if (!loaded[0] || !loaded[1]) throw new Error("The product submission could not be loaded.");
      listing = loaded[0];
      pendingBid = loaded[1].pendingBid;
    } catch (error) {
      if (imageClaim && !submissionCreated && error instanceof SubmissionCommitAbsentError) {
        try { await releaseProductImageClaim(imageClaim); } catch { /* The cleanup job retries storage orphans. */ }
      }
      throw error;
    }
  }
  const estimatedRank = estimateRank(board.entries, listing.id, targetTotal);
  return createPendingBidView(pendingBid, listing, estimatedRank);
}

export async function createMarketplaceBoost(input: MarketplaceBoostInput): Promise<PendingBidView> {
  const email = input.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email address.");
  const listing = await getListingBySlug(input.listingSlug);
  if (!listing || !listing.category.active || (listing.subcategory && !listing.subcategory.active) || listing.status !== "active" || listing.moderationStatus !== "approved" || (!listing.legacyMigrated && listing.allTimeTotal <= 0)) {
    throw new Error("This listing is not available for a boost.");
  }
  const targetTotal = unitsToMinor(parseWholeUnits(input.bidTargetInr));
  const amount = calculatePayableDelta(listing.allTimeTotal, targetTotal, false);
  const paymentReference = createPaymentReference();
  const board = await getLeaderboard("all-time", 1);
  let pendingBid: PendingBid;

  if (!hasDatabaseConfig()) {
    if (process.env.NODE_ENV === "production") throw new Error("The production database is not configured.");
    const now = new Date().toISOString();
    const submission: ListingSubmission = {
      id: randomUUID(), listingId: listing.id, listingType: listing.listingType, submitterEmail: email,
      submitterPhone: cleanOptional(input.phone), status: "payment_pending", createdAt: now, updatedAt: now,
    };
    localState.submissions.set(submission.id, submission);
    pendingBid = {
      id: randomUUID(), listingId: listing.id, submissionId: submission.id, amount, targetTotal, currency: "INR",
      paymentMethod: "razorpay", paymentReference, payerEmail: email,
      payerPhone: submission.submitterPhone, status: "AWAITING_PAYMENT", createdAt: now,
      approvedPaymentId: null,
    };
    localState.pendingBids.set(pendingBid.id, pendingBid);
  } else {
    const { data, error } = await getServiceClient().rpc("create_marketplace_boost", {
      p_listing_id: listing.id,
      p_submitter_email: email,
      p_submitter_phone: cleanOptional(input.phone),
      p_amount: amount,
      p_target_total: targetTotal,
      p_payment_reference: paymentReference,
    });
    if (error) throw new Error(`Could not create listing boost: ${error.message}`);
    const result = object(data);
    const loaded = await getPendingBidById(String(result.pending_bid_id), true);
    if (!loaded) throw new Error("The listing boost could not be loaded.");
    pendingBid = loaded.pendingBid;
  }
  return createPendingBidView(pendingBid, listing, estimateRank(board.entries, listing.id, targetTotal));
}

export async function getPendingBidById(id: string, exposePrivate = false): Promise<PendingBidView | null> {
  if (!hasDatabaseConfig()) {
    const pendingBid = localState.pendingBids.get(id);
    const listing = pendingBid ? findDemoListingById(pendingBid.listingId) : null;
    if (!pendingBid || !listing) return null;
    const stats = pendingBid.status === "APPROVED" ? await getListingStats(listing) : null;
    const requiresRefund = false;
    return createPendingBidView(
      publicPendingBid(pendingBid, exposePrivate),
      listing,
      stats?.overallRank || 0,
      { rankingCredited: pendingBid.status === "APPROVED" ? !requiresRefund : null, requiresRefund },
    );
  }
  await expireStalePendingBids(id);
  const { data, error } = await getServiceClient()
    .from("pending_bids")
    .select("*, listings(*, categories(*), subcategories(*), brands(*), products(*)), payments:payments!payments_pending_bid_id_fkey(id,provider,provider_order_id,currency,amount,status,provider_status,internal_reference,captured_at,raw_metadata)")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`Payment intent lookup failed: ${error.message}`);
  if (!data) return null;
  const relation = object(Array.isArray(data.listings) ? data.listings[0] : data.listings);
  const paymentRelation = object(Array.isArray(data.payments) ? data.payments[0] : data.payments);
  const listing = mapListing(relation);
  const stats = data.status === "APPROVED" ? await getListingStats(listing) : null;
  let settlement: { rankingCredited: boolean | null; requiresRefund: boolean } | undefined;
  if (paymentRelation.id && ["captured", "refunded"].includes(String(paymentRelation.status))) {
    const metadata = object(paymentRelation.raw_metadata);
    const rankingCredited = metadata.ranking_credited !== false;
    settlement = {
      rankingCredited,
      requiresRefund: metadata.requires_refund === true || !rankingCredited,
    };
  }
  const paymentView = mapPendingBidPayment(paymentRelation, listing);
  if (paymentView) {
    paymentView.newTotal = data.status === "APPROVED" ? listing.allTimeTotal : null;
    paymentView.currentRank = stats?.overallRank || null;
    paymentView.categoryRank = stats?.categoryRank || null;
    paymentView.rankingCredited = settlement?.rankingCredited ?? null;
    paymentView.requiresRefund = settlement?.requiresRefund ?? false;
  }
  return createPendingBidView(
    mapPendingBid(data as Record<string, unknown>, exposePrivate),
    listing,
    stats?.overallRank || 0,
    settlement,
    paymentView,
  );
}

export async function getPendingBidByReference(reference: string): Promise<PendingBidView | null> {
  const normalized = reference.trim().toUpperCase();
  if (!/^BID-[A-Z0-9]{6,20}$/.test(normalized)) return null;
  if (!hasDatabaseConfig()) {
    const pending = [...localState.pendingBids.values()].find((entry) => entry.paymentReference === normalized);
    return pending ? getPendingBidById(pending.id) : null;
  }
  const { data, error } = await getServiceClient().from("pending_bids").select("id").eq("payment_reference", normalized).maybeSingle();
  if (error) throw new Error(`Bid status lookup failed: ${error.message}`);
  return data ? getPendingBidById(String(data.id)) : null;
}

export function resetLocalMarketplaceState() {
  localState.submissions.clear();
  localState.pendingBids.clear();
}

function createPendingBidView(
  pendingBid: PendingBid,
  listing: Listing,
  estimatedRank: number,
  settlement?: { rankingCredited: boolean | null; requiresRefund: boolean },
  payment: PendingBidPaymentView | null = null,
): PendingBidView {
  return {
    pendingBid,
    listing,
    payment,
    rankingCredited: settlement?.rankingCredited ?? (pendingBid.status === "APPROVED" ? true : null),
    requiresRefund: settlement?.requiresRefund ?? false,
    estimatedRank,
  };
}

function mapPendingBidPayment(row: Record<string, unknown>, listing: Listing): PendingBidPaymentView | null {
  if (!row.id) return null;
  const provider = String(row.provider || "");
  const internalReference = String(row.internal_reference || "");
  const isSimulated = provider === "test";
  const keyId = provider === "razorpay" ? process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID?.trim() || "" : "";
  return {
    paymentId: String(row.id),
    orderId: row.provider_order_id ? String(row.provider_order_id) : null,
    keyId,
    currency: String(row.currency),
    amount: Number(row.amount),
    status: row.status === "pending" && row.provider_status === "failed" ? "failed" : String(row.status),
    capturedAt: row.captured_at ? String(row.captured_at) : null,
    newTotal: null,
    currentRank: null,
    categoryRank: null,
    rankingCredited: null,
    requiresRefund: false,
    moderationStatus: listing.moderationStatus,
    statusUrl: `/bid/${encodeURIComponent(internalReference)}`,
    isTest: isSimulated || keyId.startsWith("rzp_test_"),
    isSimulated,
    internalReference,
  };
}

function mapPendingBid(row: Record<string, unknown>, exposePrivate: boolean): PendingBid {
  return {
    id: String(row.id),
    listingId: String(row.listing_id),
    submissionId: String(row.submission_id),
    amount: Number(row.amount),
    targetTotal: Number(row.target_total),
    currency: String(row.currency),
    paymentMethod: row.payment_method === "manual_upi" ? "manual_upi" : "razorpay",
    paymentReference: String(row.payment_reference),
    payerEmail: exposePrivate ? String(row.payer_email) : "",
    payerPhone: exposePrivate && row.payer_phone ? String(row.payer_phone) : null,
    status: row.status as PendingBidStatus,
    createdAt: String(row.created_at),
    approvedPaymentId: row.approved_payment_id ? String(row.approved_payment_id) : null,
  };
}

function publicPendingBid(pendingBid: PendingBid, exposePrivate: boolean): PendingBid {
  return exposePrivate ? { ...pendingBid } : {
    ...pendingBid,
    payerEmail: "",
    payerPhone: null,
  };
}

function validateMarketplaceSubmission(input: MarketplaceSubmissionInput) {
  if (!["brand", "product", "website", "app", "service", "creator", "other"].includes(input.listingType)) throw new Error("Choose a supported listing type.");
  const name = cleanName(input.productName);
  if (name.length < 2 || name.length > 120) throw new Error("Product or listing name must be between 2 and 120 characters.");
  const description = input.shortDescription.trim();
  if (description.length < 10 || description.length > 280) throw new Error("Short description must be between 10 and 280 characters.");
  if (input.longDescription && input.longDescription.trim().length > 5_000) throw new Error("Long description is too long.");
  if (input.listingType === "product" && !input.productImageUrl) throw new Error("A primary product image is required.");
  for (const [label, value] of [
    ["Product URL", input.productUrl], ["Seller URL", input.sellerUrl], ["Instagram URL", input.instagramUrl],
    ["Amazon URL", input.amazonUrl], ["Flipkart URL", input.flipkartUrl], ["Website URL", input.websiteUrl],
  ] as const) {
    if (value?.trim()) validatePublicHttpDestination(value, label);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) throw new Error("Enter a valid email address.");
  const combined = `${name} ${description} ${input.longDescription || ""}`.toLowerCase();
  const prohibited = [
    "prescription drug", "prescription-only", "controlled substance", "counterfeit", "firearm", "ammunition", "weapon for sale",
    "adult prohibited", "ponzi", "guaranteed return", "get rich quick", "unsafe supplement", "guaranteed cure", "miracle cure",
    "stolen goods", "phishing", "malware",
  ];
  if (prohibited.some((term) => combined.includes(term))) throw new Error("This listing requires a moderation review and cannot be submitted in its current form.");
}

async function validateStoredProductImage(pathValue?: string, urlValue?: string) {
  const path = pathValue?.trim() || "";
  const url = urlValue?.trim() || "";
  if (!path || !url) throw new Error("Upload the primary product image before submitting.");

  if (!hasDatabaseConfig()) {
    const match = /^local:([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(?:jpg|png|webp))$/i.exec(path);
    const upload = match ? getLocalUpload(match[1]) : null;
    if (!match || !upload || url !== `/api/uploads/local/${encodeURIComponent(match[1])}`) {
      throw new Error("The primary product image was not created by the secure upload service.");
    }
    return;
  }

  const match = /^products\/([A-Za-z0-9_-]{1,80})\/([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(?:jpg|png|webp))$/i.exec(path);
  if (!match) throw new Error("The primary product image path is invalid.");
  const storage = getServiceClient().storage.from("product-images");
  const expectedUrl = storage.getPublicUrl(path).data.publicUrl;
  if (url !== expectedUrl) throw new Error("The primary product image URL does not match its stored object.");
  const { data, error } = await storage.list(`products/${match[1]}`, { limit: 10, search: match[2] });
  const storedObject = data?.find((entry) => entry.name === match[2]);
  if (error || !storedObject) {
    throw new Error("The uploaded primary product image could not be verified.");
  }
  const createdAt = Date.parse(storedObject.created_at || "");
  if (!Number.isFinite(createdAt) || createdAt < Date.now() - 23 * 60 * 60 * 1_000) {
    throw new Error("The staged product image has expired. Upload it again before submitting.");
  }
}

function chooseDestination(input: MarketplaceSubmissionInput): string {
  const candidate = [input.productUrl, input.sellerUrl, input.amazonUrl, input.flipkartUrl, input.websiteUrl, input.instagramUrl, input.contactDestination].find((value) => value?.trim());
  if (!candidate) throw new Error("Add at least one product, seller, website, social, marketplace, or contact destination.");
  const value = candidate.trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return `mailto:${value}`;
  if (/^\+?[0-9][0-9\s-]{7,18}$/.test(value)) return `tel:${value.replace(/[^\d+]/g, "")}`;
  return validatePublicHttpDestination(value, "Destination").toString();
}

function validatePublicHttpDestination(value: string, label: string): URL {
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(value.trim()) ? value.trim() : `https://${value.trim()}`);
  } catch {
    throw new Error(`${label} must be a valid public HTTP or HTTPS URL.`);
  }
  if (!["http:", "https:"].includes(url.protocol) || !url.hostname || url.username || url.password) {
    throw new Error(`${label} must be a valid public HTTP or HTTPS URL.`);
  }
  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (hostname === "localhost" || hostname.endsWith(".local") || hostname.endsWith(".internal") || (isIP(hostname) > 0 && !isPublicIp(hostname))) {
    throw new Error(`${label} must use a public destination.`);
  }
  return url;
}

function canonicalKeyFor(type: ListingType, name: string, normalizedBrand: string, destination: string): string {
  const material = `${type}:${normalizeBrandName(name)}:${normalizedBrand}:${destination.toLowerCase()}`;
  return `${type}:${createHash("sha256").update(material).digest("hex")}`;
}

function stableSlug(value: string, canonicalKey: string): string {
  const base = value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 56) || "listing";
  return `${base}-${createHash("sha256").update(canonicalKey).digest("hex").slice(0, 7)}`;
}

function stableBrandSlug(value: string): string {
  const base = value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 56) || "brand";
  return base;
}

export function normalizeBrandName(value: string): string {
  return value.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase("en-IN");
}

function cleanName(value: string): string {
  return value.normalize("NFKC").trim().replace(/\s+/g, " ");
}

function cleanOptional(value: string | undefined): string | null {
  const cleaned = value?.normalize("NFKC").trim().replace(/\s+/g, " ") || "";
  return cleaned || null;
}

async function expireStalePendingBids(id?: string) {
  const client = getServiceClient();
  let query = client.from("pending_bids")
    .update({ status: "EXPIRED" })
    .eq("payment_method", "manual_upi")
    .in("status", ["CREATED", "AWAITING_PAYMENT"])
    .lt("expires_at", new Date().toISOString());
  if (id) query = query.eq("id", id);
  const { error } = await query;
  if (error) throw new Error(`Could not expire stale payment intents: ${error.message}`);
}

function httpDomain(destination: string): string | null {
  try {
    const url = new URL(destination);
    return ["http:", "https:"].includes(url.protocol) ? url.hostname.toLowerCase() : null;
  } catch {
    return null;
  }
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? value as Record<string, unknown> : {};
}
