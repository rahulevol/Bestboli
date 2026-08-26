begin;

select plan(10);

select ok((select relrowsecurity from pg_class where oid = 'public.listing_reports'::regclass), 'listing reports use RLS');
select ok(not has_table_privilege('anon', 'public.listing_reports', 'select'), 'anon cannot read reports');
select ok(not has_table_privilege('anon', 'public.listing_reports', 'insert'), 'anon cannot insert reports directly');
select ok(not has_table_privilege('authenticated', 'public.listing_reports', 'select'), 'authenticated cannot read reports');
select ok(not has_table_privilege('authenticated', 'public.listing_reports', 'insert'), 'authenticated cannot insert reports directly');
select ok(has_table_privilege('service_role', 'public.listing_reports', 'select'), 'service role can read reports');
select ok(has_table_privilege('service_role', 'public.listing_reports', 'insert'), 'service role can insert reports');
select ok(has_table_privilege('service_role', 'public.listing_reports', 'update'), 'service role can moderate reports');
select ok(to_regclass('public.listing_reports_moderation_queue_idx') is not null, 'moderation queue is indexed');
select is(public.marketplace_business_date(clock_timestamp()), (clock_timestamp() at time zone 'UTC')::date, 'today resolves to the UTC calendar date');

select * from finish();
rollback;
