# Best Boli

Best Boli is a transparent paid-attention leaderboard for products, websites, and X accounts. Its public rule is deliberately simple: verified cumulative spend decides the rank. New entries pay once to join; existing entries pay only the difference between their stored total and their requested target.

The application is a production-oriented Next.js 16 project with Supabase PostgreSQL, Razorpay Standard Checkout, signed and idempotent webhooks, Upstash-backed rate limits/presence/click buffering, protected moderation tools, Vitest coverage, Playwright journeys, GitHub Actions, and Vercel configuration.

## Local development

Requirements: Node.js 22+, pnpm 11.19, and Docker if running Supabase locally.

```bash
pnpm install
cp .env.example .env.local
pnpm db:start
pnpm db:reset
PAYMENT_PROVIDER=test DEMO_MODE=true pnpm dev
```

The test payment adapter and `/api/test/capture` route work only when `NODE_ENV` is not `production` and `PAYMENT_PROVIDER=test`. Production fails closed without a database and real Razorpay configuration.

## Commands

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm test:e2e
pnpm build
pnpm verify
```

## Ranking

All-Time ordering is `all_time_total DESC, rank_achieved_at ASC`. Today uses only captured money after 00:00 UTC while every captured payment also increases All-Time. Money is stored as integer minor units. Checkout never reserves a rank and the server calculates every payable delta.

## Project map

- `src/app` — server-rendered pages, APIs, metadata, admin, and redirects
- `src/components` — the small client interaction surface
- `src/lib` — ranking, payments, repositories, URL security, metadata, Redis, and analytics
- `supabase/migrations` — production schema, indexes, RLS, grants, and atomic fulfillment RPCs
- `supabase/seed.sql` — local-only fictional development fixtures
- `tests` — unit, integration, and browser journeys

See [ARCHITECTURE.md](ARCHITECTURE.md), [SECURITY.md](SECURITY.md), [PAYMENTS.md](PAYMENTS.md), and [DEPLOYMENT.md](DEPLOYMENT.md) before operating the service.

The legal pages are launch templates, not legal advice. Have qualified counsel review them before accepting real payments.

Concept inspired by the public pay-to-rank experiment outbid.lol; the implementation, design, brand, and copy are original.
