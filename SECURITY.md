# Security

## Payment boundary

The client never decides the authoritative amount, currency, payment state, eligibility or rank. The server creates every internal attempt and Razorpay order from stored marketplace state. Browser Checkout completion is not settlement truth and never directly fulfills a bid.

`/api/payments/verify` accepts the three Razorpay handler fields plus the internal payment ID, verifies the checkout signature against the stored provider order, re-fetches the provider payment, checks captured state/amount/currency, and then enters the atomic fulfillment boundary. Signed webhooks use the raw request body for HMAC verification and enter the same reconciliation path.

Provider event identity and fulfillment are idempotent. Conflicting event reuse, unknown orders, amount/currency mismatch, ambiguous order creation, or provider identity mismatch become explicit `needs_attention` records and cannot mutate rank.

## Credentials and runtime configuration

- `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `SUPABASE_SECRET_KEY` (or legacy `SUPABASE_SERVICE_ROLE_KEY`), admin credentials, the cron secret, and hashing keys are server-only.
- `NEXT_PUBLIC_RAZORPAY_KEY_ID` is the only public Razorpay credential and must equal `RAZORPAY_KEY_ID`.
- Production requires explicit `RAZORPAY_MODE=live`; live/test key prefixes are validated and test mode fails closed in production.
- Webhook and API key secrets must be independent, high entropy, and rotated through the deployment platform.
- Logs exclude raw authorization headers, webhook payloads, signatures and secret values.

## Payment and analytics privacy

- Public payment status returns only the state and safe placement result needed by the payer; it excludes secrets, raw provider payloads, submitter contact data and internal attention details.
- Public analytics records checkout-open/client-completion/client-failure signals only as non-financial behavior. When available they use the listing ID; internal payment/order identifiers and payer data are not sent to the public events API.
- The protected admin ledger exposes provider identifiers and attention state behind the existing authenticated, no-store boundary.
- Client completion analytics is never counted as captured revenue; only the verified internal payment ledger is financial truth.

## Marketplace safety

Submission validation blocks private/unsafe destinations, malformed money, mismatched taxonomy, dangerous file content and configured prohibited-product language. Production publishes an eligible listing after verified capture; operators can still suspend, reject or remove it from the protected admin tools. Paid ranking and identity verification remain separate.

Captured money is never erased because eligibility changed. It is either credited once or retained without rank credit and marked for provider refund. A never-public placement rejected after capture cannot be reactivated while its refund obligation remains unresolved.

## Application protections

- Zod validates JSON/form inputs and URL state is allowlisted.
- Risk-specific Upstash limits fall back conservatively in process and fail closed where required in production.
- Admin pages and APIs use timing-safe Basic authentication in `proxy.ts`.
- Every mutating admin API also requires JSON and rejects cross-site/cross-origin browser provenance; Basic auth alone is not treated as CSRF protection.
- SQL functions use pinned search paths and are executable only by `service_role` where applicable.
- RLS is enabled; anonymous/authenticated roles have no marketplace financial access.
- Product images are public by design, but submission accepts them only when the unique managed path, derived public URL and stored object agree. Staging objects are claimed and finalized to listing-owned paths, with aged and superseded objects removed through protected cleanup.
- Disabled categories/subcategories are excluded from public reads and rechecked by payment fulfillment and moderation transactions.
- Public redirect/product routes enforce captured-and-moderated visibility before using stored destinations.
- CSP, HSTS, nosniff, referrer, permissions and frame protections remain enabled. Razorpay script/frame/connect origins are allowlisted explicitly.

Complete dependency, legal, payment-operations and penetration reviews before high-volume launch.
