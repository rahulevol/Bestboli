# Deployment

## 1. Supabase

1. Create a Supabase project in the intended organization and region.
2. Install/authenticate the Supabase CLI, then link this repository:

   ```bash
   pnpm exec supabase login
   pnpm exec supabase link --project-ref YOUR_PROJECT_REF
   pnpm exec supabase db push
   ```

3. Do not run `supabase/seed.sql` in production. It contains explicitly fictional local fixtures.
4. Copy the project API URL to `SUPABASE_URL` and the service-role key to `SUPABASE_SERVICE_ROLE_KEY`. No Supabase key is used in browser code.
5. Confirm the migration applied, RLS is enabled, and `get_leaderboard`, `fulfill_payment`, `refund_payment`, and click RPCs exist.

## 2. Upstash

Create a Redis database close to the Vercel function region. Add its REST URL/token as `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`. Generate a separate high-entropy `CRON_SECRET`. Vercel calls `/api/cron/flush-clicks` daily from `vercel.json`; the route requires the bearer secret Vercel sends for cron requests.

## 3. Razorpay

Finish account activation/KYC, generate API keys for the intended mode, enable automatic capture, and create a webhook at:

```text
https://YOUR_DOMAIN/api/webhooks/razorpay
```

Subscribe to `payment.captured` and `payment.refunded`. Store the independently generated webhook secret as `RAZORPAY_WEBHOOK_SECRET`. Set `PAYMENT_PROVIDER=razorpay`. Keep `BID_CURRENCY=INR` unless the account has approval for the selected international currency.

## 4. Vercel environment

Import the GitHub repository into Vercel or deploy it with the Vercel integration. Configure the following for Production (and Preview where useful):

- Required core: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `PUBLIC_APP_URL`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_APP_DOMAIN`
- Payment: `PAYMENT_PROVIDER`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `WEBHOOK_PAYLOAD_HASH_KEY`, `BID_CURRENCY`, `BID_LOCALE`, `MIN_OPENING_BID`, `TOP_SPOT_INCREMENT`, `MAX_BID`
- Redis/cron: `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `CRON_SECRET`
- Admin: `ADMIN_BASIC_USERNAME`, `ADMIN_BASIC_PASSWORD`
- Public UI equivalents: `NEXT_PUBLIC_BRAND_NAME`, `NEXT_PUBLIC_MIN_OPENING_BID`, `NEXT_PUBLIC_TOP_SPOT_INCREMENT`
- Optional monitoring: `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_TRACES_SAMPLE_RATE`, `NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE`

Set `DEMO_MODE=false`. Never configure `PAYMENT_PROVIDER=test` in Production.

## 5. Domain and release

1. Attach the custom domain in Vercel and update its DNS records.
2. Set both app URL variables to the final HTTPS origin, update the webhook to that origin, and redeploy.
3. Run `pnpm verify` before deployment and let GitHub Actions complete on `main`.
4. Smoke test `/`, `/category/developer-tools`, one real `/product/[slug]`, a preview request, a test/live-mode checkout appropriate to the environment, payment polling, `/admin`, and an authenticated cron request.
5. Send a correctly signed harmless/unknown webhook and confirm 200/ignored; then run a provider Test Mode captured payment and replay its event to prove one credit.
6. Inspect Vercel function logs for early 4xx/5xx errors and confirm Sentry receives a controlled test exception if enabled.

Production payment credentials, KYC, provider activation, DNS ownership, and legal approval are human-controlled launch gates. Do not bypass them.
