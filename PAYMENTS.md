# Payments

## Razorpay checkout lifecycle

1. A seller submits listing details or chooses a higher cumulative target for an existing listing.
2. The server validates taxonomy, destinations, moderation constraints and integer-paise money limits.
3. The server locks or reloads the latest sponsored total and calculates the exact payable delta. Client-supplied payable amounts are ignored.
4. An internal pending payment is created before the Razorpay order. Provider order creation is attached idempotently to that payment.
5. The browser receives only the internal payment ID, public key ID, Razorpay order ID, currency, exact amount, internal reference, status URL and safe listing metadata.
6. Razorpay Checkout opens with UPI first while retaining the other methods enabled on the merchant account.
7. A successful client callback posts `razorpay_order_id`, `razorpay_payment_id`, and `razorpay_signature` to `/api/payments/verify`. Client completion is analytics only, never captured revenue.
8. The server verifies the signature, correlates the stored order, re-fetches provider payment state, validates captured status/amount/currency, and invokes atomic fulfillment.
9. Signed `payment.captured` or `order.paid` webhooks run the same reconciliation path. Callback/webhook races and provider retries are idempotent.
10. The browser polls `/api/payments/[id]/status` and renders only the internal server result.

Pending orders do not reserve rank. In the current production policy, an eligible capture publishes the listing and its rank automatically; protected admin moderation remains available after publication. The status UI distinguishes captured-but-private, captured-but-uncredited/refund-required, failed, expired, and refunded outcomes.

## Order creation and races

An existing listing pays only `new target - captured total`. The database checks the current total while creating the attempt, so concurrent movement rejects a stale target rather than accepting an underpayment.

Each attempt has a unique internal reference and one provider order. Ambiguous provider order creation or attachment is not retried blindly: the payment is marked `needs_attention` for operator reconciliation. Expired or terminal attempts cannot be repurposed as a new payment.

## Provider verification and event ledger

The webhook route verifies the HMAC against the raw request bytes before parsing or recording an event. Provider events are append-only and keyed by provider event ID and payload identity. An identical replay is a no-op; conflicting reuse is retained as an attention condition.

The server re-fetches payment/refund state from Razorpay before financial mutation. It rejects order, payment, amount, currency or provider-status mismatches. A correctly signed event referencing an unknown internal order is retained as `needs_attention` with no linked payment and cannot affect a listing. The webhook returns 2xx only after the bounded provider check and atomic database reconciliation finish; a timeout or transient error returns non-2xx so Razorpay retries the already-recorded event idempotently. Stale `received` events are visible in the protected ledger, and payment-status polling independently reconciles captures.

## Capture and eligibility

Eligible capture creates one trusted captured ledger result and atomically updates all-time spend, the current UTC daily bucket, rank-achieved time, activity and submission state. If real captured money arrives after the listing, taxonomy or brand placement becomes ineligible, the ledger still records the capture but applies no ranking credit and marks it for refund.

Identity verification remains separate from paid placement. Payment cannot automatically verify a brand, product or seller.

## Failures and dismissal

Closing Checkout or receiving a client-side failure event does not cancel or mutate the internal ledger. The UI reports that no rank changes unless server reconciliation later confirms capture. Network failure after client completion directs the seller to the status URL rather than encouraging an immediate second payment.

Provider-reported failures are stored without rank credit. Operationally ambiguous or mismatched events surface in the protected admin attention queue.

## Refunds

Refunds begin as authenticated provider requests against the original captured payment. A successful request is not a completed refund and does not immediately change rank.

Every refund claim has one stable request reference. The server sends that reference as Razorpay's `X-Refund-Idempotency` key and refund receipt, so an uncertain request is safely resumed with the identical key instead of creating a second refund. `refund.failed` releases the active claim only after the failed refund and parent payment are re-fetched and correlated.

Rank changes only after a signed `refund.processed` webhook is re-fetched and correlated with both the refund and its parent payment. Each verified partial-refund delta is removed from the sponsored total exactly once; the payment remains captured until the cumulative refund reaches the full captured amount. Out-of-order events use the provider's monotonic cumulative amount. Replays are idempotent and sponsored totals never fall below zero.

## Razorpay merchant setup

No personal UPI ID, static QR image, UTR, or payment screenshot belongs in this application. Buyers pay through Razorpay Standard Checkout; Razorpay settles captured funds to the bank account configured on the merchant account.

Before accepting real payments:

1. Create or select the business's Razorpay merchant account, complete the activation/KYC form, submit the required business and bank documents directly to Razorpay, and wait for website/account approval. Never add those documents to this repository.
2. In Razorpay Dashboard, configure the settlement bank account and verify the settlement schedule. Settlement is separate from payment capture.
3. Under **Account & Settings → Payment Capture**, enable automatic capture. Best Boli credits only payments that Razorpay reports as `captured`.
4. In **Test Mode → Account & Settings → API Keys**, generate test credentials for local or isolated preview validation. Use `RAZORPAY_MODE=test` and `rzp_test_...` keys only outside production.
5. Switch the Dashboard to **Live Mode**, open **Account & Settings → API Keys**, and generate live credentials. Store the live key ID and secret only in the Render production environment. Production intentionally rejects test mode, and previews intentionally reject live mode.
6. In **Account & Settings → Webhooks**, add `https://bestboli.lol/api/webhooks/razorpay`, generate a unique random webhook secret (it is not the API key secret), and subscribe to `payment.authorized`, `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`, and `refund.failed`.

The required production variables are:

```text
SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_SECRET_KEY=...
PAYMENT_PROVIDER=razorpay
RAZORPAY_MODE=live
NEXT_PUBLIC_RAZORPAY_KEY_ID=rzp_live_...
RAZORPAY_KEY_ID=rzp_live_...
RAZORPAY_KEY_SECRET=...
RAZORPAY_WEBHOOK_SECRET=...
WEBHOOK_PAYLOAD_HASH_KEY=...
PUBLIC_APP_URL=https://bestboli.lol
NEXT_PUBLIC_APP_URL=https://bestboli.lol
NEXT_PUBLIC_APP_DOMAIN=bestboli.lol
```

The public and server Razorpay key IDs must be identical. API key secrets, webhook secrets, the Supabase service-role key, KYC documents, bank details, and customer payment data must never be committed or sent through browser code. Redeploy after changing any `NEXT_PUBLIC_*` value because it is compiled into the client bundle.

## Go-live validation

Use test credentials on an isolated preview deployment first. Verify order creation, UPI-first Checkout, a forged callback rejection, callback/webhook races, duplicate delivery, captured-but-private moderation, expired attempts, partial/full/failed refunds, and the protected provider ledger. Then switch only Render production to live credentials, send one low-value real payment through Checkout, confirm the internal captured state and ranking update, and confirm the settlement in Razorpay Dashboard. Never infer success from the browser callback alone.

## Development provider

`PAYMENT_PROVIDER=test` enables the in-memory provider for local automated testing. `/api/test/capture` is unavailable in production and exists only to exercise the internal polling UI without contacting Razorpay. Genuine Razorpay Test Mode still loads Razorpay Checkout and must never call the simulated capture endpoint; the checkout DTO carries a separate `isSimulated` signal for that distinction. Database-backed settlement cannot use the legacy generic fulfillment/refund RPCs; Razorpay captures and refunds must use the verified provider-specific paths. Production requires `PAYMENT_PROVIDER=razorpay`, `RAZORPAY_MODE=live`, matching public/server key IDs, an API key secret, and an independent webhook secret.
