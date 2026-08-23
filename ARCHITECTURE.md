# Architecture

## Request and trust flow

```text
Browser -> Next.js pages/API -> domain services -> Supabase service-role client
                         |-> Razorpay Orders/Payment/Refund APIs
                         |-> Upstash REST (limits, presence, hot clicks)
                         |-> public metadata fetcher (DNS/IP pinned)

Razorpay signed webhook -> verification -> provider re-fetch -> PostgreSQL RPC
```

The browser can request a target total but cannot submit a price, confirm settlement, or mutate rank. `src/lib/checkout.ts` normalizes the destination, finds or creates one canonical listing, calculates the delta with integer money rules, creates a provider order, and then stores one pending internal payment.

## Data model

- `categories` holds configurable public taxonomy.
- `listings` has one unique `canonical_key`, public metadata, moderation state, cumulative total, and deterministic tie timestamp.
- `payments` maps one provider order and payment to a listing and immutable amount.
- `payment_events` makes webhook delivery replay-safe.
- `listing_daily_totals` aggregates captured money by UTC date.
- `activity` records verified movements only.
- `moderation_logs` keeps operator actions auditable.
- `click_flushes` makes Redis click-delta flushes idempotent.

RLS is enabled on every public-schema table. Anonymous and authenticated roles receive no direct access; all application data access is server-side through the service role. SQL functions pin their search path and have explicit grants.

## Atomic fulfillment

`fulfill_payment` owns the settlement transaction. It locks the internal payment, records a unique provider event, serializes total/rank updates, transitions pending to captured once, increments All-Time and Today once, updates the tie timestamp, and creates one activity row. Replays return a duplicate result without credit.

Refund reconciliation follows the same event-id pattern. It preserves the payment record, marks it refunded, deducts without going below zero, adjusts the original UTC daily bucket, and writes a moderation audit event.

## Reads and scale

`get_leaderboard` provides 50-row server-rendered pages for All-Time, Today, and category views. Composite descending indexes match ranking and daily queries. Public clicks use stored destinations only. PostgreSQL RPC counting is the durable fallback; Upstash can buffer hot counters and the authenticated Vercel cron flushes idempotent deltas.

Presence uses anonymous short-lived identifiers in a Redis sorted set. The visitor figure uses HyperLogLog. Neither requires an account or stores profile data.

## Failure behavior

- No production database: leaderboard reads are empty and checkout fails closed.
- No production Razorpay keys: order creation fails; rank is unchanged.
- Delayed webhook: UI keeps polling and reports a pending confirmation.
- Invalid or unknown webhook: rejected or acknowledged without a rank mutation.
- Redis unavailable: high-risk endpoints fall back to conservative in-process limits; click counting falls back to PostgreSQL.
- Metadata failure: a valid public destination can still use its normalized hostname/handle.

Development fixtures are loaded only outside production and never appear in production migrations.
