-- A verified, rank-credited capture is the final publication gate. Keeping this
-- invariant in Postgres prevents a deployment flag from accepting money while
-- leaving the paid listing hidden from the public leaderboard.
create function public.publish_paid_listing_after_capture()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_published boolean := false;
begin
  if new.status <> 'captured'
     or coalesce(new.raw_metadata ->> 'ranking_credited', 'false') <> 'true'
     or coalesce(new.raw_metadata ->> 'requires_refund', 'false') = 'true' then
    return new;
  end if;

  update public.listings
  set moderation_status = 'approved',
      moderation_reason = 'Automatically published after a verified Razorpay capture.',
      moderated_at = v_now,
      moderated_by = 'system:razorpay',
      updated_at = v_now
  where id = new.listing_id
    and status = 'active'
    and moderation_status = 'pending';
  v_published := found;

  if v_published then
    update public.listing_submissions
    set status = 'approved',
        internal_reason = null,
        reviewed_at = v_now,
        reviewed_by = 'system:razorpay',
        updated_at = v_now
    where listing_id = new.listing_id
      and status <> 'rejected';

    insert into public.moderation_logs (
      listing_id, admin_identity, action, reason, created_at
    )
    values (
      new.listing_id,
      'system:razorpay',
      'moderation_approved',
      'Automatically published after verified Razorpay payment ' || new.id::text || '.',
      v_now
    );
  end if;

  return new;
end;
$$;

revoke execute on function public.publish_paid_listing_after_capture()
  from public, anon, authenticated;
grant execute on function public.publish_paid_listing_after_capture()
  to service_role;

create constraint trigger payments_publish_paid_listing_after_capture
after insert or update on public.payments
deferrable initially deferred
for each row
execute function public.publish_paid_listing_after_capture();

-- Repair any eligible payment that was captured before this invariant existed.
with eligible_listings as (
  select distinct payments.listing_id
  from public.payments as payments
  where payments.status = 'captured'
    and coalesce(payments.raw_metadata ->> 'ranking_credited', 'false') = 'true'
    and coalesce(payments.raw_metadata ->> 'requires_refund', 'false') <> 'true'
), published_listings as (
  update public.listings as listings
  set moderation_status = 'approved',
      moderation_reason = 'Automatically published after a verified Razorpay capture.',
      moderated_at = clock_timestamp(),
      moderated_by = 'system:razorpay',
      updated_at = clock_timestamp()
  from eligible_listings
  where listings.id = eligible_listings.listing_id
    and listings.status = 'active'
    and listings.moderation_status = 'pending'
  returning listings.id, listings.moderated_at
)
insert into public.moderation_logs (
  listing_id, admin_identity, action, reason, created_at
)
select
  published_listings.id,
  'system:razorpay',
  'moderation_approved',
  'Reconciled automatically from a previously verified Razorpay capture.',
  published_listings.moderated_at
from published_listings;

with eligible_listings as (
  select distinct payments.listing_id
  from public.payments as payments
  join public.listings as listings on listings.id = payments.listing_id
  where payments.status = 'captured'
    and coalesce(payments.raw_metadata ->> 'ranking_credited', 'false') = 'true'
    and coalesce(payments.raw_metadata ->> 'requires_refund', 'false') <> 'true'
    and listings.status = 'active'
    and listings.moderation_status = 'approved'
)
update public.listing_submissions as submissions
set status = 'approved',
    internal_reason = null,
    reviewed_at = coalesce(submissions.reviewed_at, clock_timestamp()),
    reviewed_by = coalesce(submissions.reviewed_by, 'system:razorpay'),
    updated_at = clock_timestamp()
from eligible_listings
where submissions.listing_id = eligible_listings.listing_id
  and submissions.status <> 'rejected';
