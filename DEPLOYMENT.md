# Deployment

## 1. Supabase

1. Create a project in the intended organization and region.
2. Authenticate, link and apply every migration:

   ```bash
   pnpm exec supabase login
   pnpm exec supabase link --project-ref YOUR_PROJECT_REF
   pnpm exec supabase db push
   ```

3. Do not apply `supabase/seed.sql` to production; it contains fictional development data.
4. Configure server-only `SUPABASE_URL` and either `SUPABASE_SECRET_KEY` (preferred) or the legacy `SUPABASE_SERVICE_ROLE_KEY`.
5. Confirm RLS/grants, payment event/refund constraints, atomic fulfillment functions and the public `product-images` bucket are intact.

## 2. Razorpay

Complete merchant KYC, enable automatic capture, and create live API credentials. Configure:

```text
PAYMENT_PROVIDER=razorpay
RAZORPAY_MODE=live
NEXT_PUBLIC_RAZORPAY_KEY_ID=rzp_live_...
RAZORPAY_KEY_ID=rzp_live_...
RAZORPAY_KEY_SECRET=...
RAZORPAY_WEBHOOK_SECRET=...
```

The public and server key IDs must match. The API secret and webhook secret must be different server-only values.

Create the webhook at `https://YOUR_DOMAIN/api/webhooks/razorpay` and subscribe to `payment.authorized`, `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`, and `refund.failed`. Do not promote the deployment until a signed live/test event is accepted and an invalid signature is rejected.

## 3. Render environment

Required:

- Core: `SUPABASE_URL`, `SUPABASE_SECRET_KEY` (or legacy `SUPABASE_SERVICE_ROLE_KEY`), `PUBLIC_APP_URL`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_APP_DOMAIN`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `CRON_SECRET`
- Razorpay: `PAYMENT_PROVIDER`, `RAZORPAY_MODE`, `NEXT_PUBLIC_RAZORPAY_KEY_ID`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `WEBHOOK_PAYLOAD_HASH_KEY`
- Ranking: `BID_CURRENCY=INR`, `BID_LOCALE=en-IN`, `MIN_OPENING_BID_INR`, `NEXT_PUBLIC_MIN_OPENING_BID_INR`, `RANK_INCREMENT_INR`, `TOP_SPOT_INCREMENT_INR`, `NEXT_PUBLIC_TOP_SPOT_INCREMENT_INR`, `MAX_BID_INR`
- Marketplace: `REQUIRE_LISTING_APPROVAL` (`false` for paid auto-publication), `PRODUCT_IMAGE_MAX_MB`, `PRODUCT_IMAGE_MIN_DIMENSION`, `HEALTH_PRODUCT_DISCLAIMER`
- Operations: `GOOGLE_SHEETS_SYNC_TOKEN` (random 32+ character server secret used with `ADMIN_BASIC_PASSWORD` to derive the Sheet-only read credential; never place either raw secret in Google Sheets)
- Admin: `ADMIN_BASIC_USERNAME`, `ADMIN_BASIC_PASSWORD`

`NEXT_PUBLIC_MIN_OPENING_BID_INR` must match `MIN_OPENING_BID_INR`, and `NEXT_PUBLIC_TOP_SPOT_INCREMENT_INR` must match `TOP_SPOT_INCREMENT_INR`. Optional presentation/monitoring variables are `NEXT_PUBLIC_BRAND_NAME`, `SENTRY_DSN`, `SENTRY_TRACES_SAMPLE_RATE`, `NEXT_PUBLIC_SENTRY_DSN`, and `NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE`.

Distributed Upstash limits are required for production uploads and sensitive checkout, payment, status, metadata-preview, and admin endpoints. When that dependency is missing, those actions intentionally return `503 Service Unavailable`; they must never be presented as ordinary rate-limit exhaustion. Keep `PRODUCT_IMAGE_MAX_MB` at or below `4` for predictable upload handling. `CRON_SECRET` protects click flushing, aged upload cleanup, expired-attempt cleanup and durable deletion-queue draining. Set `DEMO_MODE=false` in every deployed environment.

The root `render.yaml` defines the Singapore Node web service, health check, custom domain, safe public configuration and placeholders for protected values. Render prompts for each `sync: false` value on the initial Blueprint creation. Never commit those values. Configure an isolated preview separately when needed; production uses `RAZORPAY_MODE=live` with matching `rzp_live_...` keys.

Run the environment preflight with variables for the intended scope loaded into the shell:

```bash
pnpm deployment:check preview
pnpm deployment:check production
```

The check prints variable names and validation failures only; it does not print secret values. A successful Next.js build without a successful environment preflight is not deployment readiness.

The package `prebuild` hook runs the production preflight automatically when Render sets `RENDER=true`, and still supports Vercel Preview/Production. Local builds skip it.

Existing installations retain the guarded transition from legacy UTC daily totals to the Asia/Kolkata business date. Fresh installations use the India date immediately.

## 4. Release verification

1. Attach the final domain. Set `PUBLIC_APP_URL` and `NEXT_PUBLIC_APP_URL` to its HTTPS origin, and set `NEXT_PUBLIC_APP_DOMAIN` to the same host without a scheme.
2. Confirm the Render service contains every required variable, then run `pnpm deployment:check production` against the exact values before deployment.
3. Rebuild a disposable local database with `pnpm db:reset`, then run `pnpm exec supabase db lint --local --level warning` and `pnpm verify:full`.
4. Smoke test `/`, Discover, categories/subcategories, product and brand pages, submission, boost, payment status, `/admin/payments`, and `/admin/categories` on desktop and mobile.
5. In Razorpay test mode on Preview, create a small order and prove the board is unchanged before capture. Complete Checkout, verify server capture updates the eligible placement exactly once, then replay both callback and webhook without a second credit.
6. Exercise dismissal, provider failure, delayed callback verification, an unknown signed order event, moderation-pending capture, and an ineligible capture requiring refund.
7. Request a full refund and prove rank changes only after the verified `refund.processed` webhook; replay it and confirm no second reversal.
8. Inspect the protected provider ledger and early Render/Sentry logs without logging secrets, raw payloads or payer data.

Human launch gates: Razorpay KYC/live capture/webhook ownership, production Supabase/Render access, admin credential rotation, DNS, counsel-approved legal pages, prohibited-products policy, and an operator attention/refund runbook.
