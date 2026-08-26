begin;

set local app.allow_legacy_manual_upi = 'on';

select plan(83);

select ok(to_regprocedure('public.approve_manual_upi_bid(uuid,text,text)') is not null, 'manual approval RPC exists');
select ok(to_regprocedure('public.refund_manual_upi_payment(uuid,text,text)') is not null, 'manual refund RPC exists');
select ok(to_regprocedure('public.get_orphaned_payment_evidence(interval,integer)') is not null, 'orphaned private evidence cleanup RPC exists');
select ok(to_regprocedure('public.search_admin_pending_bid_ids(public.pending_bid_status,text,integer)') is not null, 'admin reconciliation search RPC exists');
select ok(
  pg_get_functiondef('public.fulfill_payment(uuid,text,text,text,text)'::regprocedure) like '%marketplace_business_date%'
    and pg_get_functiondef('public.marketplace_business_date(timestamptz)'::regprocedure) like '%utc_daily_cycle_started_at%'
    and pg_get_functiondef('public.marketplace_business_date(timestamptz)'::regprocedure) like '%Asia/Kolkata%',
  'provider fulfillment uses the guarded historical-to-UTC daily cutover'
);
select ok(not has_function_privilege('anon', 'public.approve_manual_upi_bid(uuid,text,text)', 'EXECUTE'), 'anon cannot approve payments');
select ok(not has_function_privilege('authenticated', 'public.approve_manual_upi_bid(uuid,text,text)', 'EXECUTE'), 'authenticated users cannot approve payments');
select ok(has_function_privilege('service_role', 'public.approve_manual_upi_bid(uuid,text,text)', 'EXECUTE'), 'service role can approve payments');
select ok(not has_function_privilege('anon', 'public.get_orphaned_payment_evidence(interval,integer)', 'EXECUTE'), 'anon cannot enumerate private evidence orphans');
select ok(has_function_privilege('service_role', 'public.get_orphaned_payment_evidence(interval,integer)', 'EXECUTE'), 'service role can reconcile aged evidence orphans');
select ok((select relrowsecurity from pg_class where oid = 'public.pending_bids'::regclass), 'pending bids use RLS');
select ok((select relrowsecurity from pg_class where oid = 'public.payment_audit_log'::regclass), 'payment audit uses RLS');
select is((select public from storage.buckets where id = 'product-images'), true, 'product images bucket is public');
select is((select public from storage.buckets where id = 'payment-screenshots'), false, 'payment evidence bucket is private');
select is(
  public.marketplace_business_date(clock_timestamp()),
  (clock_timestamp() at time zone 'UTC')::date,
  'fresh installs use the UTC calendar date immediately'
);

create temporary table contract_context (
  category_id uuid not null,
  subcategory_id uuid not null,
  first_listing_id uuid not null,
  first_bid_id uuid not null,
  second_listing_id uuid not null,
  second_bid_id uuid not null,
  provider_payment_id uuid,
  provider_capture jsonb,
  first_approval jsonb,
  first_refund jsonb,
  second_approval jsonb,
  second_refund jsonb
) on commit drop;

with taxonomy as (
  select categories.id as category_id, subcategories.id as subcategory_id
  from public.categories as categories
  join public.subcategories as subcategories on subcategories.category_id = categories.id
  where categories.slug = 'books' and subcategories.slug = 'personal-finance'
), first_created as (
  select public.create_marketplace_submission(
    jsonb_build_object(
      'listing_type', 'product',
      'canonical_key', 'product:pgtap-reconciliation-one',
      'destination_url', 'https://example.com/pgtap-one',
      'domain', 'example.com',
      'slug', 'pgtap-reconciliation-one',
      'display_name', 'PgTAP Reconciliation One',
      'short_description', 'A transaction-only product used for database contract testing.',
      'category_id', taxonomy.category_id,
      'subcategory_id', taxonomy.subcategory_id,
      'product_image_path', 'products/unassigned/11111111-1111-4111-8111-111111111111.png',
      'product_image_url', 'https://example.supabase.co/storage/v1/object/public/product-images/products/unassigned/11111111-1111-4111-8111-111111111111.png',
      'product_url', 'https://example.com/pgtap-one',
      'submitter_email', 'pgtap-one@example.com'
    ), 50000, 50000, 'BID-PGTAP01', false
  ) as result
  from taxonomy
), second_created as (
  select public.create_marketplace_submission(
    jsonb_build_object(
      'listing_type', 'product',
      'canonical_key', 'product:pgtap-reconciliation-two',
      'destination_url', 'https://example.com/pgtap-two',
      'domain', 'example.com',
      'slug', 'pgtap-reconciliation-two',
      'display_name', 'PgTAP Reconciliation Two',
      'short_description', 'A second transaction-only product for database contract testing.',
      'category_id', taxonomy.category_id,
      'subcategory_id', taxonomy.subcategory_id,
      'product_image_path', 'products/unassigned/22222222-2222-4222-8222-222222222222.png',
      'product_image_url', 'https://example.supabase.co/storage/v1/object/public/product-images/products/unassigned/22222222-2222-4222-8222-222222222222.png',
      'product_url', 'https://example.com/pgtap-two',
      'submitter_email', 'pgtap-two@example.com'
    ), 50000, 50000, 'BID-PGTAP02', false
  ) as result
  from taxonomy
)
insert into contract_context (
  category_id, subcategory_id, first_listing_id, first_bid_id, second_listing_id, second_bid_id
)
select
  taxonomy.category_id,
  taxonomy.subcategory_id,
  (first_created.result ->> 'listing_id')::uuid,
  (first_created.result ->> 'pending_bid_id')::uuid,
  (second_created.result ->> 'listing_id')::uuid,
  (second_created.result ->> 'pending_bid_id')::uuid
from taxonomy, first_created, second_created;

select is(
  (select count(*) from public.get_leaderboard('all-time', null, 100, 0, null, null)
   where id = (select first_listing_id from contract_context)),
  0::bigint,
  'unapproved payment intent is absent from the leaderboard'
);
select ok(
  (select expires_at between clock_timestamp() + interval '23 hours' and clock_timestamp() + interval '25 hours'
   from public.pending_bids where id = (select first_bid_id from contract_context)),
  'new payment intents expire instead of reserving identity forever'
);
select is(
  (public.finalize_product_image_claim(
    (select first_listing_id from contract_context),
    (select submission_id from public.pending_bids where id = (select first_bid_id from contract_context)),
    'products/unassigned/11111111-1111-4111-8111-111111111111.png',
    'products/' || (select first_listing_id::text from contract_context) || '/11111111-1111-4111-8111-111111111111.png',
    'https://example.supabase.co/storage/v1/object/public/product-images/products/' || (select first_listing_id::text from contract_context) || '/11111111-1111-4111-8111-111111111111.png'
  ) ->> 'duplicate'),
  'false',
  'a claimed image is atomically finalized against its product and submission'
);
select ok(
  (select product_image_path from public.products where listing_id = (select first_listing_id from contract_context))
    like 'products/' || (select first_listing_id::text from contract_context) || '/%',
  'the product records its finalized non-staging image path'
);

update public.pending_bids
set upi_reference = '991234567890', payer_email = 'pgtap-one@example.com',
    status = 'PAYMENT_SUBMITTED', payment_submitted_at = clock_timestamp()
where id = (select first_bid_id from contract_context);

update public.pending_bids
set upi_reference = '991234567890', payer_email = 'pgtap-two@example.com',
    status = 'PAYMENT_SUBMITTED', payment_submitted_at = clock_timestamp()
where id = (select second_bid_id from contract_context);

select is(
  (select duplicate_reference from public.pending_bids where id = (select second_bid_id from contract_context)),
  true,
  'a reused normalized UTR is flagged for review'
);

update public.pending_bids
set upi_reference = '881234567890'
where id = (select second_bid_id from contract_context);

select is(
  (select duplicate_reference from public.pending_bids where id = (select second_bid_id from contract_context)),
  false,
  'changing to an unused UTR clears the duplicate flag'
);

update contract_context
set first_approval = public.approve_manual_upi_bid(first_bid_id, 'pgtap-admin');

select is((select first_approval ->> 'duplicate' from contract_context), 'false', 'first approval is not a replay');
select is(
  (select provider from public.payments where id = (select (first_approval ->> 'payment_id')::uuid from contract_context)),
  'manual_upi',
  'approval creates a trusted manual UPI payment record'
);
select is((select all_time_total from public.listings where id = (select first_listing_id from contract_context)), 50000::bigint, 'approval credits all-time total once');
select is(
  (select amount from public.listing_daily_totals
   where listing_id = (select first_listing_id from contract_context)
     and date_utc = (clock_timestamp() at time zone 'UTC')::date),
  50000::bigint,
  'approval credits the UTC calendar date'
);
select is((select count(*) from public.activity where listing_id = (select first_listing_id from contract_context)), 1::bigint, 'approval creates one public activity row');
select is(
  (public.approve_manual_upi_bid((select first_bid_id from contract_context), 'pgtap-admin') ->> 'duplicate'),
  'true',
  'replayed approval is idempotent'
);
select is((select all_time_total from public.listings where id = (select first_listing_id from contract_context)), 50000::bigint, 'replayed approval cannot double-credit');
select is(
  (select count(*) from public.search_admin_pending_bid_ids('APPROVED', 'PgTAP Reconciliation', 10)
   where id = (select first_bid_id from contract_context)),
  1::bigint,
  'reconciliation search matches product name'
);
select is(
  (select count(*) from public.search_admin_pending_bid_ids('APPROVED', '500', 10)
   where id = (select first_bid_id from contract_context)),
  1::bigint,
  'reconciliation search matches whole-INR amount'
);

update public.categories set active = false where id = (select category_id from contract_context);

select throws_ok(
  format(
    'select public.create_marketplace_boost(%L::uuid, %L, null, 1000, 51000, %L)',
    (select first_listing_id from contract_context), 'boost@example.com', 'BID-PGBOOST'
  ),
  '55000',
  'listing_category_inactive',
  'boost refuses a disabled category'
);
update contract_context
set second_approval = public.approve_manual_upi_bid(second_bid_id, 'pgtap-admin');
select ok(
  (select second_approval ->> 'ranking_credited' = 'false'
     and second_approval ->> 'requires_refund' = 'true'
     and second_approval ->> 'reason' = 'listing_category_inactive'
   from contract_context),
  'verified manual money against newly inactive taxonomy is captured but not ranked'
);
select is(
  (select status::text from public.payments
   where id = (select (second_approval ->> 'payment_id')::uuid from contract_context)),
  'captured',
  'ineligible verified manual money remains a truthful captured payment record'
);
select is(
  (select all_time_total from public.listings where id = (select second_listing_id from contract_context)),
  0::bigint,
  'ineligible manual capture leaves the sponsored total unchanged'
);
update contract_context
set second_refund = public.refund_manual_upi_payment(
  (second_approval ->> 'payment_id')::uuid,
  'refund-admin',
  'BANK-RETURN-881234567890 completed'
);
select ok(
  (select second_refund ->> 'new_total' = '0' from contract_context)
  and (select status = 'refunded'
       from public.payments
       where id = (select (second_approval ->> 'payment_id')::uuid from contract_context)),
  'uncredited manual money can be externally returned and reconciled without reducing rank'
);

update contract_context
set first_refund = public.refund_manual_upi_payment(
  (first_approval ->> 'payment_id')::uuid,
  'refund-admin',
  'BANK-RETURN-991234567890 completed'
);

select is((select first_refund ->> 'duplicate' from contract_context), 'false', 'first manual refund reconciliation is not a replay');
select is((select status::text from public.pending_bids where id = (select first_bid_id from contract_context)), 'REFUNDED', 'refund synchronizes pending-bid status');
select is(
  (select status::text from public.payments where id = (select (first_approval ->> 'payment_id')::uuid from contract_context)),
  'refunded',
  'refund preserves and marks the captured payment'
);
select is((select all_time_total from public.listings where id = (select first_listing_id from contract_context)), 0::bigint, 'refund reverses the sponsored total');
select is(
  (select count(*) from public.payment_audit_log
   where pending_bid_id = (select first_bid_id from contract_context)
     and action = 'REFUND' and admin_identity = 'refund-admin'),
  1::bigint,
  'refund audit records the authenticated administrator'
);
select is(
  (public.refund_manual_upi_payment(
    (select (first_approval ->> 'payment_id')::uuid from contract_context),
    'refund-admin',
    'BANK-RETURN-991234567890 completed'
  ) ->> 'duplicate'),
  'true',
  'manual refund reconciliation is idempotent'
);
select throws_ok(
  format(
    'update public.payment_audit_log set reason = %L where pending_bid_id = %L::uuid',
    'erased', (select first_bid_id from contract_context)
  ),
  '55000',
  'payment_audit_log_is_immutable',
  'payment audit rows cannot be edited'
);

with created as (
  insert into public.payments (
    listing_id, provider, provider_order_id, currency, amount, target_total, status
  )
  values (
    (select first_listing_id from contract_context),
    'razorpay',
    'order_pgtap_ineligible_capture',
    'INR',
    10000,
    10000,
    'pending'
  )
  returning id
)
update contract_context
set provider_payment_id = created.id
from created;

update contract_context
set provider_capture = public.fulfill_payment(
  provider_payment_id,
  'pay_pgtap_ineligible_capture',
  'evt_pgtap_ineligible_capture',
  'payment.captured',
  md5('pgtap-ineligible-capture')
);

select is(
  (select provider_capture ->> 'requires_refund' from contract_context),
  'true',
  'provider capture against disabled taxonomy is flagged for refund'
);
select is(
  (select status::text from public.payments where id = (select provider_payment_id from contract_context)),
  'captured',
  'verified provider money is still recorded as captured'
);
select is(
  (select all_time_total from public.listings where id = (select first_listing_id from contract_context)),
  0::bigint,
  'ineligible provider capture receives no leaderboard credit'
);
select is(
  (select count(*) from public.moderation_logs
   where listing_id = (select first_listing_id from contract_context)
     and action = 'payment_capture_requires_refund'),
  1::bigint,
  'ineligible provider capture leaves an operator reconciliation trail'
);
select is(
  (public.refund_payment(
    (select provider_payment_id from contract_context),
    'evt_pgtap_ineligible_refund',
    md5('pgtap-ineligible-refund')
  ) ->> 'new_total'),
  '0',
  'refund of uncredited provider money does not reduce sponsored totals'
);
select is(
  (select status::text from public.payments where id = (select provider_payment_id from contract_context)),
  'refunded',
  'uncredited provider capture remains fully refundable'
);

update public.categories set active = true where id = (select category_id from contract_context);

create temporary table rejected_context (result jsonb not null) on commit drop;
insert into rejected_context (result)
select public.create_marketplace_submission(
  jsonb_build_object(
    'listing_type', 'product',
    'canonical_key', 'product:pgtap-rejected-release',
    'destination_url', 'https://example.com/pgtap-rejected-release',
    'domain', 'example.com',
    'slug', 'pgtap-rejected-release',
    'display_name', 'PgTAP Rejected Release',
    'short_description', 'A rejected zero-spend identity used to verify audit-safe cleanup.',
    'category_id', (select category_id from contract_context),
    'subcategory_id', (select subcategory_id from contract_context),
    'product_image_path', 'products/unassigned/66666666-6666-4666-8666-666666666666.png',
    'product_image_url', 'https://example.supabase.co/storage/v1/object/public/product-images/products/unassigned/66666666-6666-4666-8666-666666666666.png',
    'product_url', 'https://example.com/pgtap-rejected-release',
    'submitter_email', 'rejected-release@example.com'
  ), 50000, 50000, 'BID-REJECT01', false
);
update public.pending_bids
set upi_reference = '551234567890',
    status = 'PAYMENT_SUBMITTED',
    payment_submitted_at = clock_timestamp()
where id = (select (result ->> 'pending_bid_id')::uuid from rejected_context);
select is(
  (public.review_manual_upi_bid(
    (select (result ->> 'pending_bid_id')::uuid from rejected_context),
    'pgtap-admin',
    'REJECTED',
    'The claimed payment could not be verified.'
  ) ->> 'status'),
  'REJECTED',
  'a failed payment claim can be explicitly rejected with an audit reason'
);
select ok(
  (select product_image_path is null and product_image_url is null
   from public.products
   where listing_id = (select (result ->> 'listing_id')::uuid from rejected_context)),
  'rejecting an unpaid opening bid tombstones its public product media'
);
select is(
  (select count(*) from public.storage_cleanup_queue
   where path = 'products/unassigned/66666666-6666-4666-8666-666666666666.png'),
  1::bigint,
  'rejecting an unpaid opening bid durably queues its image for deletion'
);
update public.listings
set created_at = clock_timestamp() - interval '8 days'
where id = (select (result ->> 'listing_id')::uuid from rejected_context);
select is(
  public.queue_abandoned_marketplace_drafts(interval '7 days'),
  1,
  'cleanup releases an old rejected zero-spend listing identity'
);
select is(
  (select count(*) from public.listings
   where id = (select (result ->> 'listing_id')::uuid from rejected_context)),
  0::bigint,
  'the rejected listing no longer reserves its canonical identity'
);
select ok(
  (select count(*) = 1
   from public.pending_bids as bids
   where bids.id = (select (result ->> 'pending_bid_id')::uuid from rejected_context)
     and bids.status = 'REJECTED'
     and bids.listing_id is null)
  and exists (
    select 1 from public.payment_audit_log
    where pending_bid_id = (select (result ->> 'pending_bid_id')::uuid from rejected_context)
      and action = 'REJECT'
  ),
  'rejected payment and immutable audit evidence survive listing cleanup'
);

create temporary table post_capture_context (
  result jsonb not null,
  approval jsonb,
  moderation jsonb,
  refund jsonb
) on commit drop;
insert into post_capture_context (result)
select public.create_marketplace_submission(
  jsonb_build_object(
    'listing_type', 'product',
    'canonical_key', 'product:pgtap-post-capture-rejection',
    'destination_url', 'https://example.com/pgtap-post-capture-rejection',
    'domain', 'example.com',
    'slug', 'pgtap-post-capture-rejection',
    'display_name', 'PgTAP Post Capture Rejection',
    'short_description', 'A captured opening payment whose pending content is later rejected.',
    'category_id', (select category_id from contract_context),
    'subcategory_id', (select subcategory_id from contract_context),
    'product_image_path', 'products/unassigned/77777777-7777-4777-8777-777777777777.png',
    'product_image_url', 'https://example.supabase.co/storage/v1/object/public/product-images/products/unassigned/77777777-7777-4777-8777-777777777777.png',
    'product_url', 'https://example.com/pgtap-post-capture-rejection',
    'submitter_email', 'post-capture@example.com'
  ), 50000, 50000, 'BID-POSTCAP1', true
);
update public.pending_bids
set upi_reference = '441234567890',
    status = 'PAYMENT_SUBMITTED',
    payment_submitted_at = clock_timestamp()
where id = (select (result ->> 'pending_bid_id')::uuid from post_capture_context);
update post_capture_context
set approval = public.approve_manual_upi_bid(
  (result ->> 'pending_bid_id')::uuid,
  'pgtap-admin'
);
select ok(
  (select approval ->> 'ranking_credited' = 'true' from post_capture_context)
  and (select all_time_total = 50000 and moderation_status = 'pending'
       from public.listings
       where id = (select (result ->> 'listing_id')::uuid from post_capture_context)),
  'a verified opening payment may be credited while its content remains pending'
);
update post_capture_context
set moderation = public.moderate_marketplace_listing(
  (result ->> 'listing_id')::uuid,
  'pgtap-admin',
  'Reject never-public content after the payment was captured.',
  null, 'rejected', false,
  false, null,
  false, null,
  false, null, null, null
);
select ok(
  (select moderation ->> 'requires_refund' = 'true' from post_capture_context)
  and (select raw_metadata ->> 'requires_refund' = 'true'
         and raw_metadata ->> 'ranking_credited' = 'true'
       from public.payments
       where id = (select (approval ->> 'payment_id')::uuid from post_capture_context)),
  'rejecting a never-public captured placement exposes an explicit refund obligation'
);
select ok(
  exists (
    select 1 from public.moderation_logs
    where listing_id = (select (result ->> 'listing_id')::uuid from post_capture_context)
      and action = 'payment_capture_requires_refund'
  )
  and (select status = 'APPROVED'
       from public.pending_bids
       where id = (select (result ->> 'pending_bid_id')::uuid from post_capture_context)),
  'post-capture rejection preserves bank truth and leaves a durable operator trail'
);
select throws_ok(
  format(
    'select public.moderate_marketplace_listing(%L::uuid, %L, %L, %L::public.listing_status, %L::public.listing_moderation_status, false, false, null, false, null, false, null, null, null)',
    (select (result ->> 'listing_id')::uuid from post_capture_context),
    'pgtap-admin',
    'Attempt to reactivate before refund reconciliation.',
    'active',
    'approved'
  ),
  '55000',
  'listing_payment_requires_refund',
  'ordinary moderation cannot reactivate a placement while captured money still requires refund'
);
update post_capture_context
set refund = public.refund_manual_upi_payment(
  (approval ->> 'payment_id')::uuid,
  'refund-admin',
  'BANK-RETURN-441234567890 completed'
);
select ok(
  (select refund ->> 'new_total' = '0' from post_capture_context)
  and (select all_time_total = 0
       from public.listings
       where id = (select (result ->> 'listing_id')::uuid from post_capture_context))
  and (select status = 'REFUNDED'
       from public.pending_bids
       where id = (select (result ->> 'pending_bid_id')::uuid from post_capture_context)),
  'completed external return reverses the credited total and synchronizes settlement once'
);

create temporary table reopen_context (result jsonb not null) on commit drop;
insert into reopen_context (result)
select public.create_marketplace_submission(
  jsonb_build_object(
    'listing_type', 'product',
    'canonical_key', 'product:pgtap-reconciliation-one',
    'destination_url', 'https://example.com/pgtap-one',
    'domain', 'example.com',
    'slug', 'pgtap-reconciliation-one',
    'display_name', 'PgTAP Reconciliation One Reopened',
    'short_description', 'A fully refunded product may start a fresh opening-payment intent.',
    'category_id', (select category_id from contract_context),
    'subcategory_id', (select subcategory_id from contract_context),
    'product_image_path', 'products/unassigned/55555555-5555-4555-8555-555555555555.png',
    'product_image_url', 'https://example.supabase.co/storage/v1/object/public/product-images/products/unassigned/55555555-5555-4555-8555-555555555555.png',
    'product_url', 'https://example.com/pgtap-one',
    'submitter_email', 'reopened@example.com'
  ), 50000, 50000, 'BID-REOPEN01', false
);
select is(
  (select result ->> 'listing_id' from reopen_context),
  (select first_listing_id::text from contract_context),
  'a fully refunded nonlegacy listing can start a fresh opening submission'
);
select is(
  (select status::text from public.pending_bids
   where id = (select (result ->> 'pending_bid_id')::uuid from reopen_context)),
  'AWAITING_PAYMENT',
  'the reopened identity receives a new uncredited opening-payment intent'
);
select is(
  (select count(*) from public.payments where listing_id = (select first_listing_id from contract_context)),
  2::bigint,
  'reopening preserves the complete historical refunded-payment ledger'
);

create temporary table retry_context (
  first_result jsonb not null,
  second_result jsonb
) on commit drop;

insert into retry_context (first_result)
select public.create_marketplace_submission(
  jsonb_build_object(
    'listing_type', 'product',
    'canonical_key', 'product:pgtap-abandoned-retry',
    'destination_url', 'https://example.com/pgtap-retry',
    'domain', 'example.com',
    'slug', 'pgtap-abandoned-retry',
    'display_name', 'PgTAP Abandoned Retry',
    'short_description', 'A retryable unpaid product identity used for a database contract test.',
    'brand_name', 'pGtAp aBaNdOnEd bRaNd',
    'brand_description', 'This untrusted shared description must not be published.',
    'brand_logo_url', 'https://attacker.example/logo.png',
    'category_id', (select category_id from contract_context),
    'subcategory_id', (select subcategory_id from contract_context),
    'product_image_path', 'products/unassigned/33333333-3333-4333-8333-333333333333.png',
    'product_image_url', 'https://example.supabase.co/storage/v1/object/public/product-images/products/unassigned/33333333-3333-4333-8333-333333333333.png',
    'product_url', 'https://example.com/pgtap-retry',
    'submitter_email', 'retry-one@example.com'
  ), 50000, 50000, 'BID-RETRY01', false
);

update public.pending_bids
set expires_at = clock_timestamp() - interval '1 second'
where id = (select (first_result ->> 'pending_bid_id')::uuid from retry_context);

update retry_context
set second_result = public.create_marketplace_submission(
  jsonb_build_object(
    'listing_type', 'product',
    'canonical_key', 'product:pgtap-abandoned-retry',
    'destination_url', 'https://example.com/pgtap-retry',
    'domain', 'example.com',
    'slug', 'pgtap-abandoned-retry',
    'display_name', 'PgTAP Abandoned Retry',
    'short_description', 'A legitimate retry can replace an abandoned unpaid product intent.',
    'category_id', (select category_id from contract_context),
    'subcategory_id', (select subcategory_id from contract_context),
    'product_image_path', 'products/unassigned/44444444-4444-4444-8444-444444444444.png',
    'product_image_url', 'https://example.supabase.co/storage/v1/object/public/product-images/products/unassigned/44444444-4444-4444-8444-444444444444.png',
    'product_url', 'https://example.com/pgtap-retry',
    'submitter_email', 'retry-two@example.com'
  ), 50000, 50000, 'BID-RETRY02', false
);

select is(
  (select second_result ->> 'listing_id' from retry_context),
  (select first_result ->> 'listing_id' from retry_context),
  'a retry reuses the unpaid canonical identity instead of being blocked'
);
select is(
  (select status::text from public.pending_bids
   where id = (select (first_result ->> 'pending_bid_id')::uuid from retry_context)),
  'EXPIRED',
  'the superseded unpaid intent is explicitly expired'
);
select ok(
  (select name = 'Pgtap Abandoned Brand'
     and description is null and logo_url is null and website_url is null and instagram_url is null
   from public.brands where normalized_name = 'pgtap abandoned brand'),
  'an anonymous draft gets neutral brand casing and cannot write shared metadata'
);
update public.brands
set verified = true
where normalized_name = 'pgtap abandoned brand';
select public.moderate_marketplace_listing(
  (select (second_result ->> 'listing_id')::uuid from retry_context),
  'pgtap-admin',
  'Product identity review must remain listing scoped',
  null, 'rejected', false,
  false, null,
  false, null,
  false, null, null, null
);
select is(
  (select verified from public.brands where normalized_name = 'pgtap abandoned brand'),
  true,
  'moderating a product cannot overwrite its shared brand verification state'
);
select ok(
  (select product_image_path is null and product_image_url is null
   from public.products
   where listing_id = (select (second_result ->> 'listing_id')::uuid from retry_context))
  and exists (
    select 1 from public.storage_cleanup_queue
    where path = 'products/unassigned/44444444-4444-4444-8444-444444444444.png'
  ),
  'trusted product rejection tombstones and queues its public product media'
);
update public.brands
set verified = false
where normalized_name = 'pgtap abandoned brand';
select is(
  (select count(*) from public.storage_cleanup_queue
   where path = 'products/unassigned/33333333-3333-4333-8333-333333333333.png'),
  1::bigint,
  'a canonical retry durably queues its superseded product image for deletion'
);

update public.pending_bids
set expires_at = clock_timestamp() - interval '1 second'
where id = (select (second_result ->> 'pending_bid_id')::uuid from retry_context);
update public.listings
set created_at = clock_timestamp() - interval '8 days'
where id = (select (second_result ->> 'listing_id')::uuid from retry_context);
select is(
  public.queue_abandoned_marketplace_drafts(interval '7 days'),
  1,
  'the cleanup transaction removes an old fully expired unpaid draft'
);
select is(
  (select count(*) from public.listings
   where id = (select (second_result ->> 'listing_id')::uuid from retry_context)),
  0::bigint,
  'abandoned draft cleanup releases the canonical listing identity'
);
select is(
  (select count(*) from public.brands where normalized_name = 'pgtap abandoned brand'),
  0::bigint,
  'abandoned draft cleanup removes its orphaned unverified brand identity'
);
select is(
  (select count(*) from public.storage_cleanup_queue
   where path = 'products/unassigned/44444444-4444-4444-8444-444444444444.png'),
  1::bigint,
  'abandoned draft cleanup durably queues its claimed image for deletion'
);

create temporary table daily_refund_context (
  listing_id uuid not null,
  first_payment_id uuid not null,
  second_payment_id uuid not null,
  first_at timestamptz not null,
  second_at timestamptz not null
) on commit drop;

with created_listing as (
  insert into public.listings (
    canonical_key, destination_url, domain, slug, display_name, description,
    category_id, listing_type, moderation_status, legacy_migrated,
    all_time_total, status
  )
  values (
    'website:pgtap-daily-refund-order',
    'https://example.com/pgtap-daily-refund-order',
    'example.com',
    'pgtap-daily-refund-order',
    'PgTAP Daily Refund Order',
    'A deterministic today-ranking refund contract.',
    (select category_id from contract_context),
    'website', 'approved', false, 20000, 'active'
  )
  returning id
), capture_times as (
  select
    ((public.marketplace_business_date(clock_timestamp())::timestamp + time '09:00') at time zone 'UTC') as first_at,
    ((public.marketplace_business_date(clock_timestamp())::timestamp + time '10:00') at time zone 'UTC') as second_at
), first_payment as (
  insert into public.payments (
    listing_id, provider, provider_order_id, provider_payment_id, currency,
    amount, target_total, status, captured_at, raw_metadata
  )
  select id, 'razorpay', 'order_pgtap_daily_first', 'pay_pgtap_daily_first',
         'INR', 10000, 10000, 'captured', capture_times.first_at,
         jsonb_build_object('ranking_credited', true)
  from created_listing, capture_times
  returning id
), second_payment as (
  insert into public.payments (
    listing_id, provider, provider_order_id, provider_payment_id, currency,
    amount, target_total, status, captured_at, raw_metadata
  )
  select id, 'razorpay', 'order_pgtap_daily_second', 'pay_pgtap_daily_second',
         'INR', 10000, 20000, 'captured', capture_times.second_at,
         jsonb_build_object('ranking_credited', true)
  from created_listing, capture_times
  returning id
)
insert into daily_refund_context (listing_id, first_payment_id, second_payment_id, first_at, second_at)
select created_listing.id, first_payment.id, second_payment.id, capture_times.first_at, capture_times.second_at
from created_listing, first_payment, second_payment, capture_times;

insert into public.listing_daily_totals (listing_id, date_utc, amount, first_payment_at)
select listing_id, public.marketplace_business_date(first_at), 20000, first_at
from daily_refund_context;

select public.refund_payment(
  (select first_payment_id from daily_refund_context),
  'evt_pgtap_daily_first_refund',
  md5('pgtap-daily-first-refund')
);
select ok(
  (select amount = 10000 and first_payment_at = (select second_at from daily_refund_context)
   from public.listing_daily_totals
   where listing_id = (select listing_id from daily_refund_context)
     and date_utc = public.marketplace_business_date(clock_timestamp())),
  'same-day refund recomputes amount and tie timestamp from remaining captured money'
);
select public.refund_payment(
  (select second_payment_id from daily_refund_context),
  'evt_pgtap_daily_second_refund',
  md5('pgtap-daily-second-refund')
);
select is(
  (select count(*) from public.listing_daily_totals
   where listing_id = (select listing_id from daily_refund_context)),
  0::bigint,
  'refunding the final same-day payment removes the empty daily ranking row'
);

create temporary table brand_capture_context (
  first_result jsonb not null,
  second_result jsonb not null,
  first_approval jsonb,
  second_approval jsonb,
  second_refund jsonb
) on commit drop;

insert into brand_capture_context (first_result, second_result)
select
  public.create_marketplace_submission(
    jsonb_build_object(
      'listing_type', 'brand',
      'canonical_key', 'brand:pgtap-shared-brand-one',
      'destination_url', 'https://example.com/pgtap-brand-one',
      'domain', 'example.com',
      'slug', 'pgtap-shared-brand-one',
      'display_name', 'PgTAP Shared Brand',
      'category_id', (select category_id from contract_context),
      'website_url', 'https://example.com/pgtap-brand-one',
      'submitter_email', 'brand-one@example.com'
    ), 50000, 50000, 'BID-BRAND01', true
  ),
  public.create_marketplace_submission(
    jsonb_build_object(
      'listing_type', 'brand',
      'canonical_key', 'brand:pgtap-shared-brand-two',
      'destination_url', 'https://example.com/pgtap-brand-two',
      'domain', 'example.com',
      'slug', 'pgtap-shared-brand-two',
      'display_name', 'pgtap shared brand',
      'category_id', (select category_id from contract_context),
      'website_url', 'https://example.com/pgtap-brand-two',
      'submitter_email', 'brand-two@example.com'
    ), 50000, 50000, 'BID-BRAND02', true
  );

select ok(
  (select first_listing.brand_id = second_listing.brand_id
     and shared_brand.name = 'Pgtap Shared Brand'
     and shared_brand.slug ~ '^pgtap-shared-brand-[0-9a-f]{8}$'
   from brand_capture_context as context
   join public.listings as first_listing on first_listing.id = (context.first_result ->> 'listing_id')::uuid
   join public.listings as second_listing on second_listing.id = (context.second_result ->> 'listing_id')::uuid
   join public.brands as shared_brand on shared_brand.id = first_listing.brand_id),
  'case variants resolve to one neutral deterministic brand identity'
);

update public.pending_bids
set upi_reference = case
      when id = (select (first_result ->> 'pending_bid_id')::uuid from brand_capture_context) then '771234567890'
      else '661234567890'
    end,
    status = 'PAYMENT_SUBMITTED',
    payment_submitted_at = clock_timestamp()
where id in (
  (select (first_result ->> 'pending_bid_id')::uuid from brand_capture_context),
  (select (second_result ->> 'pending_bid_id')::uuid from brand_capture_context)
);

update brand_capture_context
set first_approval = public.approve_manual_upi_bid(
      (first_result ->> 'pending_bid_id')::uuid,
      'pgtap-admin'
    ),
    second_approval = public.approve_manual_upi_bid(
      (second_result ->> 'pending_bid_id')::uuid,
      'pgtap-admin'
    );
select ok(
  (select first_approval ->> 'ranking_credited' = 'true'
     and second_approval ->> 'ranking_credited' = 'false'
     and second_approval ->> 'requires_refund' = 'true'
   from brand_capture_context)
  and (select count(*) = 2
       from public.payments
       where id in (
         (select (first_approval ->> 'payment_id')::uuid from brand_capture_context),
         (select (second_approval ->> 'payment_id')::uuid from brand_capture_context)
       ) and status = 'captured'),
  'a duplicate paid brand capture is recorded truthfully without double-ranking'
);
select is(
  (public.moderate_marketplace_listing(
    (select (first_result ->> 'listing_id')::uuid from brand_capture_context),
    'pgtap-admin',
    'Approve the single ranked placement for this shared brand identity.',
    null, 'approved', false,
    false, null,
    false, null,
    false, null, null, null
  ) ->> 'moderation_status'),
  'approved',
  'the one credited pending brand placement can be moderated without a uniqueness conflict'
);

update brand_capture_context
set second_refund = public.refund_manual_upi_payment(
  (second_approval ->> 'payment_id')::uuid,
  'refund-admin',
  'BANK-RETURN-661234567890 completed'
);
select ok(
  (select second_refund ->> 'new_total' = '0' from brand_capture_context)
  and (select all_time_total = 0
       from public.listings
       where id = (select (second_result ->> 'listing_id')::uuid from brand_capture_context))
  and (select all_time_total = 50000
       from public.listings
       where id = (select (first_result ->> 'listing_id')::uuid from brand_capture_context)),
  'refunding uncredited duplicate-brand money leaves the ranked placement unchanged'
);

update public.marketplace_runtime_settings
set india_daily_cutover_date = date '2030-01-03',
    utc_daily_cycle_started_at = timestamptz '2031-01-01 00:00:00+00'
where singleton;
select is(
  public.marketplace_business_date(timestamptz '2030-01-01 20:00:00+00'),
  date '2030-01-01',
  'upgrades retain UTC buckets before the guarded India-midnight cutover'
);
select is(
  public.marketplace_business_date(timestamptz '2030-01-02 20:00:00+00'),
  date '2030-01-03',
  'upgrades switch cleanly to India dates at the configured midnight'
);
update public.marketplace_runtime_settings
set utc_daily_cycle_started_at = timestamptz '2030-01-02 00:00:00+00'
where singleton;
select is(
  public.marketplace_business_date(timestamptz '2030-01-02 20:00:00+00'),
  date '2030-01-02',
  'new activity uses UTC after the global daily-cycle cutover'
);
select ok(
  (select count(*) > 0 from public.listings where legacy_migrated and listing_type = 'website'),
  'pre-migration listings remain mapped to websites'
);
select is(
  (select subcategories.category_id from public.subcategories as subcategories
   where subcategories.id = (select subcategory_id from contract_context)),
  (select category_id from contract_context),
  'subcategory remains relationally attached to its category'
);

select * from finish();
rollback;
