# Security

## Payment boundary

The browser never decides money, currency, payment state, or rank. The server recalculates the delta from the stored listing total and a whole-unit target. A signed `payment.captured` webhook is not sufficient by itself: the server fetches the Razorpay payment with server credentials and verifies captured state, order, amount, and currency before invoking the database transaction.

Provider event IDs and unique constraints prevent double credit. All payment/status routes are non-cacheable. Secrets are server-only and structured logging removes fields matching secret, token, authorization, cookie, card, raw-payload, and service-role names.

## Metadata SSRF controls

The scraper accepts only HTTP(S), resolves DNS before every hop, rejects any private/reserved IPv4 or IPv6 result, and pins the validated address into the request lookup. Redirects repeat validation. The fetcher applies connection/total timeouts, a three-redirect limit, a 512 KB body limit, HTML-compatible content types, and sends neither cookies nor internal credentials.

URL normalization removes fragments and tracking parameters. Ordinary sites use hostname identity; supported multi-tenant product platforms preserve meaningful paths. X inputs converge to `x:@handle`. Configurable deny lists reject shorteners, invitation links, malformed inputs, and unsafe schemes.

## Application protections

- Zod validates untrusted JSON/query input.
- Upstash-backed limits have risk-specific policies for preview, checkout, status, clicks, presence, and admin operations.
- Admin pages and APIs are protected by timing-safe HTTP Basic authentication in `proxy.ts`.
- Outbound redirects accept only stored listing slugs and destinations.
- CSP restricts scripts/frames to the application and Razorpay, with HSTS in production plus nosniff, referrer, permissions, and frame protections.
- Supabase RLS is on and database grants are service-role only.
- Development payment capture is unreachable in production.
- Sentry is disabled unless DSNs are provided and `sendDefaultPii` remains false.

## Operations

Use separate random values for `RAZORPAY_WEBHOOK_SECRET`, `WEBHOOK_PAYLOAD_HASH_KEY`, `CRON_SECRET`, and the admin password. Rotate a suspected credential immediately in the provider and Vercel, then redeploy. Review moderation and provider logs after any incident. Do not put secrets in `NEXT_PUBLIC_*` variables.

This repository has defense in depth, not a guarantee. Complete a legal review, payment-provider go-live review, dependency scan, and an independent penetration test before a high-volume launch.
