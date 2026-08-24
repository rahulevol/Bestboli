-- Razorpay-backed automatic payment attempts for marketplace submissions and boosts.
-- Historical manual-UPI bids, payment evidence, and audit rows remain intact, but
-- every newly-created unpaid bid is normalized to Razorpay unless a trusted
-- migration/test session explicitly opts into the legacy path.

alter table public.pending_bids
  drop constraint if exists pending_bids_payment_method_check,
  drop constraint if exists pending_bids_submitted_reference_check;

alter table public.pending_bids
  alter column payment_method set default 'razorpay',
  add constraint pending_bids_payment_method_check
    check (payment_method in ('manual_upi', 'razorpay')),
  add constraint pending_bids_submitted_reference_check check (
    payment_method <> 'manual_upi'
    or status not in ('PAYMENT_SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REFUNDED')
    or normalized_upi_reference is not null
  );

create function public.default_new_pending_bid_to_razorpay()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.payment_method = 'manual_upi'
     and new.status in ('CREATED', 'AWAITING_PAYMENT')
     and coalesce(current_setting('app.allow_legacy_manual_upi', true), '') <> 'on' then
    new.payment_method := 'razorpay';
  end if;
  return new;
end;
$$;

create trigger pending_bids_default_to_razorpay
before insert on public.pending_bids
for each row execute function public.default_new_pending_bid_to_razorpay();

alter table public.payments
  alter column provider_order_id drop not null,
  add column internal_reference text,
  add column current_total_snapshot bigint,
  add column estimated_rank bigint,
  add column updated_at timestamptz,
  add column authorized_at timestamptz,
  add column checkout_opened_at timestamptz,
  add column expires_at timestamptz,
  add column expired_at timestamptz,
  add column refunded_at timestamptz,
  add column refund_amount bigint not null default 0,
  add column failure_reason text,
  add column provider_status text,
  add column needs_attention boolean not null default false,
  add column attention_reason text;

update public.payments as payments
set internal_reference = coalesce(
      pending_bids.payment_reference,
      nullif(left(payments.provider_order_id, 80), ''),
      'LEGACY-' || replace(payments.id::text, '-', '')
    ),
    current_total_snapshot = greatest(payments.target_total - payments.amount, 0),
    updated_at = payments.created_at,
    provider_status = case payments.status
      when 'captured' then 'captured'
      when 'failed' then 'failed'
      when 'refunded' then 'refunded'
      else 'created'
    end,
    refund_amount = case when payments.status = 'refunded' then payments.amount else 0 end,
    refunded_at = case
      when payments.status = 'refunded' then coalesce(payments.captured_at, payments.created_at)
      else null
    end
from public.pending_bids
where pending_bids.id = payments.pending_bid_id;

update public.payments as payments
set internal_reference = coalesce(
      payments.internal_reference,
      nullif(left(payments.provider_order_id, 80), ''),
      'LEGACY-' || replace(payments.id::text, '-', '')
    ),
    current_total_snapshot = coalesce(
      payments.current_total_snapshot,
      greatest(payments.target_total - payments.amount, 0)
    ),
    updated_at = coalesce(payments.updated_at, payments.created_at),
    provider_status = coalesce(
      payments.provider_status,
      case payments.status
        when 'captured' then 'captured'
        when 'failed' then 'failed'
        when 'refunded' then 'refunded'
        else 'created'
      end
    ),
    refund_amount = case when payments.status = 'refunded' then payments.amount else payments.refund_amount end,
    refunded_at = case
      when payments.status = 'refunded' then coalesce(payments.refunded_at, payments.captured_at, payments.created_at)
      else payments.refunded_at
    end
where payments.internal_reference is null
   or payments.current_total_snapshot is null
   or payments.updated_at is null
   or payments.provider_status is null
   or (payments.status = 'refunded' and payments.refund_amount <> payments.amount);

alter table public.payments
  alter column internal_reference set not null,
  alter column current_total_snapshot set not null,
  alter column updated_at set not null,
  alter column updated_at set default clock_timestamp(),
  add constraint payments_internal_reference_key unique (internal_reference),
  add constraint payments_internal_reference_check
    check (char_length(btrim(internal_reference)) between 6 and 80),
  add constraint payments_current_total_snapshot_check
    check (current_total_snapshot >= 0 and current_total_snapshot % 100 = 0),
  add constraint payments_estimated_rank_check
    check (estimated_rank is null or estimated_rank > 0),
  add constraint payments_refund_amount_check
    check (refund_amount between 0 and amount),
  add constraint payments_provider_status_check check (
    provider_status is null
    or provider_status in ('created', 'attempted', 'authorized', 'captured', 'failed', 'refunded', 'expired')
  ),
  add constraint payments_failure_reason_check
    check (failure_reason is null or char_length(failure_reason) <= 2000),
  add constraint payments_attention_reason_check
    check (attention_reason is null or char_length(attention_reason) <= 2000),
  add constraint payments_razorpay_capture_identity_check check (
    provider <> 'razorpay'
    or status not in ('captured', 'refunded')
    or (
      provider_order_id is not null
      and provider_payment_id is not null
      and currency = 'INR'
    )
  );

create function public.default_payment_automatic_fields()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.internal_reference := coalesce(
    nullif(btrim(new.internal_reference), ''),
    nullif(left(new.provider_order_id, 80), ''),
    'PAY-' || replace(new.id::text, '-', '')
  );
  new.current_total_snapshot := coalesce(
    new.current_total_snapshot,
    greatest(new.target_total - new.amount, 0)
  );
  new.updated_at := coalesce(new.updated_at, new.created_at, clock_timestamp());
  new.provider_status := coalesce(
    new.provider_status,
    case new.status
      when 'captured' then 'captured'
      when 'failed' then 'failed'
      when 'refunded' then 'refunded'
      else 'created'
    end
  );
  if new.status = 'refunded' then
    new.refund_amount := new.amount;
    new.refunded_at := coalesce(new.refunded_at, new.captured_at, new.created_at, clock_timestamp());
  end if;
  return new;
end;
$$;

create trigger payments_default_automatic_fields
before insert on public.payments
for each row execute function public.default_payment_automatic_fields();

create trigger payments_set_marketplace_updated_at
before update on public.payments
for each row execute function public.set_marketplace_updated_at();

alter table public.payment_events
  add column payment_id uuid references public.payments(id) on delete restrict,
  add column provider_order_id text,
  add column provider_payment_id text,
  add column received_at timestamptz not null default clock_timestamp(),
  add column processing_status text not null default 'processed',
  add column error_message text;

update public.payment_events
set received_at = processed_at;

alter table public.payment_events
  alter column processed_at drop not null,
  add constraint payment_events_processing_status_check check (
    processing_status in ('received', 'processed', 'duplicate', 'ignored', 'needs_attention', 'failed')
  ),
  add constraint payment_events_provider_order_id_check
    check (provider_order_id is null or char_length(provider_order_id) between 6 and 100),
  add constraint payment_events_provider_payment_id_check
    check (provider_payment_id is null or char_length(provider_payment_id) between 6 and 100),
  add constraint payment_events_error_message_check
    check (error_message is null or char_length(error_message) <= 2000);

create index payment_events_payment_received_idx
  on public.payment_events (payment_id, received_at desc)
  where payment_id is not null;
create index payment_events_attention_received_idx
  on public.payment_events (received_at desc)
  where processing_status = 'needs_attention';

create function public.protect_payment_event_identity()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'payment_events_are_append_only' using errcode = '55000';
  end if;
  if old.provider_event_id is distinct from new.provider_event_id
     or old.provider is distinct from new.provider
     or old.event_type is distinct from new.event_type
     or old.payload_hash is distinct from new.payload_hash
     or old.received_at is distinct from new.received_at then
    raise exception 'payment_event_identity_is_immutable' using errcode = '55000';
  end if;
  return new;
end;
$$;

create trigger payment_events_protect_identity
before update or delete on public.payment_events
for each row execute function public.protect_payment_event_identity();

create table public.payment_refunds (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments(id) on delete restrict,
  provider text not null default 'razorpay' check (provider = 'razorpay'),
  provider_refund_id text not null unique check (char_length(provider_refund_id) between 6 and 100),
  provider_event_id text not null unique references public.payment_events(provider_event_id) on delete restrict,
  amount bigint not null check (amount > 0),
  cumulative_amount bigint not null check (cumulative_amount > 0 and cumulative_amount >= amount),
  applied_amount bigint not null check (applied_amount >= 0),
  currency text not null default 'INR' check (currency = 'INR'),
  status text not null default 'processed' check (status in ('processed', 'ignored', 'needs_attention')),
  payload_hash text not null check (char_length(payload_hash) between 16 and 256),
  created_at timestamptz not null default clock_timestamp(),
  processed_at timestamptz not null default clock_timestamp()
);

create index payment_refunds_payment_created_idx
  on public.payment_refunds (payment_id, created_at desc);

create table public.payment_refund_requests (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments(id) on delete restrict,
  request_reference text not null default (
    'RFR-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 20))
  ) unique,
  provider_refund_id text unique check (
    provider_refund_id is null or char_length(provider_refund_id) between 6 and 100
  ),
  requested_amount bigint not null check (requested_amount > 0),
  cumulative_target bigint not null check (
    cumulative_target > 0 and cumulative_target >= requested_amount
  ),
  currency text not null default 'INR' check (currency = 'INR'),
  status text not null default 'claimed' check (
    status in ('claimed', 'pending', 'ambiguous', 'processed', 'failed')
  ),
  reason text check (reason is null or char_length(reason) <= 2000),
  provider_status text check (
    provider_status is null or provider_status in ('created', 'pending', 'processed', 'failed')
  ),
  needs_attention boolean not null default false,
  attention_reason text check (
    attention_reason is null or char_length(attention_reason) <= 2000
  ),
  details jsonb not null default '{}'::jsonb check (
    jsonb_typeof(details) = 'object' and pg_column_size(details) <= 16384
  ),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  completed_at timestamptz
);

create unique index payment_refund_requests_one_active_idx
  on public.payment_refund_requests (payment_id)
  where status in ('claimed', 'pending', 'ambiguous');
create index payment_refund_requests_payment_created_idx
  on public.payment_refund_requests (payment_id, created_at desc);

create trigger payment_refund_requests_set_updated_at
before update on public.payment_refund_requests
for each row execute function public.set_marketplace_updated_at();

alter table public.payment_audit_log
  drop constraint if exists payment_audit_log_action_check,
  add constraint payment_audit_log_action_check check (
    action in ('APPROVE', 'REQUEST_REVIEW', 'REJECT', 'REFUND', 'AUTHORIZE', 'CAPTURE', 'FAIL', 'ATTENTION')
  );

alter table public.analytics_events
  drop constraint if exists analytics_events_event_name_check,
  add constraint analytics_events_event_name_check check (
    event_name in (
      'category_view',
      'product_detail_view',
      'outbound_product_click',
      'bid_initiated',
      'bid_started',
      'razorpay_checkout_opened',
      'payment_completed_client',
      'payment_submitted',
      'payment_approved',
      'payment_captured_server',
      'payment_failed',
      'payment_rejected',
      'payment_refunded',
      'rank_updated'
    )
  );

-- The old trigger was named for manual UPI but fired for every linked payment.
-- Replace its body and trigger with provider-aware synchronization so a full
-- Razorpay refund cannot be mislabelled as a manual bank return.
drop trigger if exists payments_sync_manual_upi_refund on public.payments;

create or replace function public.sync_manual_upi_refund()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_bid public.pending_bids%rowtype;
  v_admin_identity text := coalesce(
    nullif(current_setting('app.manual_refund_admin', true), ''),
    case when new.provider = 'manual_upi' then 'system:manual-refund' else 'system:' || new.provider end
  );
  v_reason text := coalesce(
    nullif(current_setting('app.manual_refund_reason', true), ''),
    'Captured ' || new.provider || ' payment was fully refunded.'
  );
begin
  if old.status = 'captured' and new.status = 'refunded' and new.pending_bid_id is not null then
    if new.refund_amount <> new.amount or new.refunded_at is null then
      update public.payments
      set refund_amount = amount,
          refunded_at = coalesce(refunded_at, clock_timestamp()),
          provider_status = 'refunded'
      where id = new.id;
    end if;

    select * into v_bid
    from public.pending_bids
    where id = new.pending_bid_id
    for update;

    if found and v_bid.status = 'APPROVED' then
      update public.pending_bids
      set status = 'REFUNDED',
          reviewed_at = clock_timestamp(),
          reviewed_by = v_admin_identity
      where id = v_bid.id;

      insert into public.payment_audit_log (
        pending_bid_id, payment_id, admin_identity, action, previous_status,
        new_status, amount, reason
      )
      values (
        v_bid.id, new.id, v_admin_identity, 'REFUND', v_bid.status,
        'REFUNDED', v_bid.amount, v_reason
      );

      if new.provider = 'manual_upi' then
        insert into public.analytics_events (event_name, listing_id, metadata)
        values (
          'payment_refunded', new.listing_id,
          jsonb_build_object('amount', new.amount, 'provider', new.provider, 'full', true)
        );
      end if;
    end if;
  end if;
  return new;
end;
$$;

create trigger payments_sync_linked_refund
after update of status on public.payments
for each row execute function public.sync_manual_upi_refund();

create function public.create_razorpay_payment_attempt(
  p_pending_bid_id uuid,
  p_min_opening_amount bigint default 10000,
  p_rank_increment bigint default 1000,
  p_max_amount bigint default 100000000,
  p_estimated_rank bigint default null,
  p_expires_at timestamptz default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_bid public.pending_bids%rowtype;
  v_listing public.listings%rowtype;
  v_payment public.payments%rowtype;
  v_amount bigint;
  v_minimum bigint;
  v_now timestamptz := clock_timestamp();
  v_expires_at timestamptz;
begin
  if p_min_opening_amount <= 0 or p_min_opening_amount % 100 <> 0
     or p_rank_increment <= 0 or p_rank_increment % 100 <> 0
     or p_max_amount <= 0 or p_max_amount % 100 <> 0
     or p_max_amount < greatest(p_min_opening_amount, p_rank_increment) then
    raise exception 'invalid_payment_limits' using errcode = '22023';
  end if;
  if p_estimated_rank is not null and p_estimated_rank <= 0 then
    raise exception 'invalid_estimated_rank' using errcode = '22023';
  end if;
  if p_expires_at is not null and p_expires_at <= v_now then
    raise exception 'invalid_payment_expiry' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('best_boli_payment_flow'));
  select bids.* into v_bid
  from public.pending_bids as bids
  where bids.id = p_pending_bid_id
  for update;
  if not found then
    raise exception 'pending_bid_not_found' using errcode = 'P0002';
  end if;
  if v_bid.payment_method <> 'razorpay' then
    raise exception 'razorpay_pending_bid_required' using errcode = '22023';
  end if;
  if v_bid.status not in ('CREATED', 'AWAITING_PAYMENT') then
    raise exception 'pending_bid_not_payable' using errcode = '55000';
  end if;
  if v_bid.expires_at is not null and v_bid.expires_at <= v_now then
    raise exception 'pending_bid_expired' using errcode = '55000';
  end if;
  if v_bid.listing_id is null then
    raise exception 'pending_bid_listing_required' using errcode = '23502';
  end if;

  select listings.* into v_listing
  from public.listings as listings
  where listings.id = v_bid.listing_id
  for update;
  if not found then
    raise exception 'listing_not_found' using errcode = 'P0002';
  end if;
  if v_listing.status <> 'active' or v_listing.moderation_status = 'rejected' then
    raise exception 'listing_not_payable' using errcode = '55000';
  end if;
  perform 1
  from public.categories as categories
  where categories.id = v_listing.category_id and categories.active
  for share;
  if not found then
    raise exception 'listing_category_inactive' using errcode = '55000';
  end if;
  if v_listing.subcategory_id is not null then
    perform 1
    from public.subcategories as subcategories
    where subcategories.id = v_listing.subcategory_id
      and subcategories.category_id = v_listing.category_id
      and subcategories.active
    for share;
    if not found then
      raise exception 'listing_subcategory_inactive' using errcode = '55000';
    end if;
  end if;

  select payments.* into v_payment
  from public.payments as payments
  where payments.pending_bid_id = v_bid.id
  for update;
  if found then
    if v_payment.provider <> 'razorpay' then
      raise exception 'pending_bid_payment_provider_conflict' using errcode = '55000';
    end if;
    return jsonb_build_object(
      'duplicate', true,
      'payment_id', v_payment.id,
      'pending_bid_id', v_bid.id,
      'listing_id', v_listing.id,
      'listing_type', v_listing.listing_type,
      'internal_reference', v_payment.internal_reference,
      'amount', v_payment.amount,
      'currency', v_payment.currency,
      'current_total', v_payment.current_total_snapshot,
      'target_total', v_payment.target_total,
      'estimated_rank', v_payment.estimated_rank,
      'status', v_payment.status,
      'provider_order_id', v_payment.provider_order_id,
      'expires_at', v_payment.expires_at,
      'needs_attention', v_payment.needs_attention,
      'attention_reason', v_payment.attention_reason
    );
  end if;

  if v_bid.target_total <= v_listing.all_time_total then
    raise exception 'target_total_no_longer_payable' using errcode = '55000';
  end if;
  v_amount := v_bid.target_total - v_listing.all_time_total;
  if v_amount <= 0 or v_amount % 100 <> 0 then
    raise exception 'invalid_authoritative_payment_amount' using errcode = '22023';
  end if;
  v_minimum := case
    when v_listing.all_time_total = 0 and not v_listing.legacy_migrated
      then p_min_opening_amount
    else p_rank_increment
  end;
  if v_amount < v_minimum then
    raise exception 'payment_below_minimum' using errcode = '22023';
  end if;
  if v_amount > p_max_amount then
    raise exception 'payment_above_maximum' using errcode = '22023';
  end if;

  v_expires_at := coalesce(p_expires_at, v_bid.expires_at, v_now + interval '30 minutes');
  update public.pending_bids
  set amount = v_amount,
      payment_method = 'razorpay',
      status = 'AWAITING_PAYMENT',
      expires_at = v_expires_at
  where id = v_bid.id;

  insert into public.payments (
    listing_id, provider, provider_order_id, provider_payment_id, currency,
    amount, target_total, status, payer_email, raw_metadata, pending_bid_id,
    internal_reference, current_total_snapshot, estimated_rank, updated_at,
    expires_at, provider_status
  )
  values (
    v_listing.id, 'razorpay', null, null, 'INR',
    v_amount, v_bid.target_total, 'pending', v_bid.payer_email,
    jsonb_build_object(
      'payment_method', 'razorpay',
      'payment_reference', v_bid.payment_reference,
      'ranking_credited', false,
      'requires_refund', false
    ),
    v_bid.id, v_bid.payment_reference, v_listing.all_time_total,
    p_estimated_rank, v_now, v_expires_at, 'created'
  )
  returning * into v_payment;

  return jsonb_build_object(
    'duplicate', false,
    'payment_id', v_payment.id,
    'pending_bid_id', v_bid.id,
    'listing_id', v_listing.id,
    'listing_type', v_listing.listing_type,
    'internal_reference', v_payment.internal_reference,
    'amount', v_payment.amount,
    'currency', v_payment.currency,
    'current_total', v_payment.current_total_snapshot,
    'target_total', v_payment.target_total,
    'estimated_rank', v_payment.estimated_rank,
    'status', v_payment.status,
    'provider_order_id', v_payment.provider_order_id,
    'expires_at', v_payment.expires_at,
    'needs_attention', false,
    'attention_reason', null
  );
end;
$$;

create function public.reconcile_razorpay_refund(
  p_payment_id uuid,
  p_provider_order_id text,
  p_provider_payment_id text,
  p_provider_refund_id text,
  p_refund_amount bigint,
  p_cumulative_refund_amount bigint,
  p_currency text,
  p_provider_event_id text,
  p_payload_hash text,
  p_request_reference text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_payment public.payments%rowtype;
  v_listing public.listings%rowtype;
  v_event public.payment_events%rowtype;
  v_existing_refund public.payment_refunds%rowtype;
  v_refund public.payment_refunds%rowtype;
  v_refund_request public.payment_refund_requests%rowtype;
  v_order_id text := btrim(coalesce(p_provider_order_id, ''));
  v_provider_payment_id text := btrim(coalesce(p_provider_payment_id, ''));
  v_provider_refund_id text := btrim(coalesce(p_provider_refund_id, ''));
  v_event_id text := btrim(coalesce(p_provider_event_id, ''));
  v_payload_hash text := btrim(coalesce(p_payload_hash, ''));
  v_currency text := upper(btrim(coalesce(p_currency, '')));
  v_request_reference text := nullif(btrim(coalesce(p_request_reference, '')), '');
  v_reason text;
  v_now timestamptz := clock_timestamp();
  v_previous_refund_amount bigint;
  v_new_refund_amount bigint;
  v_applied_amount bigint;
  v_new_total bigint;
  v_ranking_credited boolean;
  v_ranking_reversed boolean := false;
  v_fully_refunded boolean;
  v_current_date date := public.marketplace_business_date(v_now);
  v_capture_date date;
  v_daily_amount bigint;
  v_first_payment_at timestamptz;
begin
  if v_order_id !~ '^order_[A-Za-z0-9]+$' or char_length(v_order_id) > 100
     or v_provider_payment_id !~ '^pay_[A-Za-z0-9]+$' or char_length(v_provider_payment_id) > 100
     or v_provider_refund_id !~ '^rfnd_[A-Za-z0-9]+$' or char_length(v_provider_refund_id) > 100
     or char_length(v_event_id) not between 6 and 160
     or char_length(v_payload_hash) not between 16 and 256 then
    raise exception 'invalid_verified_refund_identity' using errcode = '22023';
  end if;
  if v_request_reference is not null
     and (char_length(v_request_reference) not between 6 and 100
       or v_request_reference !~ '^[A-Za-z0-9_-]+$') then
    raise exception 'invalid_refund_request_reference' using errcode = '22023';
  end if;
  if p_refund_amount <= 0
     or p_cumulative_refund_amount <= 0
     or p_cumulative_refund_amount < p_refund_amount then
    raise exception 'invalid_verified_refund_amount' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('razorpay-refund:' || v_provider_refund_id));
  perform pg_advisory_xact_lock(hashtext('best_boli_payment_flow'));
  perform pg_advisory_xact_lock(hashtext('razorpay-payment:' || v_provider_payment_id));

  select payments.* into v_payment
  from public.payments as payments
  where payments.id = p_payment_id
  for update;

  if not found then
    insert into public.payment_events (
      provider_event_id, provider, event_type, payload_hash, provider_order_id,
      provider_payment_id, received_at, processed_at, processing_status, error_message
    )
    values (
      v_event_id, 'razorpay', 'refund.processed', v_payload_hash, v_order_id,
      v_provider_payment_id, v_now, v_now, 'needs_attention', 'unknown_internal_payment'
    )
    on conflict (provider_event_id) do update
    set processing_status = 'needs_attention',
        processed_at = v_now,
        error_message = 'unknown_internal_payment';
    return jsonb_build_object(
      'duplicate', false,
      'payment_id', p_payment_id,
      'refund_id', v_provider_refund_id,
      'status', 'needs_attention',
      'needs_attention', true,
      'reason', 'unknown_internal_payment',
      'ranking_reversed', false
    );
  end if;

  select events.* into v_event
  from public.payment_events as events
  where events.provider_event_id = v_event_id
  for update;

  if found then
    if v_event.provider <> 'razorpay'
       or v_event.event_type is distinct from 'refund.processed'
       or v_event.payload_hash is distinct from v_payload_hash
       or v_event.provider_order_id is distinct from v_order_id
       or v_event.provider_payment_id is distinct from v_provider_payment_id
       or (v_event.payment_id is not null and v_event.payment_id <> v_payment.id) then
      update public.payment_events
      set processing_status = 'needs_attention',
          processed_at = v_now,
          error_message = 'provider_event_identity_conflict'
      where id = v_event.id;
      update public.payments
      set needs_attention = true,
          attention_reason = 'provider_event_identity_conflict'
      where id = v_payment.id;
      return jsonb_build_object(
        'duplicate', true,
        'payment_id', v_payment.id,
        'refund_id', v_provider_refund_id,
        'status', v_payment.status,
        'needs_attention', true,
        'reason', 'provider_event_identity_conflict',
        'ranking_reversed', false
      );
    end if;
    if v_event.processing_status in ('processed', 'duplicate', 'ignored') then
      return jsonb_build_object(
        'duplicate', true,
        'payment_id', v_payment.id,
        'refund_id', v_provider_refund_id,
        'refund_amount', p_refund_amount,
        'cumulative_refund_amount', v_payment.refund_amount,
        'fully_refunded', v_payment.status = 'refunded',
        'new_total', (select all_time_total from public.listings where id = v_payment.listing_id),
        'status', v_payment.status,
        'needs_attention', v_payment.needs_attention,
        'ranking_reversed', false
      );
    end if;
    if v_event.processing_status = 'needs_attention'
       and v_event.error_message is distinct from 'unknown_provider_order' then
      return jsonb_build_object(
        'duplicate', true,
        'payment_id', v_payment.id,
        'refund_id', v_provider_refund_id,
        'status', v_payment.status,
        'needs_attention', true,
        'reason', v_event.error_message,
        'ranking_reversed', false
      );
    end if;
    update public.payment_events
    set payment_id = v_payment.id,
        processing_status = 'received',
        processed_at = null,
        error_message = null
    where id = v_event.id
    returning * into v_event;
  else
    insert into public.payment_events (
      provider_event_id, provider, event_type, payload_hash, payment_id,
      provider_order_id, provider_payment_id, received_at, processed_at,
      processing_status, error_message
    )
    values (
      v_event_id, 'razorpay', 'refund.processed', v_payload_hash, v_payment.id,
      v_order_id, v_provider_payment_id, v_now, null, 'received', null
    )
    returning * into v_event;
  end if;

  select requests.* into v_refund_request
  from public.payment_refund_requests as requests
  where requests.provider_refund_id = v_provider_refund_id
  for update;

  if v_refund_request.id is null then
    select requests.* into v_refund_request
    from public.payment_refund_requests as requests
    where requests.payment_id = v_payment.id
      and requests.provider_refund_id is null
      and requests.status in ('claimed', 'pending', 'ambiguous')
      and requests.requested_amount = p_refund_amount
      and requests.cumulative_target = p_cumulative_refund_amount
      and requests.currency = v_currency
      and (v_request_reference is null or requests.request_reference = v_request_reference)
    order by requests.created_at
    limit 1
    for update;
  end if;

  if v_payment.provider <> 'razorpay' then
    v_reason := 'payment_provider_mismatch';
  elsif v_payment.provider_order_id is null or v_payment.provider_order_id <> v_order_id then
    v_reason := 'provider_order_mismatch';
  elsif v_payment.provider_payment_id is null or v_payment.provider_payment_id <> v_provider_payment_id then
    v_reason := 'provider_payment_mismatch';
  elsif v_currency <> 'INR' or v_currency is distinct from v_payment.currency then
    v_reason := 'refunded_currency_mismatch';
  elsif p_refund_amount > v_payment.amount
        or p_cumulative_refund_amount > v_payment.amount then
    v_reason := 'refund_exceeds_captured_amount';
  elsif v_payment.status not in ('captured', 'refunded') then
    v_reason := 'payment_not_refundable';
  elsif v_refund_request.id is not null
        and (
          v_refund_request.payment_id <> v_payment.id
          or v_refund_request.requested_amount <> p_refund_amount
          or v_refund_request.cumulative_target > p_cumulative_refund_amount
          or v_refund_request.currency <> v_currency
        ) then
    v_reason := 'provider_refund_request_amount_mismatch';
  end if;

  if v_reason is not null then
    update public.payment_events
    set processing_status = 'needs_attention',
        processed_at = v_now,
        error_message = v_reason
    where id = v_event.id;
    update public.payments
    set needs_attention = true,
        attention_reason = v_reason
    where id = v_payment.id;
    if v_refund_request.id is not null then
      update public.payment_refund_requests
      set status = 'ambiguous',
          needs_attention = true,
          attention_reason = v_reason
      where id = v_refund_request.id;
    end if;
    if v_payment.pending_bid_id is not null then
      insert into public.payment_audit_log (
        pending_bid_id, payment_id, admin_identity, action, previous_status,
        new_status, amount, reason
      )
      select bids.id, v_payment.id, 'system:razorpay', 'ATTENTION', bids.status,
             bids.status, v_payment.amount, v_reason
      from public.pending_bids as bids
      where bids.id = v_payment.pending_bid_id;
    end if;
    return jsonb_build_object(
      'duplicate', false,
      'payment_id', v_payment.id,
      'refund_id', v_provider_refund_id,
      'status', v_payment.status,
      'needs_attention', true,
      'reason', v_reason,
      'ranking_reversed', false
    );
  end if;

  if v_refund_request.id is not null and v_refund_request.provider_refund_id is null then
    update public.payment_refund_requests
    set provider_refund_id = v_provider_refund_id,
        provider_status = 'pending',
        status = 'pending',
        needs_attention = false,
        attention_reason = null,
        details = details || jsonb_build_object('provider_receipt', v_request_reference)
    where id = v_refund_request.id
    returning * into v_refund_request;
  end if;

  select refunds.* into v_existing_refund
  from public.payment_refunds as refunds
  where refunds.provider_refund_id = v_provider_refund_id
  for update;
  if found then
    if v_existing_refund.payment_id <> v_payment.id
       or v_existing_refund.amount <> p_refund_amount
       or v_existing_refund.cumulative_amount <> p_cumulative_refund_amount
       or v_existing_refund.currency <> v_currency then
      update public.payment_events
      set processing_status = 'needs_attention',
          processed_at = v_now,
          error_message = 'provider_refund_identity_conflict'
      where id = v_event.id;
      update public.payments
      set needs_attention = true,
          attention_reason = 'provider_refund_identity_conflict'
      where id = v_payment.id;
      return jsonb_build_object(
        'duplicate', true,
        'payment_id', v_payment.id,
        'refund_id', v_provider_refund_id,
        'status', v_payment.status,
        'needs_attention', true,
        'reason', 'provider_refund_identity_conflict',
        'ranking_reversed', false
      );
    end if;
    update public.payment_events
    set payment_id = v_payment.id,
        processing_status = 'duplicate',
        processed_at = v_now,
        error_message = null
    where id = v_event.id;
    update public.payment_refund_requests
    set status = 'processed',
        provider_status = 'processed',
        needs_attention = false,
        attention_reason = null,
        completed_at = coalesce(completed_at, v_now)
    where provider_refund_id = v_provider_refund_id;
    return jsonb_build_object(
      'duplicate', true,
      'payment_id', v_payment.id,
      'refund_id', v_provider_refund_id,
      'refund_amount', v_existing_refund.amount,
      'cumulative_refund_amount', v_payment.refund_amount,
      'fully_refunded', v_payment.status = 'refunded',
      'new_total', (select all_time_total from public.listings where id = v_payment.listing_id),
      'status', v_payment.status,
      'needs_attention', v_payment.needs_attention,
      'ranking_reversed', false
    );
  end if;

  v_previous_refund_amount := v_payment.refund_amount;
  v_new_refund_amount := greatest(v_previous_refund_amount, p_cumulative_refund_amount);
  v_applied_amount := v_new_refund_amount - v_previous_refund_amount;
  v_fully_refunded := v_new_refund_amount = v_payment.amount;
  v_ranking_credited := coalesce(v_payment.raw_metadata ->> 'ranking_credited', 'true') <> 'false';

  insert into public.payment_refunds (
    payment_id, provider, provider_refund_id, provider_event_id, amount,
    cumulative_amount, applied_amount, currency, status, payload_hash,
    created_at, processed_at
  )
  values (
    v_payment.id, 'razorpay', v_provider_refund_id, v_event_id,
    p_refund_amount, p_cumulative_refund_amount, v_applied_amount, v_currency,
    case when v_applied_amount > 0 then 'processed' else 'ignored' end,
    v_payload_hash, v_now, v_now
  )
  returning * into v_refund;

  v_new_total := (select all_time_total from public.listings where id = v_payment.listing_id);
  if v_applied_amount > 0 and v_ranking_credited then
    perform pg_advisory_xact_lock(hashtext('best_boli_rank'));
    select listings.* into v_listing
    from public.listings as listings
    where listings.id = v_payment.listing_id
    for update;
    v_new_total := greatest(v_listing.all_time_total - v_applied_amount, 0);
    update public.listings
    set all_time_total = v_new_total,
        rank_achieved_at = greatest(
          v_now,
          coalesce((select max(rank_achieved_at) + interval '1 microsecond' from public.listings), v_now)
        )
    where id = v_listing.id;
    v_ranking_reversed := true;
  end if;

  update public.payments
  set refund_amount = v_new_refund_amount,
      status = case when v_fully_refunded then 'refunded'::public.payment_status else 'captured'::public.payment_status end,
      provider_status = case when v_fully_refunded then 'refunded' else 'captured' end,
      refunded_at = case when v_fully_refunded then coalesce(refunded_at, v_now) else null end,
      needs_attention = (not v_ranking_credited and not v_fully_refunded),
      attention_reason = case
        when not v_ranking_credited and not v_fully_refunded then attention_reason
        else null
      end,
      raw_metadata = coalesce(raw_metadata, '{}'::jsonb) || jsonb_build_object(
        'cumulative_refund_amount', v_new_refund_amount,
        'last_refund_event_id', v_event_id,
        'requires_refund', not v_ranking_credited and not v_fully_refunded
      )
  where id = v_payment.id
  returning * into v_payment;

  if v_applied_amount > 0 and v_ranking_credited then
    v_capture_date := public.marketplace_business_date(v_payment.captured_at);
    if v_capture_date = v_current_date then
      select
        coalesce(sum(greatest(remaining.amount - remaining.refund_amount, 0)), 0),
        min(remaining.captured_at) filter (
          where greatest(remaining.amount - remaining.refund_amount, 0) > 0
        )
      into v_daily_amount, v_first_payment_at
      from public.payments as remaining
      where remaining.listing_id = v_payment.listing_id
        and remaining.status in ('captured', 'refunded')
        and coalesce(remaining.raw_metadata ->> 'ranking_credited', 'true') <> 'false'
        and public.marketplace_business_date(remaining.captured_at) = v_current_date;

      if v_daily_amount = 0 then
        delete from public.listing_daily_totals
        where listing_id = v_payment.listing_id and date_utc = v_current_date;
      else
        insert into public.listing_daily_totals (listing_id, date_utc, amount, first_payment_at)
        values (v_payment.listing_id, v_current_date, v_daily_amount, v_first_payment_at)
        on conflict (listing_id, date_utc) do update
        set amount = excluded.amount,
            first_payment_at = excluded.first_payment_at;
      end if;
    end if;
  end if;

  if v_applied_amount > 0 then
    insert into public.analytics_events (
      event_name, listing_id, category_id, subcategory_id, metadata, created_at
    )
    select 'payment_refunded', listings.id, listings.category_id, listings.subcategory_id,
           jsonb_build_object(
             'amount', v_applied_amount,
             'provider', 'razorpay',
             'full', v_fully_refunded,
             'cumulative_amount', v_new_refund_amount,
             'ranking_reversed', v_ranking_reversed
           ),
           v_now
    from public.listings as listings
    where listings.id = v_payment.listing_id;

    insert into public.moderation_logs (listing_id, admin_identity, action, reason, created_at)
    values (
      v_payment.listing_id, 'system:razorpay',
      case when v_fully_refunded then 'payment_refunded' else 'payment_partially_refunded' end,
      concat(
        'Reconciled Razorpay refund ', v_provider_refund_id, ' for payment ',
        v_payment.id::text, '; applied ', v_applied_amount::text, ' minor units.'
      ),
      v_now
    );

    if not v_fully_refunded and v_payment.pending_bid_id is not null then
      insert into public.payment_audit_log (
        pending_bid_id, payment_id, admin_identity, action, previous_status,
        new_status, amount, reason, created_at
      )
      select bids.id, v_payment.id, 'system:razorpay', 'REFUND', bids.status,
             bids.status, v_applied_amount,
             'Razorpay partial refund reconciled: ' || v_provider_refund_id,
             v_now
      from public.pending_bids as bids
      where bids.id = v_payment.pending_bid_id;
    end if;
  end if;

  update public.payment_events
  set payment_id = v_payment.id,
      processing_status = case when v_applied_amount > 0 then 'processed' else 'ignored' end,
      processed_at = v_now,
      error_message = null
  where id = v_event.id;

  update public.payment_refund_requests
  set status = 'processed',
      provider_status = 'processed',
      needs_attention = false,
      attention_reason = null,
      completed_at = coalesce(completed_at, v_now)
  where provider_refund_id = v_provider_refund_id;

  return jsonb_build_object(
    'duplicate', false,
    'payment_id', v_payment.id,
    'refund_id', v_provider_refund_id,
    'refund_amount', p_refund_amount,
    'cumulative_refund_amount', v_new_refund_amount,
    'fully_refunded', v_fully_refunded,
    'new_total', v_new_total,
    'status', v_payment.status,
    'needs_attention', v_payment.needs_attention,
    'ranking_reversed', v_ranking_reversed
  );
end;
$$;

create function public.reconcile_razorpay_failed_refund(
  p_payment_id uuid,
  p_provider_order_id text,
  p_provider_payment_id text,
  p_provider_refund_id text,
  p_refund_amount bigint,
  p_currency text,
  p_provider_event_id text,
  p_payload_hash text,
  p_request_reference text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_payment public.payments%rowtype;
  v_event public.payment_events%rowtype;
  v_request public.payment_refund_requests%rowtype;
  v_order_id text := btrim(coalesce(p_provider_order_id, ''));
  v_provider_payment_id text := btrim(coalesce(p_provider_payment_id, ''));
  v_provider_refund_id text := btrim(coalesce(p_provider_refund_id, ''));
  v_event_id text := btrim(coalesce(p_provider_event_id, ''));
  v_payload_hash text := btrim(coalesce(p_payload_hash, ''));
  v_currency text := upper(btrim(coalesce(p_currency, '')));
  v_request_reference text := nullif(btrim(coalesce(p_request_reference, '')), '');
  v_reason text;
  v_now timestamptz := clock_timestamp();
begin
  if v_order_id !~ '^order_[A-Za-z0-9]+$' or char_length(v_order_id) > 100
     or v_provider_payment_id !~ '^pay_[A-Za-z0-9]+$' or char_length(v_provider_payment_id) > 100
     or v_provider_refund_id !~ '^rfnd_[A-Za-z0-9]+$' or char_length(v_provider_refund_id) > 100
     or char_length(v_event_id) not between 6 and 160
     or char_length(v_payload_hash) not between 16 and 256
     or p_refund_amount <= 0 then
    raise exception 'invalid_verified_failed_refund' using errcode = '22023';
  end if;
  if v_request_reference is not null
     and (char_length(v_request_reference) not between 6 and 100
       or v_request_reference !~ '^[A-Za-z0-9_-]+$') then
    raise exception 'invalid_refund_request_reference' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('razorpay-refund:' || v_provider_refund_id));
  perform pg_advisory_xact_lock(hashtext('razorpay-payment:' || v_provider_payment_id));

  select payments.* into v_payment
  from public.payments as payments
  where payments.id = p_payment_id
  for update;
  if not found then
    raise exception 'payment_not_found' using errcode = 'P0002';
  end if;

  select events.* into v_event
  from public.payment_events as events
  where events.provider_event_id = v_event_id
  for update;
  if found then
    if v_event.provider <> 'razorpay'
       or v_event.event_type is distinct from 'refund.failed'
       or v_event.payload_hash is distinct from v_payload_hash
       or v_event.provider_order_id is distinct from v_order_id
       or v_event.provider_payment_id is distinct from v_provider_payment_id
       or (v_event.payment_id is not null and v_event.payment_id <> v_payment.id) then
      v_reason := 'provider_event_identity_conflict';
    elsif v_event.processing_status in ('processed', 'duplicate', 'ignored') then
      return jsonb_build_object(
        'duplicate', true,
        'payment_id', v_payment.id,
        'refund_id', v_provider_refund_id,
        'status', 'failed',
        'needs_attention', false
      );
    elsif v_event.processing_status = 'needs_attention' then
      return jsonb_build_object(
        'duplicate', true,
        'payment_id', v_payment.id,
        'refund_id', v_provider_refund_id,
        'status', 'needs_attention',
        'needs_attention', true,
        'reason', v_event.error_message
      );
    end if;
  else
    insert into public.payment_events (
      provider_event_id, provider, event_type, payload_hash, payment_id,
      provider_order_id, provider_payment_id, received_at, processing_status
    )
    values (
      v_event_id, 'razorpay', 'refund.failed', v_payload_hash, v_payment.id,
      v_order_id, v_provider_payment_id, v_now, 'received'
    )
    returning * into v_event;
  end if;

  select requests.* into v_request
  from public.payment_refund_requests as requests
  where requests.provider_refund_id = v_provider_refund_id
  for update;
  if v_request.id is null then
    select requests.* into v_request
    from public.payment_refund_requests as requests
    where requests.payment_id = v_payment.id
      and requests.provider_refund_id is null
      and requests.status in ('claimed', 'pending', 'ambiguous')
      and requests.requested_amount = p_refund_amount
      and requests.currency = v_currency
      and (v_request_reference is null or requests.request_reference = v_request_reference)
    order by requests.created_at
    limit 1
    for update;
  end if;

  if v_reason is null and v_payment.provider <> 'razorpay' then
    v_reason := 'payment_provider_mismatch';
  elsif v_reason is null and v_payment.provider_order_id is distinct from v_order_id then
    v_reason := 'provider_order_mismatch';
  elsif v_reason is null and v_payment.provider_payment_id is distinct from v_provider_payment_id then
    v_reason := 'provider_payment_mismatch';
  elsif v_reason is null and (v_currency <> 'INR' or v_currency is distinct from v_payment.currency) then
    v_reason := 'failed_refund_currency_mismatch';
  elsif v_reason is null and v_payment.status <> 'captured' then
    v_reason := 'failed_refund_payment_not_captured';
  elsif v_reason is null and v_request.id is null then
    v_reason := 'unmatched_failed_refund_request';
  elsif v_reason is null and (
    v_request.payment_id <> v_payment.id
    or v_request.requested_amount <> p_refund_amount
    or v_request.currency <> v_currency
    or v_request.status = 'processed'
  ) then
    v_reason := 'failed_refund_request_mismatch';
  end if;

  if v_reason is not null then
    update public.payment_events
    set payment_id = v_payment.id,
        processing_status = 'needs_attention',
        processed_at = v_now,
        error_message = v_reason
    where id = v_event.id;
    update public.payments
    set needs_attention = true,
        attention_reason = v_reason
    where id = v_payment.id;
    if v_request.id is not null and v_request.status <> 'processed' then
      update public.payment_refund_requests
      set status = 'ambiguous',
          needs_attention = true,
          attention_reason = v_reason
      where id = v_request.id;
    end if;
    return jsonb_build_object(
      'duplicate', false,
      'payment_id', v_payment.id,
      'refund_id', v_provider_refund_id,
      'status', 'needs_attention',
      'needs_attention', true,
      'reason', v_reason
    );
  end if;

  update public.payment_refund_requests
  set provider_refund_id = coalesce(provider_refund_id, v_provider_refund_id),
      status = 'failed',
      provider_status = 'failed',
      needs_attention = false,
      attention_reason = 'Razorpay reported that the refund failed.',
      details = details || jsonb_build_object('provider_receipt', v_request_reference),
      completed_at = coalesce(completed_at, v_now)
  where id = v_request.id
  returning * into v_request;

  update public.payment_events
  set payment_id = v_payment.id,
      processing_status = 'processed',
      processed_at = v_now,
      error_message = 'Razorpay reported that the refund failed.'
  where id = v_event.id;

  if v_payment.pending_bid_id is not null then
    insert into public.payment_audit_log (
      pending_bid_id, payment_id, admin_identity, action, previous_status,
      new_status, amount, reason, created_at
    )
    select bids.id, v_payment.id, 'system:razorpay', 'REFUND', bids.status,
           bids.status, p_refund_amount,
           'Razorpay refund failed: ' || v_provider_refund_id,
           v_now
    from public.pending_bids as bids
    where bids.id = v_payment.pending_bid_id;
  end if;

  return jsonb_build_object(
    'duplicate', false,
    'payment_id', v_payment.id,
    'refund_id', v_provider_refund_id,
    'request_id', v_request.id,
    'status', 'failed',
    'needs_attention', false
  );
end;
$$;

create function public.protect_payment_refund_ledger()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception 'payment_refunds_are_append_only' using errcode = '55000';
end;
$$;

create trigger payment_refunds_protect_ledger
before update or delete on public.payment_refunds
for each row execute function public.protect_payment_refund_ledger();

alter table public.payment_refunds enable row level security;

create function public.mark_razorpay_payment_attention(
  p_payment_id uuid,
  p_reason text,
  p_details jsonb default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_payment public.payments%rowtype;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_details jsonb := coalesce(p_details, '{}'::jsonb);
  v_duplicate boolean;
begin
  if v_reason !~ '^[a-z][a-z0-9_]{2,119}$' then
    raise exception 'invalid_payment_attention_reason' using errcode = '22023';
  end if;
  if jsonb_typeof(v_details) <> 'object' or pg_column_size(v_details) > 16384 then
    raise exception 'invalid_payment_attention_details' using errcode = '22023';
  end if;

  select payments.* into v_payment
  from public.payments as payments
  where payments.id = p_payment_id
  for update;
  if not found then
    raise exception 'payment_not_found' using errcode = 'P0002';
  end if;
  if v_payment.provider <> 'razorpay' then
    raise exception 'razorpay_payment_required' using errcode = '22023';
  end if;
  v_duplicate := v_payment.needs_attention
    and v_payment.attention_reason is not distinct from v_reason
    and coalesce(v_payment.raw_metadata -> 'payment_attention_details', '{}'::jsonb) = v_details;

  if not v_duplicate then
    update public.payments
    set needs_attention = true,
        attention_reason = v_reason,
        raw_metadata = coalesce(raw_metadata, '{}'::jsonb)
          || jsonb_build_object('payment_attention_details', v_details)
    where id = v_payment.id
    returning * into v_payment;

    if v_payment.pending_bid_id is not null then
      insert into public.payment_audit_log (
        pending_bid_id, payment_id, admin_identity, action, previous_status,
        new_status, amount, reason
      )
      select bids.id, v_payment.id, 'system:razorpay', 'ATTENTION', bids.status,
             bids.status, v_payment.amount, v_reason
      from public.pending_bids as bids
      where bids.id = v_payment.pending_bid_id;
    end if;
  end if;

  return jsonb_build_object(
    'duplicate', v_duplicate,
    'payment_id', v_payment.id,
    'pending_bid_id', v_payment.pending_bid_id,
    'provider_order_id', v_payment.provider_order_id,
    'status', v_payment.status,
    'needs_attention', true,
    'reason', v_reason
  );
end;
$$;

create function public.attach_razorpay_order(
  p_payment_id uuid,
  p_provider_order_id text,
  p_amount bigint,
  p_currency text,
  p_receipt text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_payment public.payments%rowtype;
  v_order_id text := btrim(coalesce(p_provider_order_id, ''));
  v_currency text := upper(btrim(coalesce(p_currency, '')));
  v_receipt text := btrim(coalesce(p_receipt, ''));
  v_reason text;
begin
  if v_order_id !~ '^order_[A-Za-z0-9]+$' or char_length(v_order_id) > 100 then
    raise exception 'invalid_razorpay_order_id' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('razorpay-order:' || v_order_id));
  select payments.* into v_payment
  from public.payments as payments
  where payments.id = p_payment_id
  for update;
  if not found then
    raise exception 'payment_not_found' using errcode = 'P0002';
  end if;

  if v_payment.provider <> 'razorpay' then
    v_reason := 'payment_provider_mismatch';
  elsif v_payment.status not in ('pending', 'failed') then
    v_reason := 'payment_not_order_attachable';
  elsif p_amount is distinct from v_payment.amount then
    v_reason := 'provider_order_amount_mismatch';
  elsif v_currency is distinct from v_payment.currency then
    v_reason := 'provider_order_currency_mismatch';
  elsif v_receipt is distinct from v_payment.internal_reference then
    v_reason := 'provider_order_receipt_mismatch';
  elsif v_payment.provider_order_id is not null and v_payment.provider_order_id <> v_order_id then
    v_reason := 'different_provider_order_already_attached';
  elsif exists (
    select 1 from public.payments as other_payment
    where other_payment.provider_order_id = v_order_id
      and other_payment.id <> v_payment.id
  ) then
    v_reason := 'provider_order_already_claimed';
  end if;

  if v_reason is not null then
    update public.payments
    set needs_attention = true,
        attention_reason = v_reason
    where id = v_payment.id;
    return jsonb_build_object(
      'duplicate', false,
      'attached', false,
      'payment_id', v_payment.id,
      'provider_order_id', v_payment.provider_order_id,
      'needs_attention', true,
      'reason', v_reason,
      'status', v_payment.status
    );
  end if;

  if v_payment.provider_order_id = v_order_id then
    return jsonb_build_object(
      'duplicate', true,
      'attached', true,
      'payment_id', v_payment.id,
      'provider_order_id', v_order_id,
      'internal_reference', v_payment.internal_reference,
      'amount', v_payment.amount,
      'currency', v_payment.currency,
      'status', v_payment.status,
      'needs_attention', v_payment.needs_attention
    );
  end if;

  update public.payments
  set provider_order_id = v_order_id,
      status = 'pending',
      provider_status = 'created',
      failure_reason = null,
      needs_attention = false,
      attention_reason = null,
      raw_metadata = coalesce(raw_metadata, '{}'::jsonb) || jsonb_build_object(
        'razorpay_receipt', v_receipt
      )
  where id = v_payment.id
  returning * into v_payment;

  return jsonb_build_object(
    'duplicate', false,
    'attached', true,
    'payment_id', v_payment.id,
    'provider_order_id', v_payment.provider_order_id,
    'internal_reference', v_payment.internal_reference,
    'amount', v_payment.amount,
    'currency', v_payment.currency,
    'status', v_payment.status,
    'needs_attention', false
  );
end;
$$;

create function public.record_razorpay_payment_event(
  p_provider_event_id text,
  p_event_type text,
  p_payload_hash text,
  p_provider_order_id text default null,
  p_provider_payment_id text default null,
  p_amount bigint default null,
  p_currency text default null,
  p_provider_status text default null,
  p_error_message text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_event public.payment_events%rowtype;
  v_payment public.payments%rowtype;
  v_event_id text := btrim(coalesce(p_provider_event_id, ''));
  v_event_type text := btrim(coalesce(p_event_type, ''));
  v_payload_hash text := btrim(coalesce(p_payload_hash, ''));
  v_order_id text := nullif(btrim(p_provider_order_id), '');
  v_provider_payment_id text := nullif(btrim(p_provider_payment_id), '');
  v_currency text := nullif(upper(btrim(p_currency)), '');
  v_provider_status text := nullif(lower(btrim(p_provider_status)), '');
  v_error text := nullif(left(btrim(p_error_message), 2000), '');
  v_reason text;
  v_processing_status text := 'received';
  v_duplicate boolean := false;
begin
  if char_length(v_event_id) not between 6 and 160
     or char_length(v_event_type) not between 3 and 120
     or char_length(v_payload_hash) not between 16 and 256 then
    raise exception 'invalid_razorpay_event_identity' using errcode = '22023';
  end if;
  if v_order_id is not null and char_length(v_order_id) > 100 then
    raise exception 'invalid_razorpay_order_id' using errcode = '22023';
  end if;
  if v_provider_payment_id is not null and char_length(v_provider_payment_id) > 100 then
    raise exception 'invalid_razorpay_payment_id' using errcode = '22023';
  end if;
  if v_provider_status is not null and v_provider_status not in (
    'created', 'attempted', 'authorized', 'captured', 'failed', 'refunded',
    'signature_verified', 'needs_attention'
  ) then
    raise exception 'invalid_razorpay_provider_status' using errcode = '22023';
  end if;

  if v_order_id is not null then
    select payments.* into v_payment
    from public.payments as payments
    where payments.provider_order_id = v_order_id
    for update;
  end if;

  insert into public.payment_events (
    provider_event_id, provider, event_type, payload_hash, payment_id,
    provider_order_id, provider_payment_id, received_at, processed_at,
    processing_status, error_message
  )
  values (
    v_event_id, 'razorpay', v_event_type, v_payload_hash,
    case when v_payment.id is null then null else v_payment.id end,
    v_order_id, v_provider_payment_id, clock_timestamp(), null,
    'received', null
  )
  on conflict (provider_event_id) do nothing
  returning * into v_event;

  if v_event.id is null then
    select events.* into v_event
    from public.payment_events as events
    where events.provider_event_id = v_event_id
    for update;
    v_duplicate := true;
    if v_event.provider <> 'razorpay'
       or v_event.event_type is distinct from v_event_type
       or v_event.payload_hash is distinct from v_payload_hash
       or v_event.provider_order_id is distinct from v_order_id
       or v_event.provider_payment_id is distinct from v_provider_payment_id then
      update public.payment_events
      set processing_status = 'needs_attention',
          processed_at = clock_timestamp(),
          error_message = 'provider_event_identity_conflict'
      where id = v_event.id
      returning * into v_event;
      if v_payment.id is not null then
        update public.payments
        set needs_attention = true,
            attention_reason = 'provider_event_identity_conflict'
        where id = v_payment.id;
      end if;
      return jsonb_build_object(
        'duplicate', true,
        'payment_id', case when v_payment.id is null then null else v_payment.id end,
        'processing_status', 'needs_attention',
        'needs_attention', true,
        'reason', 'provider_event_identity_conflict',
        'status', case when v_payment.id is null then null else v_payment.status end
      );
    end if;

    return jsonb_build_object(
      'duplicate', true,
      'payment_id', coalesce(v_event.payment_id, v_payment.id),
      'processing_status', v_event.processing_status,
      'needs_attention', v_event.processing_status = 'needs_attention',
      'reason', v_event.error_message,
      'status', case when v_payment.id is null then null else v_payment.status end
    );
  end if;

  if v_payment.id is null then
    v_reason := 'unknown_provider_order';
  elsif v_payment.provider <> 'razorpay' then
    v_reason := 'payment_provider_mismatch';
  elsif p_amount is not null
        and v_event_type not in ('refund.processed', 'refund.failed')
        and p_amount is distinct from v_payment.amount then
    v_reason := 'provider_event_amount_mismatch';
  elsif v_currency is not null and v_currency is distinct from v_payment.currency then
    v_reason := 'provider_event_currency_mismatch';
  end if;

  if v_reason is not null then
    update public.payment_events
    set processing_status = 'needs_attention',
        processed_at = clock_timestamp(),
        error_message = v_reason
    where id = v_event.id;
    if v_payment.id is not null then
      update public.payments
      set needs_attention = true,
          attention_reason = v_reason
      where id = v_payment.id;
      if v_payment.pending_bid_id is not null then
        insert into public.payment_audit_log (
          pending_bid_id, payment_id, admin_identity, action, previous_status,
          new_status, amount, reason
        )
        values (
          v_payment.pending_bid_id, v_payment.id, 'system:razorpay', 'ATTENTION',
          (select status from public.pending_bids where id = v_payment.pending_bid_id),
          (select status from public.pending_bids where id = v_payment.pending_bid_id),
          v_payment.amount, v_reason
        );
      end if;
    end if;
    return jsonb_build_object(
      'duplicate', false,
      'payment_id', case when v_payment.id is null then null else v_payment.id end,
      'processing_status', 'needs_attention',
      'needs_attention', true,
      'reason', v_reason,
      'status', case when v_payment.id is null then null else v_payment.status end
    );
  end if;

  if v_provider_status = 'needs_attention' then
    v_reason := coalesce(v_error, 'provider_reported_needs_attention');
    update public.payment_events
    set processing_status = 'needs_attention',
        processed_at = clock_timestamp(),
        error_message = v_reason
    where id = v_event.id;
    update public.payments
    set needs_attention = true,
        attention_reason = v_reason
    where id = v_payment.id;
    if v_payment.pending_bid_id is not null then
      insert into public.payment_audit_log (
        pending_bid_id, payment_id, admin_identity, action, previous_status,
        new_status, amount, reason
      )
      select bids.id, v_payment.id, 'system:razorpay', 'ATTENTION', bids.status,
             bids.status, v_payment.amount, v_reason
      from public.pending_bids as bids
      where bids.id = v_payment.pending_bid_id;
    end if;
    return jsonb_build_object(
      'duplicate', false,
      'payment_id', v_payment.id,
      'processing_status', 'needs_attention',
      'needs_attention', true,
      'reason', v_reason,
      'status', v_payment.status
    );
  end if;

  -- Captures and refunds are durably recorded first, then promoted by the
  -- authoritative fulfillment/reconciliation RPC after provider refetch.
  if v_event_type in ('payment.captured', 'order.paid', 'checkout.verified', 'reconciliation.captured', 'refund.processed', 'refund.failed')
     or v_provider_status in ('captured', 'refunded', 'signature_verified') then
    return jsonb_build_object(
      'duplicate', false,
      'payment_id', v_payment.id,
      'processing_status', 'received',
      'needs_attention', false,
      'status', v_payment.status
    );
  end if;

  if v_provider_status = 'authorized' or v_event_type = 'payment.authorized' then
    if v_payment.status in ('captured', 'refunded') then
      v_processing_status := 'ignored';
    else
      update public.payments
      set status = 'pending',
          provider_status = 'authorized',
          authorized_at = coalesce(authorized_at, clock_timestamp()),
          failure_reason = null
      where id = v_payment.id;
      if v_payment.pending_bid_id is not null then
        insert into public.payment_audit_log (
          pending_bid_id, payment_id, admin_identity, action, previous_status,
          new_status, amount, reason
        )
        select bids.id, v_payment.id, 'system:razorpay', 'AUTHORIZE', bids.status,
               bids.status, v_payment.amount, 'Razorpay reported an authorized payment; ranking remains unchanged.'
        from public.pending_bids as bids
        where bids.id = v_payment.pending_bid_id;
      end if;
      v_processing_status := 'processed';
    end if;
  elsif v_provider_status = 'failed' or v_event_type = 'payment.failed' then
    if v_payment.status in ('captured', 'refunded') then
      v_processing_status := 'ignored';
    else
      update public.payments
      set status = 'pending',
          provider_status = 'failed',
          failure_reason = coalesce(v_error, 'Razorpay reported a failed payment attempt.')
      where id = v_payment.id;
      if v_payment.pending_bid_id is not null then
        insert into public.payment_audit_log (
          pending_bid_id, payment_id, admin_identity, action, previous_status,
          new_status, amount, reason
        )
        select bids.id, v_payment.id, 'system:razorpay', 'FAIL', bids.status,
               bids.status, v_payment.amount, coalesce(v_error, 'Razorpay reported a failed payment attempt.')
        from public.pending_bids as bids
        where bids.id = v_payment.pending_bid_id;
      end if;
      insert into public.analytics_events (event_name, listing_id, metadata)
      values (
        'payment_failed', v_payment.listing_id,
        jsonb_build_object('amount', v_payment.amount, 'provider', 'razorpay')
      );
      v_processing_status := 'processed';
    end if;
  elsif v_provider_status in ('created', 'attempted') then
    if v_payment.status in ('captured', 'refunded') then
      v_processing_status := 'ignored';
    else
      update public.payments
      set status = 'pending',
          provider_status = v_provider_status
      where id = v_payment.id;
      v_processing_status := 'processed';
    end if;
  else
    v_processing_status := 'ignored';
  end if;

  update public.payment_events
  set processing_status = v_processing_status,
      processed_at = clock_timestamp(),
      error_message = v_error
  where id = v_event.id;

  select payments.* into v_payment
  from public.payments as payments
  where payments.id = v_payment.id;

  return jsonb_build_object(
    'duplicate', v_duplicate,
    'payment_id', v_payment.id,
    'processing_status', v_processing_status,
    'needs_attention', v_payment.needs_attention,
    'reason', v_error,
    'status', v_payment.status
  );
end;
$$;

create function public.fulfill_razorpay_captured_payment(
  p_payment_id uuid,
  p_provider_order_id text,
  p_provider_payment_id text,
  p_amount bigint,
  p_currency text,
  p_provider_event_id text,
  p_event_type text,
  p_payload_hash text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_payment public.payments%rowtype;
  v_listing public.listings%rowtype;
  v_bid public.pending_bids%rowtype;
  v_event public.payment_events%rowtype;
  v_submission_status public.listing_submission_status;
  v_bid_result_status public.pending_bid_status;
  v_order_id text := btrim(coalesce(p_provider_order_id, ''));
  v_provider_payment_id text := btrim(coalesce(p_provider_payment_id, ''));
  v_event_id text := btrim(coalesce(p_provider_event_id, ''));
  v_event_type text := btrim(coalesce(p_event_type, ''));
  v_payload_hash text := btrim(coalesce(p_payload_hash, ''));
  v_currency text := upper(btrim(coalesce(p_currency, '')));
  v_reason text;
  v_credit_ranking boolean := true;
  v_new_total bigint;
  v_rank bigint;
  v_category_rank bigint;
  v_visible boolean := false;
  v_now timestamptz := clock_timestamp();
  v_business_date date := public.marketplace_business_date(v_now);
begin
  if v_order_id !~ '^order_[A-Za-z0-9]+$' or char_length(v_order_id) > 100
     or v_provider_payment_id !~ '^pay_[A-Za-z0-9]+$' or char_length(v_provider_payment_id) > 100
     or char_length(v_event_id) not between 6 and 160
     or char_length(v_payload_hash) not between 16 and 256
     or v_event_type not in ('payment.captured', 'order.paid', 'checkout.verified', 'reconciliation.captured') then
    raise exception 'invalid_verified_capture_identity' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('best_boli_payment_flow'));
  perform pg_advisory_xact_lock(hashtext('razorpay-payment:' || v_provider_payment_id));
  select payments.* into v_payment
  from public.payments as payments
  where payments.id = p_payment_id
  for update;

  if not found then
    insert into public.payment_events (
      provider_event_id, provider, event_type, payload_hash, provider_order_id,
      provider_payment_id, received_at, processed_at, processing_status, error_message
    )
    values (
      v_event_id, 'razorpay', v_event_type, v_payload_hash, v_order_id,
      v_provider_payment_id, v_now, v_now, 'needs_attention', 'unknown_internal_payment'
    )
    on conflict (provider_event_id) do update
    set processing_status = 'needs_attention',
        processed_at = v_now,
        error_message = 'unknown_internal_payment';
    return jsonb_build_object(
      'duplicate', false,
      'payment_id', p_payment_id,
      'status', 'needs_attention',
      'needs_attention', true,
      'reason', 'unknown_internal_payment',
      'ranking_credited', false,
      'requires_refund', true
    );
  end if;

  select events.* into v_event
  from public.payment_events as events
  where events.provider_event_id = v_event_id
  for update;

  if found then
    if v_event.provider <> 'razorpay'
       or v_event.event_type is distinct from v_event_type
       or v_event.payload_hash is distinct from v_payload_hash
       or v_event.provider_order_id is distinct from v_order_id
       or v_event.provider_payment_id is distinct from v_provider_payment_id
       or (v_event.payment_id is not null and v_event.payment_id <> v_payment.id) then
      update public.payment_events
      set processing_status = 'needs_attention',
          processed_at = v_now,
          error_message = 'provider_event_identity_conflict'
      where id = v_event.id;
      update public.payments
      set needs_attention = true,
          attention_reason = 'provider_event_identity_conflict'
      where id = v_payment.id;
      return jsonb_build_object(
        'duplicate', true,
        'payment_id', v_payment.id,
        'status', v_payment.status,
        'needs_attention', true,
        'reason', 'provider_event_identity_conflict',
        'ranking_credited', false,
        'requires_refund', v_payment.status = 'captured'
      );
    end if;
    if v_event.processing_status in ('processed', 'duplicate') then
      return jsonb_build_object(
        'duplicate', true,
        'payment_id', v_payment.id,
        'pending_bid_id', v_payment.pending_bid_id,
        'listing_id', v_payment.listing_id,
        'new_total', (select all_time_total from public.listings where id = v_payment.listing_id),
        'status', v_payment.status,
        'needs_attention', v_payment.needs_attention,
        'ranking_credited', coalesce(v_payment.raw_metadata ->> 'ranking_credited', 'true') <> 'false',
        'requires_refund', coalesce(v_payment.raw_metadata ->> 'requires_refund', 'false') = 'true'
      );
    end if;
    if v_event.processing_status = 'needs_attention'
       and v_event.error_message is distinct from 'unknown_provider_order' then
      return jsonb_build_object(
        'duplicate', true,
        'payment_id', v_payment.id,
        'status', v_payment.status,
        'needs_attention', true,
        'reason', v_event.error_message,
        'ranking_credited', false,
        'requires_refund', v_payment.status = 'captured'
      );
    end if;
    update public.payment_events
    set payment_id = v_payment.id,
        processing_status = 'received',
        processed_at = null,
        error_message = null
    where id = v_event.id
    returning * into v_event;
  else
    insert into public.payment_events (
      provider_event_id, provider, event_type, payload_hash, payment_id,
      provider_order_id, provider_payment_id, received_at, processed_at,
      processing_status, error_message
    )
    values (
      v_event_id, 'razorpay', v_event_type, v_payload_hash, v_payment.id,
      v_order_id, v_provider_payment_id, v_now, null, 'received', null
    )
    returning * into v_event;
  end if;

  if v_payment.provider <> 'razorpay' then
    v_reason := 'payment_provider_mismatch';
  elsif v_payment.provider_order_id is null or v_payment.provider_order_id <> v_order_id then
    v_reason := 'provider_order_mismatch';
  elsif p_amount is distinct from v_payment.amount then
    v_reason := 'captured_amount_mismatch';
  elsif v_currency <> 'INR' or v_currency is distinct from v_payment.currency then
    v_reason := 'captured_currency_mismatch';
  elsif v_payment.provider_payment_id is not null
        and v_payment.provider_payment_id <> v_provider_payment_id then
    v_reason := 'different_provider_payment_already_attached';
  elsif exists (
    select 1
    from public.payments as other_payment
    where other_payment.provider_payment_id = v_provider_payment_id
      and other_payment.id <> v_payment.id
  ) then
    v_reason := 'provider_payment_already_fulfilled';
  elsif v_payment.status not in ('pending', 'failed', 'captured', 'refunded') then
    v_reason := 'payment_not_capturable';
  end if;

  if v_reason is not null then
    update public.payment_events
    set processing_status = 'needs_attention',
        processed_at = v_now,
        error_message = v_reason
    where id = v_event.id;
    update public.payments
    set needs_attention = true,
        attention_reason = v_reason
    where id = v_payment.id;
    if v_payment.pending_bid_id is not null then
      insert into public.payment_audit_log (
        pending_bid_id, payment_id, admin_identity, action, previous_status,
        new_status, amount, reason
      )
      select bids.id, v_payment.id, 'system:razorpay', 'ATTENTION', bids.status,
             bids.status, v_payment.amount, v_reason
      from public.pending_bids as bids
      where bids.id = v_payment.pending_bid_id;
    end if;
    return jsonb_build_object(
      'duplicate', false,
      'payment_id', v_payment.id,
      'pending_bid_id', v_payment.pending_bid_id,
      'listing_id', v_payment.listing_id,
      'status', v_payment.status,
      'needs_attention', true,
      'reason', v_reason,
      'ranking_credited', false,
      'requires_refund', v_payment.status = 'captured'
    );
  end if;

  if v_payment.status in ('captured', 'refunded') then
    update public.payment_events
    set processing_status = 'duplicate',
        processed_at = v_now,
        error_message = null
    where id = v_event.id;
    return jsonb_build_object(
      'duplicate', true,
      'payment_id', v_payment.id,
      'pending_bid_id', v_payment.pending_bid_id,
      'listing_id', v_payment.listing_id,
      'new_total', (select all_time_total from public.listings where id = v_payment.listing_id),
      'status', v_payment.status,
      'needs_attention', v_payment.needs_attention,
      'ranking_credited', coalesce(v_payment.raw_metadata ->> 'ranking_credited', 'true') <> 'false',
      'requires_refund', coalesce(v_payment.raw_metadata ->> 'requires_refund', 'false') = 'true'
    );
  end if;

  perform pg_advisory_xact_lock(hashtext('best_boli_rank'));
  select listings.* into v_listing
  from public.listings as listings
  where listings.id = v_payment.listing_id
  for update;
  if not found then
    v_credit_ranking := false;
    v_reason := 'listing_not_found';
  elsif v_listing.status <> 'active' then
    v_credit_ranking := false;
    v_reason := 'listing_inactive';
  elsif v_listing.moderation_status = 'rejected' then
    v_credit_ranking := false;
    v_reason := 'listing_rejected';
  end if;

  if v_payment.pending_bid_id is not null then
    select bids.* into v_bid
    from public.pending_bids as bids
    where bids.id = v_payment.pending_bid_id
    for update;
    if not found then
      v_credit_ranking := false;
      v_reason := 'pending_bid_not_found';
    elsif v_bid.payment_method <> 'razorpay' then
      v_credit_ranking := false;
      v_reason := 'pending_bid_provider_mismatch';
    elsif v_bid.amount <> v_payment.amount or v_bid.target_total <> v_payment.target_total then
      v_credit_ranking := false;
      v_reason := 'pending_bid_amount_mismatch';
    elsif v_bid.status in ('REJECTED', 'EXPIRED', 'REFUNDED') then
      v_credit_ranking := false;
      v_reason := 'pending_bid_not_payable';
    end if;

    if v_bid.id is not null then
      select submissions.status into v_submission_status
      from public.listing_submissions as submissions
      where submissions.id = v_bid.submission_id
      for update;
      if not found or v_submission_status = 'rejected' then
        v_credit_ranking := false;
        v_reason := 'submission_rejected';
      end if;
    end if;
  end if;

  if v_credit_ranking then
    perform 1
    from public.categories as categories
    where categories.id = v_listing.category_id and categories.active
    for share;
    if not found then
      v_credit_ranking := false;
      v_reason := 'listing_category_inactive';
    end if;
  end if;
  if v_credit_ranking and v_listing.subcategory_id is not null then
    perform 1
    from public.subcategories as subcategories
    where subcategories.id = v_listing.subcategory_id
      and subcategories.category_id = v_listing.category_id
      and subcategories.active
    for share;
    if not found then
      v_credit_ranking := false;
      v_reason := 'listing_subcategory_inactive';
    end if;
  end if;
  if v_credit_ranking
     and v_listing.listing_type = 'brand'
     and v_listing.brand_id is not null
     and exists (
       select 1
       from public.listings as existing_brand_listing
       where existing_brand_listing.brand_id = v_listing.brand_id
         and existing_brand_listing.listing_type = 'brand'
         and existing_brand_listing.all_time_total > 0
         and existing_brand_listing.id <> v_listing.id
     ) then
    v_credit_ranking := false;
    v_reason := 'brand_listing_already_ranked';
  end if;

  update public.payments
  set status = 'captured',
      provider_payment_id = v_provider_payment_id,
      provider_status = 'captured',
      captured_at = v_now,
      failure_reason = null,
      needs_attention = not v_credit_ranking,
      attention_reason = case when v_credit_ranking then null else v_reason end,
      raw_metadata = coalesce(raw_metadata, '{}'::jsonb) || jsonb_build_object(
        'ranking_credited', v_credit_ranking,
        'requires_refund', not v_credit_ranking,
        'capture_ineligible_reason', v_reason,
        'capture_event_type', v_event_type
      )
  where id = v_payment.id
  returning * into v_payment;

  v_new_total := v_listing.all_time_total;
  if v_credit_ranking then
    v_new_total := v_listing.all_time_total + v_payment.amount;
    update public.listings
    set all_time_total = v_new_total,
        last_bid_at = v_now,
        rank_achieved_at = greatest(
          v_now,
          coalesce((select max(rank_achieved_at) + interval '1 microsecond' from public.listings), v_now)
        )
    where id = v_listing.id;

    insert into public.listing_daily_totals (listing_id, date_utc, amount, first_payment_at)
    values (v_listing.id, v_business_date, v_payment.amount, v_now)
    on conflict (listing_id, date_utc) do update
    set amount = public.listing_daily_totals.amount + excluded.amount,
        first_payment_at = least(public.listing_daily_totals.first_payment_at, excluded.first_payment_at);

    select count(*) + 1 into v_rank
    from public.listings as ranked_listing
    join public.categories as ranked_category
      on ranked_category.id = ranked_listing.category_id and ranked_category.active
    left join public.subcategories as ranked_subcategory
      on ranked_subcategory.id = ranked_listing.subcategory_id and ranked_subcategory.active
    where ranked_listing.status = 'active'
      and ranked_listing.moderation_status = 'approved'
      and (ranked_listing.subcategory_id is null or ranked_subcategory.id is not null)
      and (
        ranked_listing.all_time_total > v_new_total
        or (
          ranked_listing.all_time_total = v_new_total
          and ranked_listing.rank_achieved_at < (
            select listing_rank.rank_achieved_at
            from public.listings as listing_rank
            where listing_rank.id = v_listing.id
          )
        )
      );

    insert into public.activity (listing_id, payment_id, amount_added, new_total, rank_snapshot, created_at)
    values (v_listing.id, v_payment.id, v_payment.amount, v_new_total, v_rank, v_now);
  else
    insert into public.moderation_logs (listing_id, admin_identity, action, reason)
    values (
      v_listing.id, 'system:razorpay', 'payment_capture_requires_refund',
      concat('Captured Razorpay payment ', v_payment.id::text, ' was not ranked: ', v_reason)
    );
  end if;

  if v_bid.id is not null then
    v_bid_result_status := case
      when v_credit_ranking then 'APPROVED'::public.pending_bid_status
      when v_bid.status in ('REJECTED', 'EXPIRED', 'REFUNDED') then v_bid.status
      else 'UNDER_REVIEW'::public.pending_bid_status
    end;
    update public.pending_bids
    set status = v_bid_result_status,
        approved_payment_id = case
          when v_bid_result_status = 'APPROVED' then v_payment.id
          when v_bid_result_status = 'REFUNDED' then v_bid.approved_payment_id
          else null
        end,
        reviewed_at = case
          when v_bid.status in ('REJECTED', 'EXPIRED', 'REFUNDED') then v_bid.reviewed_at
          else v_now
        end,
        reviewed_by = case
          when v_bid.status in ('REJECTED', 'EXPIRED', 'REFUNDED') then v_bid.reviewed_by
          else 'system:razorpay'
        end,
        rejection_reason = case
          when v_credit_ranking then null
          when v_bid.status in ('REJECTED', 'EXPIRED', 'REFUNDED') then v_bid.rejection_reason
          else v_reason
        end
    where id = v_bid.id;

    if v_credit_ranking then
      update public.listing_submissions
      set status = case
            when v_submission_status = 'rejected' then v_submission_status
            when v_listing.moderation_status = 'approved' then 'approved'::public.listing_submission_status
            else 'submitted'::public.listing_submission_status
          end,
          reviewed_at = case
            when v_submission_status <> 'rejected' and v_listing.moderation_status = 'approved' then v_now
            else reviewed_at
          end,
          reviewed_by = case
            when v_submission_status <> 'rejected' and v_listing.moderation_status = 'approved' then 'system:razorpay'
            else reviewed_by
          end
      where id = v_bid.submission_id;
    end if;

    insert into public.payment_audit_log (
      pending_bid_id, payment_id, admin_identity, action, previous_status,
      new_status, amount, reason, created_at
    )
    values (
      v_bid.id, v_payment.id, 'system:razorpay', 'CAPTURE', v_bid.status,
      v_bid_result_status, v_payment.amount,
      case
        when v_credit_ranking then 'Razorpay capture verified automatically.'
        else 'Razorpay capture verified but ranking was withheld: ' || v_reason
      end,
      v_now
    );
  end if;

  insert into public.analytics_events (
    event_name, listing_id, category_id, subcategory_id, metadata, created_at
  )
  values (
    'payment_captured_server', v_listing.id, v_listing.category_id, v_listing.subcategory_id,
    jsonb_build_object(
      'amount', v_payment.amount,
      'provider', 'razorpay',
      'ranking_credited', v_credit_ranking,
      'requires_refund', not v_credit_ranking
    ),
    v_now
  );
  if v_credit_ranking then
    insert into public.analytics_events (
      event_name, listing_id, category_id, subcategory_id, metadata, created_at
    )
    values (
      'rank_updated', v_listing.id, v_listing.category_id, v_listing.subcategory_id,
      jsonb_build_object('amount', v_payment.amount, 'new_total', v_new_total, 'provider', 'razorpay'),
      v_now
    );
  end if;

  update public.payment_events
  set payment_id = v_payment.id,
      processing_status = 'processed',
      processed_at = v_now,
      error_message = null
  where id = v_event.id;

  v_visible := v_credit_ranking
    and v_listing.status = 'active'
    and v_listing.moderation_status = 'approved';
  if v_visible then
    select stats.overall_rank, stats.category_rank
    into v_rank, v_category_rank
    from public.get_listing_stats(v_listing.id) as stats;
  end if;

  return jsonb_build_object(
    'duplicate', false,
    'payment_id', v_payment.id,
    'pending_bid_id', v_payment.pending_bid_id,
    'listing_id', v_listing.id,
    'new_total', v_new_total,
    'rank', case when v_visible then v_rank else null end,
    'category_rank', case when v_visible then v_category_rank else null end,
    'visible', v_visible,
    'ranking_credited', v_credit_ranking,
    'requires_refund', not v_credit_ranking,
    'reason', v_reason,
    'needs_attention', not v_credit_ranking,
    'status', v_payment.status
  );
end;
$$;

create function public.claim_razorpay_refund_request(
  p_payment_id uuid,
  p_requested_amount bigint default null,
  p_reason text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_payment public.payments%rowtype;
  v_request public.payment_refund_requests%rowtype;
  v_amount bigint;
  v_remaining bigint;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if v_reason is not null and char_length(v_reason) > 2000 then
    raise exception 'invalid_refund_request_reason' using errcode = '22023';
  end if;
  select payments.* into v_payment
  from public.payments as payments
  where payments.id = p_payment_id
  for update;
  if not found then raise exception 'payment_not_found' using errcode = 'P0002'; end if;
  if v_payment.provider <> 'razorpay' then
    raise exception 'razorpay_payment_required' using errcode = '22023';
  end if;
  if v_payment.status <> 'captured' or v_payment.provider_payment_id is null then
    raise exception 'payment_not_refundable' using errcode = '55000';
  end if;

  select requests.* into v_request
  from public.payment_refund_requests as requests
  where requests.payment_id = v_payment.id
    and requests.status in ('claimed', 'pending', 'ambiguous')
  for update;
  if found then
    return jsonb_build_object(
      'duplicate', true,
      'request_id', v_request.id,
      'request_reference', v_request.request_reference,
      'payment_id', v_request.payment_id,
      'provider_refund_id', v_request.provider_refund_id,
      'requested_amount', v_request.requested_amount,
      'cumulative_target', v_request.cumulative_target,
      'currency', v_request.currency,
      'status', v_request.status,
      'needs_attention', v_request.needs_attention,
      'reason', v_request.attention_reason
    );
  end if;

  v_remaining := v_payment.amount - v_payment.refund_amount;
  v_amount := coalesce(p_requested_amount, v_remaining);
  if v_amount <= 0 or v_amount > v_remaining then
    raise exception 'invalid_refund_request_amount' using errcode = '22023';
  end if;

  insert into public.payment_refund_requests (
    payment_id, requested_amount, cumulative_target, currency, reason
  )
  values (
    v_payment.id, v_amount, v_payment.refund_amount + v_amount,
    v_payment.currency, v_reason
  )
  returning * into v_request;

  return jsonb_build_object(
    'duplicate', false,
    'request_id', v_request.id,
    'request_reference', v_request.request_reference,
    'payment_id', v_request.payment_id,
    'provider_refund_id', null,
    'requested_amount', v_request.requested_amount,
    'cumulative_target', v_request.cumulative_target,
    'currency', v_request.currency,
    'status', v_request.status,
    'needs_attention', false,
    'reason', null
  );
end;
$$;

create function public.update_razorpay_refund_request(
  p_request_id uuid,
  p_provider_refund_id text default null,
  p_status text default 'pending',
  p_error_message text default null,
  p_details jsonb default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_request public.payment_refund_requests%rowtype;
  v_refund_id text := nullif(btrim(coalesce(p_provider_refund_id, '')), '');
  v_status text := lower(btrim(coalesce(p_status, '')));
  v_error text := nullif(left(btrim(coalesce(p_error_message, '')), 2000), '');
  v_details jsonb := coalesce(p_details, '{}'::jsonb);
  v_duplicate boolean;
  v_completed boolean := false;
begin
  if v_status not in ('pending', 'ambiguous', 'processed', 'failed')
     or (v_refund_id is not null and (
       v_refund_id !~ '^rfnd_[A-Za-z0-9]+$' or char_length(v_refund_id) > 100
     ))
     or jsonb_typeof(v_details) <> 'object'
     or pg_column_size(v_details) > 16384 then
    raise exception 'invalid_refund_request_update' using errcode = '22023';
  end if;
  if v_status = 'pending' and v_refund_id is null then
    raise exception 'provider_refund_id_required' using errcode = '22023';
  end if;
  if v_status in ('ambiguous', 'failed') and v_error is null then
    raise exception 'refund_request_error_required' using errcode = '22023';
  end if;

  select requests.* into v_request
  from public.payment_refund_requests as requests
  where requests.id = p_request_id
  for update;
  if not found then raise exception 'refund_request_not_found' using errcode = 'P0002'; end if;

  if v_request.provider_refund_id is not null
     and v_refund_id is not null
     and v_request.provider_refund_id <> v_refund_id then
    v_status := 'ambiguous';
    v_error := 'different_provider_refund_already_attached';
    v_refund_id := v_request.provider_refund_id;
  end if;
  if v_status = 'processed' and not exists (
    select 1 from public.payment_refunds
    where provider_refund_id = coalesce(v_refund_id, v_request.provider_refund_id)
      and payment_id = v_request.payment_id
  ) then
    raise exception 'verified_refund_reconciliation_required' using errcode = '55000';
  end if;
  if exists (
    select 1 from public.payment_refunds
    where provider_refund_id = coalesce(v_refund_id, v_request.provider_refund_id)
      and payment_id = v_request.payment_id
  ) then
    v_status := 'processed';
    v_error := null;
    v_completed := true;
  end if;

  v_duplicate := v_request.status = v_status
    and v_request.provider_refund_id is not distinct from coalesce(v_refund_id, v_request.provider_refund_id)
    and v_request.attention_reason is not distinct from v_error
    and v_request.details = v_details;

  update public.payment_refund_requests
  set provider_refund_id = coalesce(v_refund_id, provider_refund_id),
      status = v_status,
      provider_status = case v_status
        when 'pending' then 'pending'
        when 'processed' then 'processed'
        when 'failed' then 'failed'
        else provider_status
      end,
      needs_attention = v_status = 'ambiguous',
      attention_reason = case when v_status in ('ambiguous', 'failed') then v_error else null end,
      details = v_details,
      completed_at = case when v_completed or v_status = 'failed' then coalesce(completed_at, clock_timestamp()) else null end
  where id = v_request.id
  returning * into v_request;

  return jsonb_build_object(
    'duplicate', v_duplicate,
    'request_id', v_request.id,
    'request_reference', v_request.request_reference,
    'payment_id', v_request.payment_id,
    'provider_refund_id', v_request.provider_refund_id,
    'requested_amount', v_request.requested_amount,
    'cumulative_target', v_request.cumulative_target,
    'currency', v_request.currency,
    'status', v_request.status,
    'needs_attention', v_request.needs_attention,
    'reason', v_request.attention_reason
  );
end;
$$;

-- Expiration is deliberately an explicit reconciliation result, not a clock-only
-- transition. The caller must first refetch the provider order and its payments.
create function public.expire_razorpay_payment_attempt(
  p_payment_id uuid,
  p_reconciled_order_status text,
  p_provider_event_id text,
  p_payload_hash text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_payment public.payments%rowtype;
  v_bid public.pending_bids%rowtype;
  v_event public.payment_events%rowtype;
  v_reconciled_status text := lower(btrim(coalesce(p_reconciled_order_status, '')));
  v_event_id text := btrim(coalesce(p_provider_event_id, ''));
  v_payload_hash text := btrim(coalesce(p_payload_hash, ''));
  v_now timestamptz := clock_timestamp();
  v_reason text;
begin
  if v_reconciled_status not in (
       'created_no_payments',
       'attempted_no_captured_payments',
       'expired_no_captured_payments',
       'order_not_found_by_receipt'
     )
     or char_length(v_event_id) not between 6 and 160
     or char_length(v_payload_hash) not between 16 and 256 then
    raise exception 'invalid_expiration_reconciliation' using errcode = '22023';
  end if;

  select payments.* into v_payment
  from public.payments as payments
  where payments.id = p_payment_id
  for update;
  if not found then
    raise exception 'payment_not_found' using errcode = 'P0002';
  end if;

  select events.* into v_event
  from public.payment_events as events
  where events.provider_event_id = v_event_id
  for update;
  if found then
    if v_event.provider <> 'razorpay'
       or v_event.event_type is distinct from 'reconciliation.expired'
       or v_event.payload_hash is distinct from v_payload_hash
       or v_event.payment_id is distinct from v_payment.id
       or v_event.provider_order_id is distinct from v_payment.provider_order_id then
      update public.payment_events
      set processing_status = 'needs_attention',
          processed_at = v_now,
          error_message = 'provider_event_identity_conflict'
      where id = v_event.id;
      update public.payments
      set needs_attention = true,
          attention_reason = 'provider_event_identity_conflict'
      where id = v_payment.id;
      return jsonb_build_object(
        'duplicate', true,
        'payment_id', v_payment.id,
        'expired', false,
        'status', v_payment.status,
        'needs_attention', true,
        'reason', 'provider_event_identity_conflict'
      );
    end if;
    return jsonb_build_object(
      'duplicate', true,
      'payment_id', v_payment.id,
      'expired', v_payment.expired_at is not null,
      'status', v_payment.status,
      'provider_status', v_payment.provider_status,
      'needs_attention', v_payment.needs_attention,
      'reason', v_event.error_message
    );
  end if;

  insert into public.payment_events (
    provider_event_id, provider, event_type, payload_hash, payment_id,
    provider_order_id, received_at, processed_at, processing_status
  )
  values (
    v_event_id, 'razorpay', 'reconciliation.expired', v_payload_hash,
    v_payment.id, v_payment.provider_order_id, v_now, v_now, 'processed'
  )
  returning * into v_event;

  if v_payment.provider <> 'razorpay' then
    v_reason := 'payment_provider_mismatch';
  elsif v_payment.status in ('captured', 'refunded')
        or v_payment.provider_payment_id is not null
        or v_payment.captured_at is not null then
    update public.payment_events
    set processing_status = 'ignored',
        error_message = 'terminal_or_captured_payment_not_expired'
    where id = v_event.id;
    return jsonb_build_object(
      'duplicate', false,
      'payment_id', v_payment.id,
      'expired', false,
      'status', v_payment.status,
      'provider_status', v_payment.provider_status,
      'needs_attention', v_payment.needs_attention,
      'reason', 'terminal_or_captured_payment_not_expired'
    );
  elsif v_payment.expires_at is null or v_payment.expires_at > v_now then
    v_reason := 'payment_attempt_not_stale';
  elsif v_payment.provider_order_id is null
        and v_reconciled_status <> 'order_not_found_by_receipt' then
    v_reason := 'provider_order_required_for_expiration';
  elsif v_payment.provider_order_id is not null
        and v_reconciled_status = 'order_not_found_by_receipt' then
    v_reason := 'reconciliation_does_not_match_attached_order';
  elsif v_payment.provider_status not in ('created', 'attempted', 'failed') then
    v_reason := 'provider_order_not_safely_expirable';
  end if;

  if v_reason is not null then
    update public.payment_events
    set processing_status = 'needs_attention',
        error_message = v_reason
    where id = v_event.id;
    update public.payments
    set needs_attention = true,
        attention_reason = v_reason
    where id = v_payment.id;
    return jsonb_build_object(
      'duplicate', false,
      'payment_id', v_payment.id,
      'expired', false,
      'status', v_payment.status,
      'provider_status', v_payment.provider_status,
      'needs_attention', true,
      'reason', v_reason
    );
  end if;

  update public.payments
  set status = 'failed',
      provider_status = 'expired',
      expired_at = v_now,
      failure_reason = 'Razorpay order reconciliation confirmed no captured payment.',
      needs_attention = false,
      attention_reason = null,
      raw_metadata = coalesce(raw_metadata, '{}'::jsonb) || jsonb_build_object(
        'expiration_reconciliation', v_reconciled_status,
        'expiration_event_id', v_event_id
      )
  where id = v_payment.id
  returning * into v_payment;

  if v_payment.pending_bid_id is not null then
    select bids.* into v_bid
    from public.pending_bids as bids
    where bids.id = v_payment.pending_bid_id
    for update;
    if found and v_bid.status in ('CREATED', 'AWAITING_PAYMENT') then
      update public.pending_bids
      set status = 'EXPIRED',
          reviewed_at = v_now,
          reviewed_by = 'system:razorpay'
      where id = v_bid.id;
      insert into public.payment_audit_log (
        pending_bid_id, payment_id, admin_identity, action, previous_status,
        new_status, amount, reason, created_at
      )
      values (
        v_bid.id, v_payment.id, 'system:razorpay', 'FAIL', v_bid.status,
        'EXPIRED', v_payment.amount,
        'Provider reconciliation confirmed no captured payment before expiration.',
        v_now
      );
    end if;
  end if;

  return jsonb_build_object(
    'duplicate', false,
    'payment_id', v_payment.id,
    'pending_bid_id', v_payment.pending_bid_id,
    'expired', true,
    'status', v_payment.status,
    'provider_status', v_payment.provider_status,
    'needs_attention', false,
    'reason', null
  );
end;
$$;

-- Exact provider-ledger metrics for the protected admin dashboard. Keeping the
-- aggregation in Postgres avoids silently truncating metrics to a UI page size.
create function public.get_razorpay_admin_metrics(
  p_since timestamptz
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with payment_metrics as (
    select
      count(*)::bigint as attempts,
      count(*) filter (
        where status = 'pending' and coalesce(provider_status, 'created') not in ('failed', 'expired')
      )::bigint as processing,
      count(*) filter (
        where status = 'failed'
          or (status not in ('captured', 'refunded') and provider_status in ('failed', 'expired'))
      )::bigint as failed,
      count(*) filter (where status in ('captured', 'refunded'))::bigint as captured,
      coalesce(sum(amount) filter (where status in ('captured', 'refunded')), 0)::bigint as captured_amount,
      count(*) filter (
        where status in ('captured', 'refunded') and captured_at >= p_since
      )::bigint as captured_today,
      coalesce(sum(amount) filter (
        where status in ('captured', 'refunded') and captured_at >= p_since
      ), 0)::bigint as captured_amount_today,
      count(*) filter (where status = 'refunded' or refund_amount > 0)::bigint as refunded,
      coalesce(sum(refund_amount), 0)::bigint as refunded_amount,
      count(*) filter (where needs_attention)::bigint as payment_attention
    from public.payments
    where provider = 'razorpay'
  ), event_metrics as (
    select count(*) filter (
      where processing_status = 'needs_attention'
        or (processing_status = 'received' and received_at < current_timestamp - interval '10 minutes')
    )::bigint as event_attention
    from public.payment_events
    where provider = 'razorpay'
  ), refund_request_metrics as (
    select
      count(*) filter (where status in ('claimed', 'pending'))::bigint as refund_pending,
      count(*) filter (where status = 'failed')::bigint as refund_failed,
      count(*) filter (
        where needs_attention
          or status = 'ambiguous'
          or (status = 'claimed' and updated_at < current_timestamp - interval '10 minutes')
      )::bigint as refund_attention
    from public.payment_refund_requests
  )
  select jsonb_build_object(
    'attempts', payment_metrics.attempts,
    'processing', payment_metrics.processing,
    'failed', payment_metrics.failed,
    'captured', payment_metrics.captured,
    'captured_amount', payment_metrics.captured_amount,
    'captured_today', payment_metrics.captured_today,
    'captured_amount_today', payment_metrics.captured_amount_today,
    'refunded', payment_metrics.refunded,
    'refunded_amount', payment_metrics.refunded_amount,
    'refund_pending', refund_request_metrics.refund_pending,
    'refund_failed', refund_request_metrics.refund_failed,
    'needs_attention', payment_metrics.payment_attention + event_metrics.event_attention + refund_request_metrics.refund_attention
  )
  from payment_metrics cross join event_metrics cross join refund_request_metrics;
$$;

alter table public.payment_refund_requests enable row level security;

revoke all on table public.payment_refunds from public, anon, authenticated;
revoke all on table public.payment_refund_requests from public, anon, authenticated;
grant select, insert on table public.payment_refunds to service_role;
grant select, insert, update on table public.payment_refund_requests to service_role;
grant select, insert, update on table public.payment_events to service_role;
grant select, insert, update on table public.payments to service_role;

revoke execute on function public.default_new_pending_bid_to_razorpay() from public, anon, authenticated;
revoke execute on function public.default_payment_automatic_fields() from public, anon, authenticated;
revoke execute on function public.protect_payment_event_identity() from public, anon, authenticated;
revoke execute on function public.protect_payment_refund_ledger() from public, anon, authenticated;
revoke execute on function public.sync_manual_upi_refund() from public, anon, authenticated;
revoke execute on function public.fulfill_payment(uuid, text, text, text, text) from service_role;
revoke execute on function public.refund_payment(uuid, text, text) from service_role;
revoke execute on function public.create_razorpay_payment_attempt(uuid, bigint, bigint, bigint, bigint, timestamptz) from public, anon, authenticated;
revoke execute on function public.mark_razorpay_payment_attention(uuid, text, jsonb) from public, anon, authenticated;
revoke execute on function public.attach_razorpay_order(uuid, text, bigint, text, text) from public, anon, authenticated;
revoke execute on function public.record_razorpay_payment_event(text, text, text, text, text, bigint, text, text, text) from public, anon, authenticated;
revoke execute on function public.fulfill_razorpay_captured_payment(uuid, text, text, bigint, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.reconcile_razorpay_refund(uuid, text, text, text, bigint, bigint, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.reconcile_razorpay_failed_refund(uuid, text, text, text, bigint, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.claim_razorpay_refund_request(uuid, bigint, text) from public, anon, authenticated;
revoke execute on function public.update_razorpay_refund_request(uuid, text, text, text, jsonb) from public, anon, authenticated;
revoke execute on function public.expire_razorpay_payment_attempt(uuid, text, text, text) from public, anon, authenticated;
revoke execute on function public.get_razorpay_admin_metrics(timestamptz) from public, anon, authenticated;

grant execute on function public.create_razorpay_payment_attempt(uuid, bigint, bigint, bigint, bigint, timestamptz) to service_role;
grant execute on function public.mark_razorpay_payment_attention(uuid, text, jsonb) to service_role;
grant execute on function public.attach_razorpay_order(uuid, text, bigint, text, text) to service_role;
grant execute on function public.record_razorpay_payment_event(text, text, text, text, text, bigint, text, text, text) to service_role;
grant execute on function public.fulfill_razorpay_captured_payment(uuid, text, text, bigint, text, text, text, text) to service_role;
grant execute on function public.reconcile_razorpay_refund(uuid, text, text, text, bigint, bigint, text, text, text, text) to service_role;
grant execute on function public.reconcile_razorpay_failed_refund(uuid, text, text, text, bigint, text, text, text, text) to service_role;
grant execute on function public.claim_razorpay_refund_request(uuid, bigint, text) to service_role;
grant execute on function public.update_razorpay_refund_request(uuid, text, text, text, jsonb) to service_role;
grant execute on function public.expire_razorpay_payment_attempt(uuid, text, text, text) to service_role;
grant execute on function public.get_razorpay_admin_metrics(timestamptz) to service_role;
