# Best Boli

Best Boli is an open sponsored discovery marketplace. Products, brands, websites, apps and services compete for transparent positions: eligible completed promotional bids decide the main rank. Existing listings pay only the server-calculated difference between their stored total and a new target.

The application is a production-oriented Next.js 16 project with Supabase PostgreSQL, public product-image storage, Razorpay Checkout and verified webhooks, protected operations tools, Vitest coverage, Playwright journeys, and a Render deployment blueprint.

## Local development

Requirements: Node.js 22+, pnpm 11.19, and Docker for local Supabase.

```bash
pnpm install
cp .env.example .env.local
pnpm db:start
pnpm db:reset
PAYMENT_PROVIDER=test DEMO_MODE=true pnpm dev
```

The built-in test provider is development-only and confirms payments through the protected `/api/test/capture` path. Production uses `PAYMENT_PROVIDER=razorpay`, `RAZORPAY_MODE=live`, matching public/server key IDs, a server-only key secret, and an independent webhook secret. Production fails closed without Supabase, distributed rate limits, and valid payment configuration.

## Commands

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm test:db
pnpm test:e2e
pnpm build
pnpm deployment:check preview
pnpm deployment:check production
pnpm verify
pnpm verify:full
```

## Ranking and visibility

- All-time order: `all_time_total DESC, rank_achieved_at ASC`.
- Today uses eligible completed payments for the UTC calendar date.
- Money is always stored as integer paise; the browser never chooses the payable amount.
- A pending order or client checkout callback never reserves a position or changes a public total.
- A non-legacy listing becomes public after verified capture. Operators can still suspend, reject or remove it from the protected admin tools.
- Verified identity is separate from paid rank and is never granted automatically by payment.
- Capture and refund fulfillment are atomic and idempotent; provider-event replay cannot double-credit or double-reverse rank.

## Project map

- `src/app` — marketplace pages, APIs, metadata, protected admin, webhooks, and redirects
- `src/components` — product cards, submission flows, Razorpay Checkout, and small client interactions
- `src/lib` — ranking, payments, repositories, storage, URL security, and analytics
- `supabase/migrations` — schema, taxonomy, RLS, grants, payment ledger, and atomic fulfillment RPCs
- `supabase/seed.sql` — local-only fictional fixtures
- `tests` — unit, integration, privacy, payment, database-contract, and browser journeys

Read [ARCHITECTURE.md](ARCHITECTURE.md), [SECURITY.md](SECURITY.md), [PAYMENTS.md](PAYMENTS.md), and [DEPLOYMENT.md](DEPLOYMENT.md) before operating the service.

Internal legal-review status and operator follow-ups are tracked in `LEGAL_REVIEW.md`; public legal pages do not expose implementation TODOs.
