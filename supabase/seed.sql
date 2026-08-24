-- Development fixtures only. `supabase db reset` applies this file locally;
-- production migrations do not execute it.
with developer_category as (
  select id from public.categories where slug = 'developer-tools'
)
insert into public.listings (
  canonical_key, destination_url, domain, slug, display_name, description,
  category_id, all_time_total, click_count, last_bid_at, rank_achieved_at,
  listing_type, moderation_status, legacy_migrated
)
select
  'web:fixture-' || series || '.example',
  'https://fixture-' || series || '.example',
  'fixture-' || series || '.example',
  'development-fixture-' || series,
  'Development Fixture ' || series,
  'Local-only fictional listing used to exercise ranking and pagination.',
  developer_category.id,
  (31000 - series * 900)::bigint,
  (1200 - series * 20)::bigint,
  now() - (series || ' minutes')::interval,
  now() - ((31 - series) || ' minutes')::interval,
  'website'::public.listing_type,
  'approved'::public.listing_moderation_status,
  true
from generate_series(1, 30) as series
cross join developer_category;
