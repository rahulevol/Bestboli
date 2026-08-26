# Architecture

## Request and trust flow

```text
Browser -> Next.js pages/API -> domain services -> Supabase service-role client
                         |-> public Supabase Storage for product images
                         |-> Razorpay Orders/Payments/Refunds APIs
                         |-> Upstash REST for limits, presence, and hot clicks

submission/boost -> locked server delta -> pending payment row -> Razorpay order
Razorpay Checkout -> signed verification endpoint -> provider re-fetch -> fulfillment RPC
Razorpay webhook  -> HMAC verification + event ledger -> provider re-fetch -> fulfillment/refund RPC
```

The browser submits a desired cumulative target. The server locks or reloads the current sponsored total, calculates the payable delta in integer paise, creates the internal attempt, and then creates or reuses exactly one provider order. The public Razorpay key and order ID may reach the browser; API secrets and webhook secrets never do.

A Checkout callback is not settlement truth. The server verifies its signature, correlates the internal payment/order, re-fetches Razorpay state, and invokes the same idempotent fulfillment boundary used by signed webhooks. Polling reads the resulting internal status only.

## Marketplace model

- `categories` and `subcategories` form an editable active/inactive taxonomy.
- `brands` preserves normalized matching and display casing; identity verification is independent of spend.
- `listings` keeps the shared rank identity for products, brands, websites, apps, services, creators, and migrated rows.
- `products` stores imagery, price, description, and external seller destinations.
- `listing_submissions` records seller intent and moderation lifecycle.
- `pending_bids` records an unpaid marketplace intent and its server-calculated target/delta.
- `payments` is the internal provider-order ledger and stores pending, captured, failed, attention, expiry, and refund state.
- `payment_events` is an append-only provider-event ledger. Signed events for unknown orders are retained with `needs_attention` and cannot mutate rank.
- `payment_refunds` records verified Razorpay refund events and reconciliation state.
- `listing_daily_totals`, `activity`, and `analytics_events` contain eligible public movement and privacy-safe marketplace events.

RLS is enabled and anonymous/authenticated roles have no direct financial-table or fulfillment-RPC access. The Next.js server uses the service role. Admin pages and APIs are additionally protected by timing-safe HTTP Basic authentication and no-store responses.

## Atomic capture and refund

Capture fulfillment locks the payment and listing, verifies provider order/payment identity, amount, currency, status, expiry and marketplace eligibility, then records the provider event and applies the payment at most once. Eligible capture updates all-time and UTC-day totals, rank time, activity and submission state in one transaction. A capture that is real but no longer eligible remains in the ledger without rank credit and is marked for provider refund.

Refund reconciliation is also event-driven and idempotent. A refund request alone changes no rank. Only a signed, re-fetched, fully processed provider refund can reduce the eligible sponsored total, and totals cannot fall below zero.

Existing-listing boosts lock the latest stored total and require `target_total = current_total + payable_amount`. If another capture changes the total first, the stale attempt fails safely and the seller must refresh rather than underpay.

## Upload lifecycle

Product uploads move from an unassigned staging path to a unique claim and then to a listing-owned final path. The database path is finalized atomically, superseded or abandoned paths enter a durable deletion queue, and the protected cleanup job removes aged staging/claim objects and drains that queue.

## Reads and visibility

`search_marketplace` provides URL-filtered full-text discovery and real-data sort modes. Main ranking remains eligible verified spend; Trending is separately labelled and uses current activity signals. Public boards, brand products, counts, stats, and activity exclude unpaid or unmoderated non-legacy listings. Direct internal lookup is reserved for payment/status pages, while public product and redirect routes repeat visibility checks.

Migrated rows retain their canonical keys, totals and rank order. Historical daily aggregates keep the boundary rule active when they were created; activity after `utc_daily_cycle_started_at` uses UTC calendar dates. Refund reconciliation resolves each capture through that guarded historical-to-UTC cutover and never rewrites old daily rows.
