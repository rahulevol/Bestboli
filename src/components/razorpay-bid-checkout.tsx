"use client";

import Script from "next/script";
import { useCallback, useEffect, useRef, useState } from "react";
import { brand } from "@/config/brand";
import { formatMoney } from "@/lib/money";

const CHECKOUT_SCRIPT = "https://checkout.razorpay.com/v1/checkout.js";
const POLL_ATTEMPTS = 24;
const POLL_INTERVAL_MS = 1_500;

type JsonRecord = Record<string, unknown>;

interface RazorpayHandlerFields {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayInstance {
  open(): void;
  on(event: "payment.failed", callback: () => void): void;
}

interface RazorpayOptions extends JsonRecord {
  handler: (response: RazorpayHandlerFields) => void;
  modal: { ondismiss: () => void };
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => RazorpayInstance;
  }
}

export interface RazorpayCheckoutDetails {
  paymentId: string;
  orderId: string;
  keyId: string;
  currency: string;
  amount: number;
  statusUrl: string | null;
  isTest: boolean;
  isSimulated: boolean;
  internalReference: string | null;
  estimatedRank: number | null;
  listing: {
    id: string | null;
    displayName: string;
    slug: string | null;
  };
  prefill?: {
    email?: string;
    contact?: string;
  };
}

export interface RazorpayPaymentStatus {
  id?: string;
  status: string;
  amount?: number;
  currency?: string;
  capturedAt?: string | null;
  listingName?: string;
  listingSlug?: string;
  newTotal?: number;
  currentRank?: number;
  confirmedCurrentRank?: number;
  overallRank?: number;
  categoryRank?: number;
  rankingCredited?: boolean;
  publiclyVisible?: boolean;
  visible?: boolean;
  moderationStatus?: string;
  requiresRefund?: boolean;
  refundStatus?: string | null;
}

type CheckoutPhase = "loading" | "ready" | "opening" | "confirming" | "captured" | "cancelled" | "failed" | "delayed" | "error";

export interface RazorpayCheckoutGuidance {
  label: "UPI" | "TEST";
  title: string;
  description: string;
  successUpiId: string | null;
  failureUpiId: string | null;
}

export interface RazorpayBidCheckoutProps {
  checkout: RazorpayCheckoutDetails;
  autoOpen?: boolean;
  buttonLabel?: string;
  buttonClassName?: string;
  className?: string;
  onCaptured?: (status: RazorpayPaymentStatus) => void;
}

export function getRazorpayCheckoutGuidance(
  checkout: Pick<RazorpayCheckoutDetails, "isTest" | "isSimulated">,
): RazorpayCheckoutGuidance {
  if (checkout.isSimulated) {
    return {
      label: "TEST",
      title: "Simulated test payment",
      description: "This development-only flow does not open Razorpay, a UPI app, or move real money.",
      successUpiId: null,
      failureUpiId: null,
    };
  }
  if (checkout.isTest) {
    return {
      label: "TEST",
      title: "Razorpay Test Mode — no live UPI payee",
      description: "No real money moves in this sandbox. Do not approve a real UPI app or scan a test QR. If Checkout offers a UPI ID field, use the Razorpay test IDs below.",
      successUpiId: "success@razorpay",
      failureUpiId: "failure@razorpay",
    };
  }
  return {
    label: "UPI",
    title: "UPI is shown first",
    description: "Choose an enabled UPI app or QR inside Razorpay Checkout. Cards, netbanking and other enabled methods remain available.",
    successUpiId: null,
    failureUpiId: null,
  };
}

export function getRazorpayDisplayConfig(isTest: boolean): JsonRecord {
  if (isTest) {
    return {
      blocks: {
        upi: {
          name: "Test with a UPI ID",
          instruments: [{ method: "upi" }],
        },
      },
      sequence: ["block.upi"],
      preferences: { show_default_blocks: true },
    };
  }
  return {
    sequence: ["upi"],
    hide: [{ method: "upi", flows: ["collect"] }],
    preferences: { show_default_blocks: true },
  };
}

function object(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {};
}

function requiredString(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim()) throw new Error(`${label} was not returned by the server.`);
  return value.trim();
}

function optionalString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function safeInternalPath(value: unknown): string | null {
  const path = optionalString(value);
  return path && path.startsWith("/") && !path.startsWith("//") ? path : null;
}

/** Parses the server-created checkout DTO without accepting a client-derived amount. */
export function parseRazorpayCheckoutDetails(
  payload: unknown,
  prefill?: RazorpayCheckoutDetails["prefill"],
): RazorpayCheckoutDetails {
  const root = object(payload);
  const payment = object(root.payment);
  const source = Object.keys(payment).length ? payment : root;
  const listing = object(root.listing || source.listing);
  const keyId = optionalString(source.keyId ?? source.publicKey ?? root.keyId ?? root.publicKey) || "";
  const isTest = source.isTest === true || root.isTest === true || source.provider === "test";
  const explicitSimulation = source.isSimulated ?? root.isSimulated;
  const isSimulated = typeof explicitSimulation === "boolean"
    ? explicitSimulation
    : source.provider === "test" || isTest;
  const amount = Number(source.amount ?? source.payableAmount ?? root.amount ?? root.payableAmount);

  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error("The server returned an invalid checkout amount.");
  if (!isSimulated && !keyId) throw new Error("Secure checkout is not configured with a public Razorpay key.");

  return {
    paymentId: requiredString(source.paymentId ?? source.id ?? root.paymentId, "The payment identifier"),
    orderId: requiredString(source.orderId ?? source.providerOrderId ?? root.orderId, "The Razorpay order"),
    keyId,
    currency: requiredString(source.currency ?? root.currency, "The payment currency"),
    amount,
    statusUrl: safeInternalPath(source.statusUrl ?? root.statusUrl),
    isTest,
    isSimulated,
    internalReference: optionalString(source.internalReference ?? root.internalReference),
    estimatedRank: Number.isSafeInteger(Number(root.estimatedRank ?? source.estimatedRank))
      ? Number(root.estimatedRank ?? source.estimatedRank)
      : null,
    listing: {
      id: optionalString(listing.id),
      displayName: requiredString(listing.displayName ?? listing.name, "The listing name"),
      slug: optionalString(listing.slug),
    },
    prefill,
  };
}

async function responsePayload(response: Response): Promise<JsonRecord> {
  return object(await response.json().catch(() => ({})));
}

function trackCheckoutEvent(eventType: "razorpay_checkout_opened" | "payment_completed_client" | "payment_failed", listingId: string | null) {
  const body: { eventType: string; listingId?: string } = { eventType };
  if (listingId) body.listingId = listingId;
  void fetch("/api/events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    keepalive: true,
  }).catch(() => undefined);
}

export function RazorpayBidCheckout({
  checkout,
  autoOpen = false,
  buttonLabel,
  buttonClassName = "primary-cta",
  className = "",
  onCaptured,
}: RazorpayBidCheckoutProps) {
  const guidance = getRazorpayCheckoutGuidance(checkout);
  const [scriptReady, setScriptReady] = useState(checkout.isSimulated);
  const [phase, setPhase] = useState<CheckoutPhase>(checkout.isSimulated ? "ready" : "loading");
  const [message, setMessage] = useState(
    checkout.isSimulated
      ? "Simulated test checkout is ready."
      : checkout.isTest
        ? "Loading Razorpay Test Checkout…"
        : "Loading secure Razorpay checkout…",
  );
  const [confirmedStatus, setConfirmedStatus] = useState<RazorpayPaymentStatus | null>(null);
  const autoOpenedRef = useRef(false);
  const checkoutSucceededRef = useRef(false);
  const captureReportedRef = useRef(false);
  const pollControllerRef = useRef<AbortController | null>(null);
  const onCapturedRef = useRef(onCaptured);

  useEffect(() => {
    onCapturedRef.current = onCaptured;
  }, [onCaptured]);

  useEffect(() => () => {
    pollControllerRef.current?.abort();
  }, []);

  const pollStatus = useCallback(async () => {
    pollControllerRef.current?.abort();
    const controller = new AbortController();
    pollControllerRef.current = controller;

    for (let attempt = 0; attempt < POLL_ATTEMPTS && !controller.signal.aborted; attempt += 1) {
      try {
        const response = await fetch(`/api/payments/${encodeURIComponent(checkout.paymentId)}/status`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const payload = await responsePayload(response) as unknown as RazorpayPaymentStatus;
        if (response.ok && payload.status === "captured") {
          setPhase("captured");
          setConfirmedStatus(payload);
          setMessage("Payment captured and verified. Publication and rank now follow the server-confirmed eligibility and moderation state shown below.");
          if (!captureReportedRef.current) {
            captureReportedRef.current = true;
            onCapturedRef.current?.(payload);
          }
          return;
        }
        if (response.ok && payload.status === "refunded") {
          setPhase("failed");
          setMessage("This payment has been refunded. It does not add to the sponsored total.");
          return;
        }
        if (response.ok && payload.status === "failed") {
          setPhase("failed");
          setMessage("Razorpay did not capture this payment. Your sponsored total and rank have not changed.");
          return;
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        if (attempt === POLL_ATTEMPTS - 1) {
          setPhase("delayed");
          setMessage(error instanceof Error
            ? "Payment confirmation is temporarily unavailable. Use the status link before attempting another payment."
            : "Payment confirmation is taking longer than usual. Use the status link before attempting another payment.");
          return;
        }
      }
      await new Promise((resolve) => window.setTimeout(resolve, POLL_INTERVAL_MS));
    }

    if (!controller.signal.aborted) {
      setPhase("delayed");
      setMessage("Razorpay returned payment details, but server confirmation is taking longer than usual. Check the payment status before trying again.");
    }
  }, [checkout.paymentId]);

  const verifyCheckout = useCallback(async (fields: RazorpayHandlerFields) => {
    checkoutSucceededRef.current = true;
    trackCheckoutEvent("payment_completed_client", checkout.listing.id);
    setPhase("confirming");
    setMessage("Payment received by Razorpay. Verifying the signature and captured status…");

    try {
      const response = await fetch("/api/payments/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentId: checkout.paymentId, ...fields }),
      });
      const payload = await responsePayload(response);
      if (!response.ok) {
        setMessage(typeof payload.error === "string"
          ? `${payload.error} No rank change will occur unless the server independently confirms capture.`
          : "Payment verification is delayed. No rank change will occur unless the server independently confirms capture.");
      }
    } catch {
      setMessage("Razorpay accepted the checkout response, but server verification is delayed. It is safe to wait or use the payment-status link.");
    }

    await pollStatus();
  }, [checkout.listing.id, checkout.paymentId, pollStatus]);

  const openCheckout = useCallback(async () => {
    if (["opening", "confirming", "captured"].includes(phase)) return;
    checkoutSucceededRef.current = false;

    if (checkout.isSimulated) {
      setPhase("confirming");
      setMessage("Confirming the test payment…");
      try {
        const response = await fetch("/api/test/capture", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ paymentId: checkout.paymentId }),
        });
        const payload = await responsePayload(response);
        if (!response.ok) throw new Error(typeof payload.error === "string" ? payload.error : "The test payment could not be captured.");
        await pollStatus();
      } catch (error) {
        setPhase("error");
        setMessage(error instanceof Error ? error.message : "The test payment could not be captured.");
      }
      return;
    }

    if (!scriptReady || !window.Razorpay) {
      setPhase("error");
      setMessage("Secure Razorpay checkout is still loading. Please try again in a moment.");
      return;
    }

    setPhase("opening");
    setMessage(checkout.isTest
      ? "Razorpay Test Checkout is open. Use only Razorpay's sandbox prompts; no real UPI payee or money transfer is involved."
      : "Secure checkout is open. UPI Intent or QR is shown first, with other Razorpay methods available.");
    const razorpay = new window.Razorpay({
      key: checkout.keyId,
      order_id: checkout.orderId,
      amount: checkout.amount,
      currency: checkout.currency,
      name: brand.name,
      description: `Sponsored placement for ${checkout.listing.displayName}`,
      prefill: checkout.prefill,
      retry: { enabled: true, max_count: 2 },
      handler: (fields) => { void verifyCheckout(fields); },
      modal: {
        ondismiss: () => {
          if (checkoutSucceededRef.current) return;
          setPhase("cancelled");
          setMessage("Checkout was closed. No sponsored total or rank changes unless Razorpay later confirms a captured payment.");
        },
      },
      config: {
        display: getRazorpayDisplayConfig(checkout.isTest),
      },
      theme: { color: brand.accent },
    });
    razorpay.on("payment.failed", () => {
      trackCheckoutEvent("payment_failed", checkout.listing.id);
      setPhase("failed");
      setMessage("Checkout did not confirm a captured payment. Your sponsored total and rank have not changed; you can safely retry.");
    });
    razorpay.open();
    trackCheckoutEvent("razorpay_checkout_opened", checkout.listing.id);
  }, [checkout, phase, pollStatus, scriptReady, verifyCheckout]);

  useEffect(() => {
    if (!autoOpen || autoOpenedRef.current || (!checkout.isSimulated && !scriptReady)) return;
    autoOpenedRef.current = true;
    void openCheckout();
  }, [autoOpen, checkout.isSimulated, openCheckout, scriptReady]);

  const busy = phase === "opening" || phase === "confirming";
  const renderedButtonLabel = phase === "loading"
    ? "Loading secure checkout…"
    : phase === "opening"
      ? "Checkout open"
      : phase === "confirming"
        ? "Confirming payment…"
        : phase === "captured"
          ? "Payment confirmed"
          : phase === "delayed"
            ? "Check payment status again"
            : buttonLabel || `Pay ${formatMoney(checkout.amount)} securely`;
  const overallRank = confirmedStatus?.confirmedCurrentRank ?? confirmedStatus?.overallRank ?? confirmedStatus?.currentRank;
  const publiclyVisible = confirmedStatus?.publiclyVisible ?? confirmedStatus?.visible;
  const showsPublishedRank = confirmedStatus?.rankingCredited !== false
    && publiclyVisible !== false
    && Number.isSafeInteger(overallRank)
    && Number(overallRank) > 0;
  const capturedAt = confirmedStatus?.capturedAt
    ? new Date(confirmedStatus.capturedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })
    : "Recorded by the server";

  return (
    <section className={`razorpay-bid-checkout${className ? ` ${className}` : ""}`} aria-label="Secure Razorpay payment">
      {!checkout.isSimulated ? (
        <Script
          src={CHECKOUT_SCRIPT}
          strategy="afterInteractive"
          onReady={() => {
            setScriptReady(true);
            setPhase((current) => current === "loading" || current === "error" ? "ready" : current);
            setMessage((current) => current.startsWith("Loading ")
              ? checkout.isTest
                ? "Razorpay Test Checkout is ready. No real payment will be made."
                : "Secure checkout is ready."
              : current);
          }}
          onError={() => {
            setPhase("error");
            setMessage("Razorpay checkout could not be loaded. Check your connection and try again.");
          }}
        />
      ) : null}

      <div className={`razorpay-bid-checkout__upi${checkout.isTest ? " razorpay-bid-checkout__upi--test" : ""}`}>
        <span aria-hidden="true">{guidance.label}</span>
        <div>
          <strong>{guidance.title}</strong>
          <small>
            {guidance.description}
            {guidance.successUpiId ? (
              <> Success: <code>{guidance.successUpiId}</code>. Failure: <code>{guidance.failureUpiId}</code>.</>
            ) : null}
          </small>
        </div>
      </div>

      <button
        className={buttonClassName}
        type="button"
        disabled={phase === "loading" || busy || phase === "captured"}
        onClick={() => { void (phase === "delayed" ? pollStatus() : openCheckout()); }}
      >
        {renderedButtonLabel}
      </button>

      <p className={`razorpay-bid-checkout__message razorpay-bid-checkout__message--${phase}`} role={phase === "failed" || phase === "error" ? "alert" : "status"} aria-live="polite">
        {message}
      </p>

      {phase === "captured" && confirmedStatus ? (
        <section className="razorpay-bid-checkout__confirmation" aria-label="Confirmed payment and placement">
          <div><span>Listing</span><strong>{confirmedStatus.listingName || checkout.listing.displayName}</strong></div>
          <div><span>Amount captured</span><strong>{formatMoney(Number.isSafeInteger(confirmedStatus.amount) ? confirmedStatus.amount! : checkout.amount)}</strong></div>
          <div><span>Confirmed</span><strong>{capturedAt}</strong></div>
          <div><span>New sponsored total</span><strong>{Number.isSafeInteger(confirmedStatus.newTotal) ? formatMoney(confirmedStatus.newTotal!) : "Updating"}</strong></div>
          {showsPublishedRank ? <div><span>Overall rank</span><strong>#{overallRank!.toLocaleString("en-IN")}</strong></div> : null}
          {showsPublishedRank && Number.isSafeInteger(confirmedStatus.categoryRank) ? <div><span>Category rank</span><strong>#{confirmedStatus.categoryRank!.toLocaleString("en-IN")}</strong></div> : null}
          {!showsPublishedRank ? (
            <p className="razorpay-bid-checkout__publication-note">
              {confirmedStatus.requiresRefund
                ? "The payment was captured but the placement is ineligible. It has no published rank and is marked for a provider refund."
                : confirmedStatus.rankingCredited === false
                  ? "The payment was captured but was not credited to rank. Follow the payment status for the reconciliation outcome."
                  : confirmedStatus.moderationStatus && confirmedStatus.moderationStatus !== "approved"
                    ? "Payment is confirmed. The listing remains private until content moderation is approved, so no public rank is shown yet."
                    : "Payment is confirmed, but the server has not published a rank for this placement yet."}
            </p>
          ) : null}
        </section>
      ) : null}

      {checkout.statusUrl && ["captured", "delayed", "cancelled", "failed"].includes(phase) ? (
        <a className="razorpay-bid-checkout__status-link" href={checkout.statusUrl}>View payment status</a>
      ) : null}
    </section>
  );
}
