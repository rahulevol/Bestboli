"use client";

import Script from "next/script";
import { useCallback, useEffect, useRef, useState } from "react";
import { brand } from "@/config/brand";
import { formatMoney } from "@/lib/money";

const CHECKOUT_SCRIPT = "https://checkout.razorpay.com/v1/checkout.js";
const POLL_ATTEMPTS = 24;
const EXIT_POLL_ATTEMPTS = 6;
const POLL_INTERVAL_MS = 2_500;
const REQUEST_TIMEOUT_MS = 12_000;

type JsonRecord = Record<string, unknown>;

interface RazorpayHandlerFields {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayInstance {
  open(): void;
  on(event: "payment.failed", callback: (response: unknown) => void): void;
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
type PollFallback = { phase: CheckoutPhase; message: string };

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

async function fetchWithTimeout(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort("timeout"), REQUEST_TIMEOUT_MS);
  const abortFromParent = () => controller.abort(init.signal?.reason);
  init.signal?.addEventListener("abort", abortFromParent, { once: true });
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timeout);
    init.signal?.removeEventListener("abort", abortFromParent);
  }
}

function waitForNextCheck(signal: AbortSignal, milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    const timeout = window.setTimeout(resolve, milliseconds);
    signal.addEventListener("abort", () => {
      window.clearTimeout(timeout);
      resolve();
    }, { once: true });
  });
}

export function getCheckoutServiceMessage(status: number): string {
  if (status === 429) return "Payment confirmation is busy right now. Please wait a moment, then check the status again. Do not start a second payment.";
  if (status === 503) return "Payment confirmation is temporarily unavailable. Your payment record is safe; wait a moment, then check the status again.";
  return "We could not refresh the payment status just now. Please use the status link before attempting another payment.";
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
        : "Loading secure checkout…",
  );
  const [confirmedStatus, setConfirmedStatus] = useState<RazorpayPaymentStatus | null>(null);
  const autoOpenedRef = useRef(false);
  const checkoutSucceededRef = useRef(false);
  const checkoutExitHandledRef = useRef(false);
  const captureReportedRef = useRef(false);
  const pollControllerRef = useRef<AbortController | null>(null);
  const onCapturedRef = useRef(onCaptured);

  useEffect(() => {
    onCapturedRef.current = onCaptured;
  }, [onCaptured]);

  useEffect(() => () => {
    pollControllerRef.current?.abort();
  }, []);

  const pollStatus = useCallback(async ({
    attempts = POLL_ATTEMPTS,
    fallback = {
      phase: "delayed",
      message: "Payment confirmation is taking longer than usual. Check the payment status before trying again.",
    },
    startMessage,
  }: {
    attempts?: number;
    fallback?: PollFallback;
    startMessage?: string;
  } = {}) => {
    pollControllerRef.current?.abort();
    const controller = new AbortController();
    pollControllerRef.current = controller;
    setPhase("confirming");
    if (startMessage) setMessage(startMessage);

    for (let attempt = 0; attempt < attempts && !controller.signal.aborted; attempt += 1) {
      try {
        const response = await fetchWithTimeout(`/api/payments/${encodeURIComponent(checkout.paymentId)}/status`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const payload = await responsePayload(response) as unknown as RazorpayPaymentStatus;
        if (!response.ok) {
          setPhase("delayed");
          setMessage(getCheckoutServiceMessage(response.status));
          return;
        }
        if (response.ok && payload.status === "captured") {
          setPhase("captured");
          setConfirmedStatus(payload);
          setMessage("Your payment is confirmed. Publication and position are shown below.");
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
          setMessage("That payment did not complete. Your sponsored total and position have not changed.");
          return;
        }
      } catch {
        if (controller.signal.aborted) return;
        if (attempt === attempts - 1) {
          setPhase("delayed");
          setMessage("Payment confirmation is temporarily unavailable. Your payment record is safe; use the status link before attempting another payment.");
          return;
        }
      }
      await waitForNextCheck(controller.signal, POLL_INTERVAL_MS);
    }

    if (!controller.signal.aborted) {
      setPhase(fallback.phase);
      setMessage(fallback.message);
    }
  }, [checkout.paymentId]);

  const verifyCheckout = useCallback(async (fields: RazorpayHandlerFields) => {
    checkoutSucceededRef.current = true;
    trackCheckoutEvent("payment_completed_client", checkout.listing.id);
    setPhase("confirming");
    setMessage("Payment received. Confirming your move…");

    try {
      const response = await fetchWithTimeout("/api/payments/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentId: checkout.paymentId, ...fields }),
      });
      if (!response.ok) {
        setMessage(getCheckoutServiceMessage(response.status));
      }
    } catch {
      setMessage("Payment confirmation is delayed. It is safe to wait or use the payment-status link.");
    }

    await pollStatus();
  }, [checkout.listing.id, checkout.paymentId, pollStatus]);

  const openCheckout = useCallback(async () => {
    if (["opening", "confirming", "captured"].includes(phase)) return;
    checkoutSucceededRef.current = false;
    checkoutExitHandledRef.current = false;

    if (checkout.isSimulated) {
      setPhase("confirming");
      setMessage("Confirming the test payment…");
      try {
        const response = await fetchWithTimeout("/api/test/capture", {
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
      setMessage("Secure checkout did not finish loading. Reload it and try again; no payment has started.");
      return;
    }

    if (!navigator.onLine) {
      setPhase("error");
      setMessage("You appear to be offline. Reconnect before opening secure checkout; no payment has started.");
      return;
    }

    setPhase("opening");
    setMessage(checkout.isTest
      ? "Razorpay Test Checkout is open. Use only Razorpay's sandbox prompts; no real UPI payee or money transfer is involved."
      : "Secure checkout is open. Choose any available payment method.");
    try {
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
            if (checkoutSucceededRef.current || checkoutExitHandledRef.current) return;
            checkoutExitHandledRef.current = true;
            void pollStatus({
              attempts: EXIT_POLL_ATTEMPTS,
              startMessage: "Checkout closed. Checking whether a payment completed…",
              fallback: {
                phase: "cancelled",
                message: "No completed payment was found. You can safely reopen checkout when you are ready.",
              },
            });
          },
        },
        config: {
          display: getRazorpayDisplayConfig(checkout.isTest),
        },
        theme: { color: brand.accent },
      });
      razorpay.on("payment.failed", () => {
        checkoutExitHandledRef.current = true;
        trackCheckoutEvent("payment_failed", checkout.listing.id);
        void pollStatus({
          attempts: EXIT_POLL_ATTEMPTS,
          startMessage: "Razorpay did not confirm that attempt. Checking the final payment state…",
          fallback: {
            phase: "failed",
            message: "That payment did not complete. Nothing changed on the board, and you can safely try again.",
          },
        });
      });
      razorpay.open();
      trackCheckoutEvent("razorpay_checkout_opened", checkout.listing.id);
    } catch {
      setPhase("error");
      setMessage("Secure checkout could not open. Please try again. No payment was started.");
    }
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
            : phase === "error" && !scriptReady
              ? "Reload secure checkout"
            : buttonLabel || `Pay ${formatMoney(checkout.amount)} securely`;
  const overallRank = confirmedStatus?.confirmedCurrentRank ?? confirmedStatus?.overallRank ?? confirmedStatus?.currentRank;
  const publiclyVisible = confirmedStatus?.publiclyVisible ?? confirmedStatus?.visible;
  const showsPublishedRank = confirmedStatus?.rankingCredited !== false
    && publiclyVisible !== false
    && Number.isSafeInteger(overallRank)
    && Number(overallRank) > 0;
  const capturedAt = confirmedStatus?.capturedAt
    ? new Date(confirmedStatus.capturedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })
    : "Confirmed";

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
        onClick={() => {
          if (phase === "error" && !scriptReady) {
            window.location.reload();
            return;
          }
          void (phase === "delayed" ? pollStatus({ startMessage: "Checking the latest payment status…" }) : openCheckout());
        }}
      >
        {renderedButtonLabel}
      </button>

      <p className={`razorpay-bid-checkout__message razorpay-bid-checkout__message--${phase}`} role={phase === "failed" || phase === "error" ? "alert" : "status"} aria-live="polite">
        {message}
      </p>

      {phase === "captured" && confirmedStatus ? (
        <section className="razorpay-bid-checkout__confirmation" aria-label="Confirmed payment and placement">
          <div><span>Listing</span><strong>{confirmedStatus.listingName || checkout.listing.displayName}</strong></div>
          <div><span>Amount</span><strong>{formatMoney(Number.isSafeInteger(confirmedStatus.amount) ? confirmedStatus.amount! : checkout.amount)}</strong></div>
          <div><span>Confirmed</span><strong>{capturedAt}</strong></div>
          <div><span>New sponsored total</span><strong>{Number.isSafeInteger(confirmedStatus.newTotal) ? formatMoney(confirmedStatus.newTotal!) : "Updating"}</strong></div>
          {showsPublishedRank ? <div><span>Overall rank</span><strong>#{overallRank!.toLocaleString("en-IN")}</strong></div> : null}
          {showsPublishedRank && Number.isSafeInteger(confirmedStatus.categoryRank) ? <div><span>Category rank</span><strong>#{confirmedStatus.categoryRank!.toLocaleString("en-IN")}</strong></div> : null}
          {!showsPublishedRank ? (
            <p className="razorpay-bid-checkout__publication-note">
              {confirmedStatus.requiresRefund
                ? "This placement is ineligible. It has no published position and the payment is being returned."
                : confirmedStatus.rankingCredited === false
                  ? "This payment did not change the board. Follow the payment status before trying again."
                  : confirmedStatus.moderationStatus && confirmedStatus.moderationStatus !== "approved"
                    ? "Payment is confirmed. The listing remains private until content moderation is approved, so no public rank is shown yet."
                    : "Payment is confirmed, but a position has not been published yet."}
            </p>
          ) : null}
        </section>
      ) : null}

      {checkout.statusUrl && ["captured", "delayed", "cancelled", "failed", "error"].includes(phase) ? (
        <a className="razorpay-bid-checkout__status-link" href={checkout.statusUrl}>View payment status</a>
      ) : null}
      <p className="razorpay-bid-checkout__support">For payment queries, reach out to <a href={`mailto:${brand.supportEmail}`}>{brand.supportEmail}</a>.</p>
    </section>
  );
}
