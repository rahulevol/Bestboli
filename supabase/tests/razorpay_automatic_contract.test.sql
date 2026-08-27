begin;

select plan(82);

select ok(to_regprocedure('public.create_razorpay_payment_attempt(uuid,bigint,bigint,bigint,bigint,timestamptz)') is not null, 'attempt RPC exists');
select ok(to_regprocedure('public.mark_razorpay_payment_attention(uuid,text,jsonb)') is not null, 'attention RPC exists');
select ok(to_regprocedure('public.attach_razorpay_order(uuid,text,bigint,text,text)') is not null, 'order attach RPC exists');
select ok(to_regprocedure('public.record_razorpay_payment_event(text,text,text,text,text,bigint,text,text,text)') is not null, 'durable event RPC exists');
select ok(to_regprocedure('public.fulfill_razorpay_captured_payment(uuid,text,text,bigint,text,text,text,text)') is not null, 'capture fulfillment RPC exists');
select ok(to_regprocedure('public.reconcile_razorpay_refund(uuid,text,text,text,bigint,bigint,text,text,text,text)') is not null, 'refund reconciliation RPC exists');
select ok(to_regprocedure('public.reconcile_razorpay_failed_refund(uuid,text,text,text,bigint,text,text,text,text)') is not null, 'failed-refund reconciliation RPC exists');
select ok(to_regprocedure('public.claim_razorpay_refund_request(uuid,bigint,text)') is not null, 'refund claim RPC exists');
select ok(to_regprocedure('public.update_razorpay_refund_request(uuid,text,text,text,jsonb)') is not null, 'refund request update RPC exists');
select ok(to_regprocedure('public.expire_razorpay_payment_attempt(uuid,text,text,text)') is not null, 'guarded expiration RPC exists');
select ok(to_regprocedure('public.get_razorpay_admin_metrics(timestamptz)') is not null, 'admin metrics RPC exists');
select ok(to_regprocedure('public.publish_paid_listing_after_capture()') is not null, 'paid-listing publication guard exists');
select ok(
  exists (
    select 1
    from pg_trigger
    where tgname = 'payments_publish_paid_listing_after_capture'
      and tgrelid = 'public.payments'::regclass
      and not tgisinternal
  ),
  'captured payments have a publication trigger'
);
select ok((select relrowsecurity from pg_class where oid = 'public.payment_refunds'::regclass), 'refund ledger uses RLS');
select ok((select relrowsecurity from pg_class where oid = 'public.payment_refund_requests'::regclass), 'refund requests use RLS');
select ok(not has_function_privilege('anon', 'public.fulfill_razorpay_captured_payment(uuid,text,text,bigint,text,text,text,text)', 'EXECUTE'), 'anon cannot fulfill captures');
select ok(not has_function_privilege('authenticated', 'public.reconcile_razorpay_refund(uuid,text,text,text,bigint,bigint,text,text,text,text)', 'EXECUTE'), 'authenticated cannot reconcile refunds');
select ok(not has_function_privilege('authenticated', 'public.reconcile_razorpay_failed_refund(uuid,text,text,text,bigint,text,text,text,text)', 'EXECUTE'), 'authenticated cannot reconcile failed refunds');
select ok(has_function_privilege('service_role', 'public.fulfill_razorpay_captured_payment(uuid,text,text,bigint,text,text,text,text)', 'EXECUTE'), 'service role can fulfill captures');
select ok(has_function_privilege('service_role', 'public.claim_razorpay_refund_request(uuid,bigint,text)', 'EXECUTE'), 'service role can claim refunds');
select ok(has_function_privilege('service_role', 'public.reconcile_razorpay_failed_refund(uuid,text,text,text,bigint,text,text,text,text)', 'EXECUTE'), 'service role can reconcile failed refunds');
select ok(not has_function_privilege('service_role', 'public.fulfill_payment(uuid,text,text,text,text)', 'EXECUTE'), 'legacy generic fulfillment is disabled for service role');
select ok(not has_function_privilege('service_role', 'public.refund_payment(uuid,text,text)', 'EXECUTE'), 'legacy generic refund is disabled for service role');
select ok(not has_function_privilege('anon', 'public.get_razorpay_admin_metrics(timestamptz)', 'EXECUTE'), 'anon cannot inspect provider metrics');
select ok(has_function_privilege('service_role', 'public.get_razorpay_admin_metrics(timestamptz)', 'EXECUTE'), 'service role can inspect provider metrics');

create temporary table razorpay_context (
  listing_id uuid not null,
  bid_id uuid not null,
  payment_id uuid,
  attempt jsonb,
  request_id uuid,
  second_request_id uuid
) on commit drop;

with taxonomy as (
  select categories.id as category_id, subcategories.id as subcategory_id
  from public.categories as categories
  join public.subcategories as subcategories on subcategories.category_id = categories.id
  where categories.slug = 'books' and subcategories.slug = 'personal-finance'
), created as (
  select public.create_marketplace_submission(
    jsonb_build_object(
      'listing_type', 'product',
      'canonical_key', 'product:razorpay-pgtap-contract',
      'destination_url', 'https://example.com/razorpay-pgtap',
      'domain', 'example.com',
      'slug', 'razorpay-pgtap-contract',
      'display_name', 'Razorpay PgTAP Contract',
      'short_description', 'An automatic payment contract fixture.',
      'category_id', taxonomy.category_id,
      'subcategory_id', taxonomy.subcategory_id,
      'product_image_path', 'products/unassigned/33333333-3333-4333-8333-333333333333.png',
      'product_image_url', 'https://example.supabase.co/storage/v1/object/public/product-images/products/unassigned/33333333-3333-4333-8333-333333333333.png',
      'product_url', 'https://example.com/razorpay-pgtap',
      'submitter_email', 'razorpay-pgtap@example.com'
    ), 10000, 10000, 'BID-RZPGTAP1', true
  ) as result
  from taxonomy
)
insert into razorpay_context (listing_id, bid_id)
select (result ->> 'listing_id')::uuid, (result ->> 'pending_bid_id')::uuid
from created;

select is((select payment_method from public.pending_bids where id = (select bid_id from razorpay_context)), 'razorpay', 'new bid defaults to Razorpay');
select is(
  (select moderation_status::text from public.listings where id = (select listing_id from razorpay_context)),
  'pending',
  'approval-required fixture begins hidden'
);

with attempt as (
  select public.create_razorpay_payment_attempt(bid_id) as result
  from razorpay_context
)
update razorpay_context
set attempt = attempt.result,
    payment_id = (attempt.result ->> 'payment_id')::uuid
from attempt;

select is((select attempt ->> 'duplicate' from razorpay_context), 'false', 'first attempt is new');
select is((select (attempt ->> 'amount')::bigint from razorpay_context), 10000::bigint, 'attempt snapshots authoritative amount');
select is((select (attempt ->> 'current_total')::bigint from razorpay_context), 0::bigint, 'attempt snapshots current total');
select is((select (attempt ->> 'listing_id')::uuid from razorpay_context), (select listing_id from razorpay_context), 'attempt returns listing id');
select is((select attempt ->> 'listing_type' from razorpay_context), 'product', 'attempt returns listing type');
select is((public.create_razorpay_payment_attempt((select bid_id from razorpay_context)) ->> 'duplicate'), 'true', 'attempt replay is idempotent');

select is(
  (public.mark_razorpay_payment_attention(
    (select payment_id from razorpay_context), 'order_creation_ambiguous', '{"phase":"create"}'::jsonb
  ) ->> 'needs_attention'),
  'true',
  'ambiguous order creation is persisted'
);
select is((public.create_razorpay_payment_attempt((select bid_id from razorpay_context)) ->> 'attention_reason'), 'order_creation_ambiguous', 'attempt replay exposes attention reason');
select is(
  (public.attach_razorpay_order(
    (select payment_id from razorpay_context), 'order_PgTapAuto01', 10000, 'INR', 'BID-RZPGTAP1'
  ) ->> 'attached'),
  'true',
  'verified provider order attaches'
);
select is((select needs_attention from public.payments where id = (select payment_id from razorpay_context)), false, 'order attach clears ambiguity');

select is(
  (public.record_razorpay_payment_event(
    'evt_signature_pgtap', 'checkout.verified', repeat('s', 32),
    'order_PgTapAuto01', 'pay_PgTapAuto01', 10000, 'INR', 'signature_verified', null
  ) ->> 'processing_status'),
  'received',
  'signature-verified callback is accepted for authoritative refetch'
);

select is(
  (public.record_razorpay_payment_event(
    'evt_failed_pgtap', 'payment.failed', repeat('f', 32),
    'order_PgTapAuto01', null, 10000, 'INR', 'failed', 'card_declined'
  ) ->> 'status'),
  'pending',
  'failed attempt keeps the reusable order pending'
);
select is((select provider_status from public.payments where id = (select payment_id from razorpay_context)), 'failed', 'failed provider state is retained');

select is(
  (public.record_razorpay_payment_event(
    'evt_capture_pgtap', 'payment.captured', repeat('a', 32),
    'order_PgTapAuto01', 'pay_PgTapAuto01', 10000, 'INR', 'captured', null
  ) ->> 'processing_status'),
  'received',
  'capture event is durably recorded before fulfillment'
);
select is(
  (public.fulfill_razorpay_captured_payment(
    (select payment_id from razorpay_context), 'order_PgTapAuto01', 'pay_PgTapAuto01',
    10000, 'INR', 'evt_capture_pgtap', 'payment.captured', repeat('a', 32)
  ) ->> 'ranking_credited'),
  'true',
  'verified capture credits ranking'
);
set constraints payments_publish_paid_listing_after_capture immediate;
select is((select status::text from public.payments where id = (select payment_id from razorpay_context)), 'captured', 'payment becomes captured');
select is((select all_time_total from public.listings where id = (select listing_id from razorpay_context)), 10000::bigint, 'capture credits total once');
select is(
  (select moderation_status::text from public.listings where id = (select listing_id from razorpay_context)),
  'approved',
  'rank-credited capture publishes a pending listing'
);
select is(
  (select status::text from public.listing_submissions where listing_id = (select listing_id from razorpay_context)),
  'approved',
  'rank-credited capture approves the related submission'
);
select is((select status::text from public.pending_bids where id = (select bid_id from razorpay_context)), 'APPROVED', 'capture approves bid');
select is((select processing_status from public.payment_events where provider_event_id = 'evt_capture_pgtap'), 'processed', 'same durable event is promoted to processed');
select is(
  (public.fulfill_razorpay_captured_payment(
    (select payment_id from razorpay_context), 'order_PgTapAuto01', 'pay_PgTapAuto01',
    10000, 'INR', 'evt_capture_pgtap', 'payment.captured', repeat('a', 32)
  ) ->> 'duplicate'),
  'true',
  'capture replay is idempotent'
);
select is((select count(*) from public.activity where payment_id = (select payment_id from razorpay_context)), 1::bigint, 'capture creates one activity row');

update public.payments
set expires_at = clock_timestamp() - interval '1 minute'
where id = (select payment_id from razorpay_context);
select is(
  (public.expire_razorpay_payment_attempt(
    (select payment_id from razorpay_context), 'created_no_payments',
    'evt_expire_guard', repeat('e', 32)
  ) ->> 'expired'),
  'false',
  'reconciliation never expires a captured payment'
);
select is((select status::text from public.payments where id = (select payment_id from razorpay_context)), 'captured', 'captured state survives cleanup');

update razorpay_context
set request_id = (public.claim_razorpay_refund_request(payment_id, 3000, 'partial contract refund') ->> 'request_id')::uuid;
select is((select requested_amount from public.payment_refund_requests where id = (select request_id from razorpay_context)), 3000::bigint, 'partial refund amount is claimed');
select is((public.claim_razorpay_refund_request((select payment_id from razorpay_context), 3000, 'retry') ->> 'duplicate'), 'true', 'double-click reuses active refund claim');
select is(
  (public.record_razorpay_payment_event(
    'evt_refund_failed', 'refund.failed', repeat('f', 32),
    'order_PgTapAuto01', 'pay_PgTapAuto01', 3000, 'INR', 'failed', null
  ) ->> 'processing_status'),
  'received',
  'failed refund event is durably received'
);
select is(
  (public.reconcile_razorpay_failed_refund(
    (select payment_id from razorpay_context), 'order_PgTapAuto01', 'pay_PgTapAuto01',
    'rfnd_PgTapFail00', 3000, 'INR', 'evt_refund_failed', repeat('f', 32),
    (select request_reference from public.payment_refund_requests where id = (select request_id from razorpay_context))
  ) ->> 'status'),
  'failed',
  'provider-verified failed refund is terminal without ranking mutation'
);
select is((select status from public.payment_refund_requests where id = (select request_id from razorpay_context)), 'failed', 'failed refund releases the active request guard');
update razorpay_context
set request_id = (public.claim_razorpay_refund_request(payment_id, 3000, 'replacement after provider failure') ->> 'request_id')::uuid;
select is((select requested_amount from public.payment_refund_requests where id = (select request_id from razorpay_context)), 3000::bigint, 'a failed refund can be safely claimed again');
select is(
  (public.update_razorpay_refund_request(
    (select request_id from razorpay_context), 'rfnd_PgTapPart01', 'pending', null, '{"source":"pgtap"}'::jsonb
  ) ->> 'status'),
  'pending',
  'provider refund id attaches without mutating rank'
);
select is((select all_time_total from public.listings where id = (select listing_id from razorpay_context)), 10000::bigint, 'refund request alone does not change ranking');
select is(
  (public.record_razorpay_payment_event(
    'evt_refund_part', 'refund.processed', repeat('b', 32),
    'order_PgTapAuto01', 'pay_PgTapAuto01', 3000, 'INR', 'refunded', null
  ) ->> 'processing_status'),
  'received',
  'partial refund event accepts refund amount and remains received'
);
select is(
  (public.reconcile_razorpay_refund(
    (select payment_id from razorpay_context), 'order_PgTapAuto01', 'pay_PgTapAuto01',
    'rfnd_PgTapPart01', 3000, 3000, 'INR', 'evt_refund_part', repeat('b', 32)
  ) ->> 'fully_refunded'),
  'false',
  'partial verified refund reconciles'
);
select is((select all_time_total from public.listings where id = (select listing_id from razorpay_context)), 7000::bigint, 'partial refund reverses only its delta');
select is((select refund_amount from public.payments where id = (select payment_id from razorpay_context)), 3000::bigint, 'cumulative refund is stored');
select is((select status from public.payment_refund_requests where id = (select request_id from razorpay_context)), 'processed', 'verified ledger completes refund request');
select is(
  (public.reconcile_razorpay_refund(
    (select payment_id from razorpay_context), 'order_PgTapAuto01', 'pay_PgTapAuto01',
    'rfnd_PgTapPart01', 3000, 3000, 'INR', 'evt_refund_part', repeat('b', 32)
  ) ->> 'duplicate'),
  'true',
  'refund replay is idempotent'
);

update razorpay_context
set second_request_id = (public.claim_razorpay_refund_request(payment_id, null, 'remaining contract refund') ->> 'request_id')::uuid;
select is((select requested_amount from public.payment_refund_requests where id = (select second_request_id from razorpay_context)), 7000::bigint, 'next claim uses exactly the remaining amount');
select is(
  (public.update_razorpay_refund_request(
    (select second_request_id from razorpay_context), 'rfnd_PgTapFull02', 'pending', null, '{}'::jsonb
  ) ->> 'status'),
  'pending',
  'remaining provider refund attaches'
);
select is(
  (public.record_razorpay_payment_event(
    'evt_refund_full', 'refund.processed', repeat('c', 32),
    'order_PgTapAuto01', 'pay_PgTapAuto01', 7000, 'INR', 'refunded', null
  ) ->> 'processing_status'),
  'received',
  'full refund event is durably received'
);
select is(
  (public.reconcile_razorpay_refund(
    (select payment_id from razorpay_context), 'order_PgTapAuto01', 'pay_PgTapAuto01',
    'rfnd_PgTapFull02', 7000, 10000, 'INR', 'evt_refund_full', repeat('c', 32)
  ) ->> 'fully_refunded'),
  'true',
  'cumulative full refund reconciles'
);
select is((select all_time_total from public.listings where id = (select listing_id from razorpay_context)), 0::bigint, 'full cumulative refund removes remaining rank value');
select is((select status::text from public.payments where id = (select payment_id from razorpay_context)), 'refunded', 'payment becomes fully refunded');
select is((select status::text from public.pending_bids where id = (select bid_id from razorpay_context)), 'REFUNDED', 'linked bid becomes refunded');
select is((select count(*) from public.payment_refunds where payment_id = (select payment_id from razorpay_context)), 2::bigint, 'partial refunds remain append-only ledger rows');
select is((select sum(applied_amount) from public.payment_refunds where payment_id = (select payment_id from razorpay_context)), 10000::numeric, 'refund deltas apply exactly once');
select is((select count(*) from public.listing_daily_totals where listing_id = (select listing_id from razorpay_context)), 0::bigint, 'same-day full refund clears daily total');
select is(
  (public.get_razorpay_admin_metrics(clock_timestamp() - interval '1 day') ->> 'refunded_amount')::bigint,
  10000::bigint,
  'admin metrics use the verified cumulative refund ledger'
);

create temporary table late_capture_context (
  listing_id uuid not null,
  bid_id uuid not null,
  payment_id uuid
) on commit drop;

with taxonomy as (
  select categories.id as category_id, subcategories.id as subcategory_id
  from public.categories as categories
  join public.subcategories as subcategories on subcategories.category_id = categories.id
  where categories.slug = 'books' and subcategories.slug = 'personal-finance'
), created as (
  select public.create_marketplace_submission(
    jsonb_build_object(
      'listing_type', 'product',
      'canonical_key', 'product:razorpay-late-capture-contract',
      'destination_url', 'https://example.com/razorpay-late-capture',
      'domain', 'example.com',
      'slug', 'razorpay-late-capture-contract',
      'display_name', 'Razorpay Late Capture Contract',
      'short_description', 'A late capture contract fixture.',
      'category_id', taxonomy.category_id,
      'subcategory_id', taxonomy.subcategory_id,
      'product_image_path', 'products/unassigned/44444444-4444-4444-8444-444444444444.png',
      'product_image_url', 'https://example.supabase.co/storage/v1/object/public/product-images/products/unassigned/44444444-4444-4444-8444-444444444444.png',
      'product_url', 'https://example.com/razorpay-late-capture',
      'submitter_email', 'late-capture-pgtap@example.com'
    ), 10000, 10000, 'BID-RZPLATE1', false
  ) as result
  from taxonomy
)
insert into late_capture_context (listing_id, bid_id)
select (result ->> 'listing_id')::uuid, (result ->> 'pending_bid_id')::uuid
from created;

update late_capture_context
set payment_id = (
  public.create_razorpay_payment_attempt(bid_id) ->> 'payment_id'
)::uuid;

select is(
  (public.attach_razorpay_order(
    (select payment_id from late_capture_context), 'order_PgTapLate01', 10000, 'INR', 'BID-RZPLATE1'
  ) ->> 'attached'),
  'true',
  'late-capture fixture order attaches'
);
update public.pending_bids
set status = 'EXPIRED'
where id = (select bid_id from late_capture_context);
select is(
  (public.record_razorpay_payment_event(
    'evt_capture_late', 'payment.captured', repeat('9', 32),
    'order_PgTapLate01', 'pay_PgTapLate01', 10000, 'INR', 'captured', null
  ) ->> 'processing_status'),
  'received',
  'late capture is durably received'
);
select is(
  (public.fulfill_razorpay_captured_payment(
    (select payment_id from late_capture_context), 'order_PgTapLate01', 'pay_PgTapLate01',
    10000, 'INR', 'evt_capture_late', 'payment.captured', repeat('9', 32)
  ) ->> 'ranking_credited'),
  'false',
  'late capture is recorded without ranking credit'
);
select is((select status::text from public.pending_bids where id = (select bid_id from late_capture_context)), 'EXPIRED', 'late capture preserves terminal bid state');
select is((select all_time_total from public.listings where id = (select listing_id from late_capture_context)), 0::bigint, 'late capture does not change sponsored total');

select * from finish();
rollback;
