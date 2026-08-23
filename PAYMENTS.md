# Payments

## Provider lifecycle

1. The browser submits destination, category, and desired whole-unit target.
2. The server normalizes the identity, finds or creates the unique listing, and calculates `target total - current total`.
3. The server creates a Razorpay Order in integer minor units and stores a pending internal payment mapped to that order.
4. Standard Checkout receives the provider order ID and public key.
5. The browser success callback changes the UI to “Confirming”; it does not fulfill the listing.
6. Razorpay calls `/api/webhooks/razorpay` with the raw body, `X-Razorpay-Signature`, and `X-Razorpay-Event-Id`.
7. The endpoint verifies HMAC-SHA256 over the raw body, re-fetches the provider payment, checks captured state/order/amount/currency, and invokes `fulfill_payment`.
8. The UI polls `/api/payments/[id]/status` and then displays the confirmed total, current rank, share action, and listing link.

## Webhook events

The implementation acts on exactly:

- `payment.captured` — validates provider state and credits the listing once.
- `payment.refunded` — reconciles a provider-confirmed refund once.

All other events return a successful ignored response and cannot change rank. Subscribe to these two events for this implementation. Keep automatic capture enabled so an `authorized` payment reaches `captured`; an authorized-only payment never affects the board.

## Idempotency and races

Every provider event ID is unique in `payment_events`, every provider order maps to one internal payment, and the SQL function locks state inside one transaction. A replay returns 200 without a second increment. Concurrent successful payments serialize safely and each verified amount is credited once.

Checkout does not reserve a position. If another listing moves while a payment window is open, the original verified amount still applies to its listing but the resulting rank is whatever the board ordering produces at settlement.

## Refund policy implemented

The admin first requests a Razorpay refund. Rank does not change on that browser/admin response. When Razorpay sends `payment.refunded`, the database preserves the original financial row, marks it refunded, subtracts the amount from All-Time without going below zero, subtracts it from the original UTC daily bucket, refreshes tie state, and writes an audit log.

## Go-live checklist

- Finish Razorpay KYC and activate Live Mode.
- Generate Live Mode key ID/secret and never reuse Test Mode keys.
- Enable automatic payment capture.
- Add `https://YOUR_DOMAIN/api/webhooks/razorpay` in the Live Mode webhook settings.
- Create a strong, independent webhook secret and copy it to Vercel.
- Subscribe to `payment.captured` and `payment.refunded`.
- Test success, dismissal, failure, delayed webhook, replay, and refund before opening traffic.
- Use INR by default. Change `BID_CURRENCY` only to a currency enabled for the merchant account; foreign cards/currencies require Razorpay approval and the required policy/KYC material.
