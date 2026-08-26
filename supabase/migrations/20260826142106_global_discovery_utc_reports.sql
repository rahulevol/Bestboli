-- Move new daily ranking activity to UTC without rewriting any historical
-- totals. Refund reconciliation continues to resolve old captures through the
-- daily rule that was active when each capture occurred.
alter table public.marketplace_runtime_settings
  add column utc_daily_cycle_started_at timestamptz;

update public.marketplace_runtime_settings
set utc_daily_cycle_started_at = clock_timestamp()
where singleton;

alter table public.marketplace_runtime_settings
  alter column utc_daily_cycle_started_at set not null;

create or replace function public.marketplace_business_date(p_at_time timestamptz default clock_timestamp())
returns date
language sql
stable
security invoker
set search_path = ''
as $$
  select case
    when p_at_time >= settings.utc_daily_cycle_started_at
      then (p_at_time at time zone 'UTC')::date
    when (p_at_time at time zone 'Asia/Kolkata')::date >= settings.india_daily_cutover_date
      then (p_at_time at time zone 'Asia/Kolkata')::date
    else (p_at_time at time zone 'UTC')::date
  end
  from public.marketplace_runtime_settings as settings
  where settings.singleton
$$;

comment on function public.marketplace_business_date(timestamptz) is
  'Resolves immutable historical daily buckets and UTC daily buckets after utc_daily_cycle_started_at.';

create type public.listing_report_status as enum ('pending', 'reviewed', 'dismissed', 'actioned');

create table public.listing_reports (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings(id) on delete cascade,
  reason text not null check (reason in (
    'misleading_content', 'broken_destination', 'impersonation',
    'copyright_ip', 'prohibited_product', 'spam', 'other'
  )),
  details text check (details is null or char_length(details) between 1 and 2000),
  reporter_email text check (reporter_email is null or char_length(reporter_email) between 3 and 320),
  reporter_fingerprint text not null check (char_length(reporter_fingerprint) = 24),
  status public.listing_report_status not null default 'pending',
  reviewed_at timestamptz,
  reviewed_by text check (reviewed_by is null or char_length(reviewed_by) between 1 and 200),
  resolution text check (resolution is null or char_length(resolution) <= 2000),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  check ((status = 'pending' and reviewed_at is null) or status <> 'pending')
);

create index listing_reports_moderation_queue_idx
  on public.listing_reports (status, created_at asc);
create index listing_reports_listing_created_idx
  on public.listing_reports (listing_id, created_at desc);
create index listing_reports_fingerprint_created_idx
  on public.listing_reports (reporter_fingerprint, created_at desc);

create trigger listing_reports_set_updated_at
before update on public.listing_reports
for each row execute function public.set_marketplace_updated_at();

alter table public.listing_reports enable row level security;
revoke all on table public.listing_reports from public, anon, authenticated;
grant select, insert, update on table public.listing_reports to service_role;

revoke execute on function public.marketplace_business_date(timestamptz) from public, anon, authenticated;
grant execute on function public.marketplace_business_date(timestamptz) to service_role;
