create extension if not exists pgcrypto;

create type public.listing_status as enum ('active', 'suspended', 'removed');
create type public.payment_status as enum ('pending', 'captured', 'failed', 'refunded');

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name text not null,
  description text not null,
  created_at timestamptz not null default now()
);

create table public.listings (
  id uuid primary key default gen_random_uuid(),
  canonical_key text not null unique,
  destination_url text not null,
  domain text,
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  display_name text not null check (char_length(display_name) between 1 and 120),
  description text check (char_length(description) <= 280),
  favicon_url text,
  category_id uuid not null references public.categories(id) on delete restrict,
  all_time_total bigint not null default 0 check (all_time_total >= 0),
  click_count bigint not null default 0 check (click_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_bid_at timestamptz,
  rank_achieved_at timestamptz not null default clock_timestamp(),
  status public.listing_status not null default 'active'
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings(id) on delete restrict,
  provider text not null,
  provider_order_id text not null unique,
  provider_payment_id text unique,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  amount bigint not null check (amount > 0 and amount % 100 = 0),
  target_total bigint not null check (target_total > 0 and target_total % 100 = 0),
  status public.payment_status not null default 'pending',
  payer_email text,
  created_at timestamptz not null default now(),
  captured_at timestamptz,
  raw_metadata jsonb not null default '{}'::jsonb
);

create table public.payment_events (
  id bigint generated always as identity primary key,
  provider_event_id text not null unique,
  provider text not null,
  event_type text not null,
  processed_at timestamptz not null default now(),
  payload_hash text not null
);

create table public.listing_daily_totals (
  listing_id uuid not null references public.listings(id) on delete cascade,
  date_utc date not null,
  amount bigint not null default 0 check (amount >= 0),
  first_payment_at timestamptz not null,
  primary key (listing_id, date_utc)
);

create table public.activity (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings(id) on delete cascade,
  payment_id uuid not null unique references public.payments(id) on delete restrict,
  amount_added bigint not null check (amount_added > 0),
  new_total bigint not null check (new_total >= 0),
  rank_snapshot bigint not null check (rank_snapshot > 0),
  created_at timestamptz not null default now()
);

create table public.moderation_logs (
  id bigint generated always as identity primary key,
  listing_id uuid references public.listings(id) on delete set null,
  action text not null,
  reason text not null,
  created_at timestamptz not null default now()
);

create table public.click_flushes (
  flush_token text primary key,
  listing_id uuid not null references public.listings(id) on delete cascade,
  amount bigint not null check (amount > 0),
  created_at timestamptz not null default now()
);

create index listings_all_time_rank_idx on public.listings (all_time_total desc, rank_achieved_at asc) where status = 'active';
create index listings_category_rank_idx on public.listings (category_id, all_time_total desc, rank_achieved_at asc) where status = 'active';
create index listings_last_bid_idx on public.listings (last_bid_at desc) where status = 'active';
create index payments_listing_id_idx on public.payments (listing_id);
create index payments_captured_at_idx on public.payments (captured_at desc) where status = 'captured';
create index daily_totals_date_rank_idx on public.listing_daily_totals (date_utc, amount desc, first_payment_at asc);
create index activity_listing_id_idx on public.activity (listing_id);
create index activity_created_at_idx on public.activity (created_at desc);
create index moderation_logs_listing_id_idx on public.moderation_logs (listing_id);
create index click_flushes_listing_id_idx on public.click_flushes (listing_id);

insert into public.categories (slug, name, description) values
  ('seo-ai-visibility','SEO & AI Visibility','Search, answer-engine and discoverability tools.'),
  ('ai-agents-infrastructure','AI Agents & Infrastructure','Agents, models, orchestration and AI infrastructure.'),
  ('ai-media-generation','AI Media Generation','Tools that create images, audio, video and media.'),
  ('marketing-advertising','Marketing & Advertising','Campaign, attribution and audience growth products.'),
  ('developer-tools','Developer Tools','Products that help software teams build and ship.'),
  ('productivity','Productivity','Tools for focus, organization and everyday work.'),
  ('people-profiles','People & Profiles','Public profiles, personal brands and independent makers.'),
  ('design-creative','Design & Creative','Design systems, prototyping and creative software.'),
  ('social-creator-tools','Social Media & Creator Tools','Publishing, community and creator growth products.'),
  ('writing-content','Writing & Content','Writing, editing and content operations.'),
  ('sales-lead-generation','Sales & Lead Generation','Prospecting, CRM and revenue acceleration.'),
  ('business-finance-legal','Business, Finance & Legal','Operations, finance, compliance and legal products.'),
  ('games-entertainment','Games & Entertainment','Games and interactive entertainment experiences.'),
  ('education-learning','Education & Learning','Courses, tutoring and learning products.'),
  ('health-fitness-wellness','Health, Fitness & Wellness','Fitness, wellbeing and healthy-living products.'),
  ('ecommerce-retail','Ecommerce & Retail','Stores, commerce infrastructure and retail technology.'),
  ('directories-discovery','Directories & Discovery','Curated directories and discovery platforms.'),
  ('hiring-careers','Hiring & Careers','Recruiting, job boards and career development.'),
  ('audio-podcasting','Audio & Podcasting','Audio production, hosting and podcast tools.'),
  ('crypto-web3','Crypto & Web3','Blockchain, wallets and decentralized products.'),
  ('agencies-services','Agencies & Services','Studios, consultancies and specialist services.'),
  ('security-privacy','Security & Privacy','Security operations, identity and privacy products.'),
  ('travel-lifestyle','Travel & Lifestyle','Travel planning, hospitality and lifestyle services.'),
  ('media-news','Media & News','Newsrooms, publications and media businesses.'),
  ('domains-web-assets','Domains & Web Assets','Domains, templates and internet properties.'),
  ('real-estate','Real Estate','Property search, management and real-estate technology.'),
  ('other','Other','Interesting products that do not fit another category.');

create or replace function public.get_leaderboard(
  p_period text default 'all-time',
  p_category_slug text default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns table (
  id uuid,
  canonical_key text,
  destination_url text,
  domain text,
  slug text,
  display_name text,
  description text,
  favicon_url text,
  category_id uuid,
  all_time_total bigint,
  today_total bigint,
  click_count bigint,
  created_at timestamptz,
  updated_at timestamptz,
  last_bid_at timestamptz,
  rank_achieved_at timestamptz,
  status public.listing_status,
  categories jsonb,
  score bigint,
  rank bigint,
  total_count bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  with scored as (
    select
      l.*,
      coalesce(d.amount, 0)::bigint as today_total,
      case when p_period = 'today' then coalesce(d.amount, 0) else l.all_time_total end::bigint as score,
      case when p_period = 'today' then coalesce(d.first_payment_at, l.rank_achieved_at) else l.rank_achieved_at end as score_achieved_at,
      jsonb_build_object('id', c.id, 'slug', c.slug, 'name', c.name, 'description', c.description, 'created_at', c.created_at) as categories
    from public.listings l
    join public.categories c on c.id = l.category_id
    left join public.listing_daily_totals d on d.listing_id = l.id and d.date_utc = (now() at time zone 'utc')::date
    where l.status = 'active'
      and (p_category_slug is null or c.slug = p_category_slug)
  ), ranked as (
    select scored.*, row_number() over (order by score desc, score_achieved_at asc)::bigint as rank, count(*) over ()::bigint as total_count
    from scored
    where p_period <> 'today' or score > 0
  )
  select id, canonical_key, destination_url, domain, slug, display_name, description, favicon_url, category_id,
    all_time_total, today_total, click_count, created_at, updated_at, last_bid_at, rank_achieved_at, status, categories, score, rank, total_count
  from ranked
  order by rank
  limit greatest(1, least(p_limit, 100)) offset greatest(p_offset, 0);
$$;

create or replace function public.get_listing_stats(p_listing_id uuid)
returns table (overall_rank bigint, total_entries bigint, category_rank bigint, total_in_category bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with target as (select category_id, all_time_total, rank_achieved_at from public.listings where id = p_listing_id and status = 'active')
  select
    (select count(*) + 1 from public.listings l, target t where l.status = 'active' and (l.all_time_total > t.all_time_total or (l.all_time_total = t.all_time_total and l.rank_achieved_at < t.rank_achieved_at)))::bigint,
    (select count(*) from public.listings where status = 'active')::bigint,
    (select count(*) + 1 from public.listings l, target t where l.status = 'active' and l.category_id = t.category_id and (l.all_time_total > t.all_time_total or (l.all_time_total = t.all_time_total and l.rank_achieved_at < t.rank_achieved_at)))::bigint,
    (select count(*) from public.listings l, target t where l.status = 'active' and l.category_id = t.category_id)::bigint;
$$;

create or replace function public.fulfill_payment(
  p_payment_id uuid,
  p_provider_payment_id text,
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
  v_event_id bigint;
  v_new_total bigint;
  v_rank bigint;
  v_now timestamptz := clock_timestamp();
begin
  select * into v_payment from public.payments where id = p_payment_id for update;
  if not found then raise exception 'payment_not_found'; end if;

  insert into public.payment_events (provider_event_id, provider, event_type, payload_hash)
  values (p_provider_event_id, v_payment.provider, p_event_type, p_payload_hash)
  on conflict (provider_event_id) do nothing returning id into v_event_id;
  if v_event_id is null then return jsonb_build_object('duplicate', true); end if;
  if v_payment.status = 'captured' then return jsonb_build_object('duplicate', true); end if;
  if v_payment.status <> 'pending' then raise exception 'payment_not_pending'; end if;

  perform pg_advisory_xact_lock(hashtext('best_boli_rank'));
  select * into v_listing from public.listings where id = v_payment.listing_id for update;
  if not found then raise exception 'listing_not_found'; end if;

  v_new_total := v_listing.all_time_total + v_payment.amount;
  update public.payments set status = 'captured', provider_payment_id = p_provider_payment_id, captured_at = v_now where id = v_payment.id;
  update public.listings
    set all_time_total = v_new_total,
        last_bid_at = v_now,
        rank_achieved_at = greatest(v_now, coalesce((select max(rank_achieved_at) + interval '1 microsecond' from public.listings), v_now)),
        updated_at = v_now
    where id = v_listing.id;
  insert into public.listing_daily_totals (listing_id, date_utc, amount, first_payment_at)
  values (v_listing.id, (v_now at time zone 'utc')::date, v_payment.amount, v_now)
  on conflict (listing_id, date_utc) do update
    set amount = public.listing_daily_totals.amount + excluded.amount,
        first_payment_at = least(public.listing_daily_totals.first_payment_at, excluded.first_payment_at);

  select count(*) + 1 into v_rank from public.listings l
    where l.status = 'active' and (l.all_time_total > v_new_total or (l.all_time_total = v_new_total and l.rank_achieved_at < (select rank_achieved_at from public.listings where id = v_listing.id)));
  insert into public.activity (listing_id, payment_id, amount_added, new_total, rank_snapshot, created_at)
  values (v_listing.id, v_payment.id, v_payment.amount, v_new_total, v_rank, v_now);
  return jsonb_build_object('duplicate', false, 'new_total', v_new_total, 'rank', v_rank);
end;
$$;

create or replace function public.refund_payment(
  p_payment_id uuid,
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
  v_listing public.listings%rowtype;
  v_event_id bigint;
  v_new_total bigint;
  v_now timestamptz := clock_timestamp();
begin
  select * into v_payment from public.payments where id = p_payment_id for update;
  if not found then raise exception 'payment_not_found'; end if;
  insert into public.payment_events (provider_event_id, provider, event_type, payload_hash)
  values (p_provider_event_id, v_payment.provider, 'payment.refunded', p_payload_hash)
  on conflict (provider_event_id) do nothing returning id into v_event_id;
  if v_event_id is null then return jsonb_build_object('duplicate', true); end if;
  if v_payment.status = 'refunded' then return jsonb_build_object('duplicate', true); end if;
  if v_payment.status <> 'captured' then raise exception 'payment_not_captured'; end if;

  perform pg_advisory_xact_lock(hashtext('best_boli_rank'));
  select * into v_listing from public.listings where id = v_payment.listing_id for update;
  v_new_total := greatest(0, v_listing.all_time_total - v_payment.amount);
  update public.payments set status = 'refunded' where id = v_payment.id;
  update public.listings
    set all_time_total = v_new_total,
        rank_achieved_at = greatest(v_now, coalesce((select max(rank_achieved_at) + interval '1 microsecond' from public.listings), v_now)),
        updated_at = v_now
    where id = v_listing.id;
  if (v_payment.captured_at at time zone 'utc')::date = (v_now at time zone 'utc')::date then
    update public.listing_daily_totals
      set amount = greatest(0, amount - v_payment.amount)
      where listing_id = v_listing.id and date_utc = (v_now at time zone 'utc')::date;
  end if;
  insert into public.moderation_logs (listing_id, action, reason)
  values (v_listing.id, 'payment_refunded', concat('Refunded payment ', v_payment.id::text));
  return jsonb_build_object('duplicate', false, 'new_total', v_new_total);
end;
$$;

create or replace function public.increment_listing_click(p_listing_id uuid)
returns void
language sql
volatile
security invoker
set search_path = ''
as $$ update public.listings set click_count = click_count + 1 where id = p_listing_id and status = 'active'; $$;

create or replace function public.flush_listing_clicks(p_listing_id uuid, p_delta bigint, p_flush_token text)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_delta <= 0 then raise exception 'invalid_click_delta'; end if;
  insert into public.click_flushes (flush_token, listing_id, amount) values (p_flush_token, p_listing_id, p_delta)
  on conflict (flush_token) do nothing;
  if not found then return false; end if;
  update public.listings set click_count = click_count + p_delta where id = p_listing_id;
  return true;
end;
$$;

alter table public.categories enable row level security;
alter table public.listings enable row level security;
alter table public.payments enable row level security;
alter table public.payment_events enable row level security;
alter table public.listing_daily_totals enable row level security;
alter table public.activity enable row level security;
alter table public.moderation_logs enable row level security;
alter table public.click_flushes enable row level security;

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on function public.get_leaderboard(text,text,integer,integer) from public, anon, authenticated;
revoke execute on function public.get_listing_stats(uuid) from public, anon, authenticated;
revoke execute on function public.fulfill_payment(uuid,text,text,text,text) from public, anon, authenticated;
revoke execute on function public.refund_payment(uuid,text,text) from public, anon, authenticated;
revoke execute on function public.increment_listing_click(uuid) from public, anon, authenticated;
revoke execute on function public.flush_listing_clicks(uuid,bigint,text) from public, anon, authenticated;

grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on function public.get_leaderboard(text,text,integer,integer) to service_role;
grant execute on function public.get_listing_stats(uuid) to service_role;
grant execute on function public.fulfill_payment(uuid,text,text,text,text) to service_role;
grant execute on function public.refund_payment(uuid,text,text) to service_role;
grant execute on function public.increment_listing_click(uuid) to service_role;
grant execute on function public.flush_listing_clicks(uuid,bigint,text) to service_role;
