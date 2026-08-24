-- India-first marketplace and manually verified UPI bidding.
-- This migration is deliberately additive: existing website listings, payments,
-- totals, activity, and the Razorpay fulfillment/refund functions are preserved.

create type public.listing_type as enum (
  'brand',
  'product',
  'website',
  'app',
  'service',
  'creator',
  'other'
);

create type public.listing_moderation_status as enum ('pending', 'approved', 'rejected');
create type public.listing_submission_status as enum ('draft', 'payment_pending', 'submitted', 'approved', 'rejected');
create type public.pending_bid_status as enum (
  'CREATED',
  'AWAITING_PAYMENT',
  'PAYMENT_SUBMITTED',
  'UNDER_REVIEW',
  'APPROVED',
  'REJECTED',
  'EXPIRED',
  'REFUNDED'
);

alter table public.categories
  add column icon text,
  add column display_order integer not null default 1000,
  add column active boolean not null default true,
  add column updated_at timestamptz not null default now(),
  add column search_document tsvector generated always as (
    to_tsvector('simple'::regconfig, coalesce(name, '') || ' ' || coalesce(description, ''))
  ) stored,
  add constraint categories_display_order_check check (display_order >= 0);

with ordered_categories as (
  select id, row_number() over (order by created_at, name, id)::integer as legacy_order
  from public.categories
)
update public.categories as categories
set display_order = 100 + ordered_categories.legacy_order
from ordered_categories
where categories.id = ordered_categories.id;

insert into public.categories (slug, name, description, icon, display_order, active)
values
  ('books', 'Books', 'Sponsored discovery for books across Indian readers and genres.', 'book-open', 1, true),
  ('skincare-beauty', 'Skincare & Beauty', 'Beauty, grooming, skincare, and personal-care products.', 'sparkles', 2, true),
  ('health-nutrition', 'Health & Nutrition', 'Wellness, nutrition, sports, and healthy-living products.', 'heart-pulse', 3, true),
  ('fashion-clothing', 'Fashion & Clothing', 'Clothing, footwear, jewellery, and personal style.', 'shirt', 4, true),
  ('food-beverages', 'Food & Beverages', 'Packaged food, drinks, snacks, and Indian pantry brands.', 'utensils', 5, true),
  ('electronics', 'Electronics', 'Personal technology, accessories, gaming, and smart-home products.', 'smartphone', 6, true),
  ('home-lifestyle', 'Home & Lifestyle', 'Furniture, decor, kitchen, storage, and everyday living.', 'house', 7, true),
  ('apps-software', 'Apps & Software', 'Apps, SaaS, AI tools, and software for work and life.', 'blocks', 8, true),
  ('services', 'Services', 'Agencies, consultants, freelancers, coaching, and professional services.', 'briefcase', 9, true),
  ('startups-brands', 'Startups & Brands', 'Indian companies and brands competing for discovery.', 'building', 10, true)
on conflict (slug) do update
set name = excluded.name,
    description = excluded.description,
    icon = excluded.icon,
    display_order = excluded.display_order,
    active = excluded.active,
    updated_at = now();

create table public.subcategories (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories(id) on delete restrict,
  slug text not null check (slug ~ '^[a-z0-9-]+$'),
  name text not null check (char_length(name) between 1 and 120),
  description text not null default '',
  display_order integer not null default 0 check (display_order >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  search_document tsvector generated always as (
    to_tsvector('simple'::regconfig, coalesce(name, '') || ' ' || coalesce(description, ''))
  ) stored,
  unique (category_id, slug),
  unique (id, category_id)
);

with taxonomy (category_slug, subcategory_slug, subcategory_name, display_order) as (
  values
    ('books', 'fiction', 'Fiction', 1),
    ('books', 'non-fiction', 'Non-Fiction', 2),
    ('books', 'business', 'Business', 3),
    ('books', 'entrepreneurship', 'Entrepreneurship', 4),
    ('books', 'personal-finance', 'Personal Finance', 5),
    ('books', 'self-help', 'Self Help', 6),
    ('books', 'psychology', 'Psychology', 7),
    ('books', 'biography', 'Biography', 8),
    ('books', 'romance', 'Romance', 9),
    ('books', 'thriller', 'Thriller', 10),
    ('books', 'fantasy', 'Fantasy', 11),
    ('books', 'science-fiction', 'Science Fiction', 12),
    ('books', 'academic', 'Academic', 13),
    ('books', 'childrens-books', 'Children''s Books', 14),
    ('books', 'comics-and-graphic-novels', 'Comics & Graphic Novels', 15),
    ('books', 'indian-literature', 'Indian Literature', 16),
    ('books', 'other-books', 'Other Books', 17),

    ('skincare-beauty', 'face-wash-and-cleansers', 'Face Wash & Cleansers', 1),
    ('skincare-beauty', 'serums', 'Serums', 2),
    ('skincare-beauty', 'moisturisers', 'Moisturisers', 3),
    ('skincare-beauty', 'sunscreen', 'Sunscreen', 4),
    ('skincare-beauty', 'acne-care', 'Acne Care', 5),
    ('skincare-beauty', 'anti-ageing', 'Anti-Ageing', 6),
    ('skincare-beauty', 'lip-care', 'Lip Care', 7),
    ('skincare-beauty', 'body-care', 'Body Care', 8),
    ('skincare-beauty', 'hair-care', 'Hair Care', 9),
    ('skincare-beauty', 'mens-grooming', 'Men''s Grooming', 10),
    ('skincare-beauty', 'makeup', 'Makeup', 11),
    ('skincare-beauty', 'ayurvedic-beauty', 'Ayurvedic Beauty', 12),
    ('skincare-beauty', 'organic-and-natural', 'Organic & Natural', 13),
    ('skincare-beauty', 'dermatology', 'Dermatology', 14),
    ('skincare-beauty', 'beauty-tools', 'Beauty Tools', 15),
    ('skincare-beauty', 'other-beauty', 'Other Beauty', 16),

    ('health-nutrition', 'protein', 'Protein', 1),
    ('health-nutrition', 'vitamins', 'Vitamins', 2),
    ('health-nutrition', 'minerals', 'Minerals', 3),
    ('health-nutrition', 'sports-nutrition', 'Sports Nutrition', 4),
    ('health-nutrition', 'healthy-snacks', 'Healthy Snacks', 5),
    ('health-nutrition', 'weight-management', 'Weight Management', 6),
    ('health-nutrition', 'protein-bars', 'Protein Bars', 7),
    ('health-nutrition', 'energy-drinks', 'Energy Drinks', 8),
    ('health-nutrition', 'electrolytes', 'Electrolytes', 9),
    ('health-nutrition', 'superfoods', 'Superfoods', 10),
    ('health-nutrition', 'ayurvedic-wellness', 'Ayurvedic Wellness', 11),
    ('health-nutrition', 'herbal-supplements', 'Herbal Supplements', 12),
    ('health-nutrition', 'digestive-health', 'Digestive Health', 13),
    ('health-nutrition', 'womens-health', 'Women''s Health', 14),
    ('health-nutrition', 'mens-health', 'Men''s Health', 15),
    ('health-nutrition', 'fitness-accessories', 'Fitness Accessories', 16),
    ('health-nutrition', 'other-health-and-nutrition', 'Other Health & Nutrition', 17),

    ('fashion-clothing', 'mens-clothing', 'Men''s Clothing', 1),
    ('fashion-clothing', 'womens-clothing', 'Women''s Clothing', 2),
    ('fashion-clothing', 'ethnic-wear', 'Ethnic Wear', 3),
    ('fashion-clothing', 'western-wear', 'Western Wear', 4),
    ('fashion-clothing', 'streetwear', 'Streetwear', 5),
    ('fashion-clothing', 'activewear', 'Activewear', 6),
    ('fashion-clothing', 'footwear', 'Footwear', 7),
    ('fashion-clothing', 'accessories', 'Accessories', 8),
    ('fashion-clothing', 'jewellery', 'Jewellery', 9),
    ('fashion-clothing', 'bags', 'Bags', 10),
    ('fashion-clothing', 'watches', 'Watches', 11),
    ('fashion-clothing', 'sunglasses', 'Sunglasses', 12),
    ('fashion-clothing', 'kids-fashion', 'Kids Fashion', 13),
    ('fashion-clothing', 'sustainable-fashion', 'Sustainable Fashion', 14),
    ('fashion-clothing', 'designer-brands', 'Designer Brands', 15),
    ('fashion-clothing', 'other-fashion', 'Other Fashion', 16),

    ('food-beverages', 'snacks', 'Snacks', 1),
    ('food-beverages', 'healthy-snacks', 'Healthy Snacks', 2),
    ('food-beverages', 'beverages', 'Beverages', 3),
    ('food-beverages', 'coffee', 'Coffee', 4),
    ('food-beverages', 'tea', 'Tea', 5),
    ('food-beverages', 'packaged-foods', 'Packaged Foods', 6),
    ('food-beverages', 'organic-foods', 'Organic Foods', 7),
    ('food-beverages', 'spices', 'Spices', 8),
    ('food-beverages', 'indian-sweets', 'Indian Sweets', 9),
    ('food-beverages', 'bakery', 'Bakery', 10),
    ('food-beverages', 'ready-to-eat', 'Ready to Eat', 11),
    ('food-beverages', 'gourmet-food', 'Gourmet Food', 12),
    ('food-beverages', 'other-food', 'Other Food', 13),

    ('electronics', 'smartphones', 'Smartphones', 1),
    ('electronics', 'laptops', 'Laptops', 2),
    ('electronics', 'audio', 'Audio', 3),
    ('electronics', 'smartwatches', 'Smartwatches', 4),
    ('electronics', 'accessories', 'Accessories', 5),
    ('electronics', 'gaming', 'Gaming', 6),
    ('electronics', 'cameras', 'Cameras', 7),
    ('electronics', 'home-electronics', 'Home Electronics', 8),
    ('electronics', 'smart-home', 'Smart Home', 9),
    ('electronics', 'other-electronics', 'Other Electronics', 10),

    ('home-lifestyle', 'home-decor', 'Home Decor', 1),
    ('home-lifestyle', 'furniture', 'Furniture', 2),
    ('home-lifestyle', 'kitchen', 'Kitchen', 3),
    ('home-lifestyle', 'bedding', 'Bedding', 4),
    ('home-lifestyle', 'lighting', 'Lighting', 5),
    ('home-lifestyle', 'storage', 'Storage', 6),
    ('home-lifestyle', 'gardening', 'Gardening', 7),
    ('home-lifestyle', 'lifestyle-accessories', 'Lifestyle Accessories', 8),
    ('home-lifestyle', 'other-home', 'Other Home', 9),

    ('apps-software', 'ai-tools', 'AI Tools', 1),
    ('apps-software', 'productivity', 'Productivity', 2),
    ('apps-software', 'finance', 'Finance', 3),
    ('apps-software', 'marketing', 'Marketing', 4),
    ('apps-software', 'design', 'Design', 5),
    ('apps-software', 'developer-tools', 'Developer Tools', 6),
    ('apps-software', 'education', 'Education', 7),
    ('apps-software', 'health', 'Health', 8),
    ('apps-software', 'social-media', 'Social Media', 9),
    ('apps-software', 'business-software', 'Business Software', 10),
    ('apps-software', 'saas', 'SaaS', 11),
    ('apps-software', 'other-software', 'Other Software', 12),

    ('services', 'marketing-agencies', 'Marketing Agencies', 1),
    ('services', 'web-development', 'Web Development', 2),
    ('services', 'design-agencies', 'Design Agencies', 3),
    ('services', 'consulting', 'Consulting', 4),
    ('services', 'legal', 'Legal', 5),
    ('services', 'finance', 'Finance', 6),
    ('services', 'real-estate', 'Real Estate', 7),
    ('services', 'education', 'Education', 8),
    ('services', 'fitness', 'Fitness', 9),
    ('services', 'coaching', 'Coaching', 10),
    ('services', 'freelancers', 'Freelancers', 11),
    ('services', 'other-services', 'Other Services', 12),

    ('startups-brands', 'd2c', 'D2C', 1),
    ('startups-brands', 'consumer-brands', 'Consumer Brands', 2),
    ('startups-brands', 'technology', 'Technology', 3),
    ('startups-brands', 'fintech', 'Fintech', 4),
    ('startups-brands', 'healthtech', 'Healthtech', 5),
    ('startups-brands', 'edtech', 'Edtech', 6),
    ('startups-brands', 'foodtech', 'Foodtech', 7),
    ('startups-brands', 'fashion', 'Fashion', 8),
    ('startups-brands', 'beauty', 'Beauty', 9),
    ('startups-brands', 'real-estate', 'Real Estate', 10),
    ('startups-brands', 'media', 'Media', 11),
    ('startups-brands', 'other-startups', 'Other Startups', 12)
)
insert into public.subcategories (category_id, slug, name, description, display_order, active)
select categories.id,
       taxonomy.subcategory_slug,
       taxonomy.subcategory_name,
       taxonomy.subcategory_name || ' listings ranked by verified promotional spend.',
       taxonomy.display_order,
       true
from taxonomy
join public.categories as categories on categories.slug = taxonomy.category_slug
on conflict (category_id, slug) do update
set name = excluded.name,
    description = excluded.description,
    display_order = excluded.display_order,
    active = excluded.active,
    updated_at = now();

create table public.brands (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name text not null check (char_length(name) between 1 and 160),
  normalized_name text generated always as (
    lower(regexp_replace(btrim(name), '[[:space:]]+', ' ', 'g'))
  ) stored,
  description text check (description is null or char_length(description) <= 2000),
  logo_url text,
  website_url text,
  instagram_url text,
  verified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  search_document tsvector generated always as (
    to_tsvector('simple'::regconfig, coalesce(name, '') || ' ' || coalesce(description, ''))
  ) stored,
  unique (normalized_name)
);

alter table public.listings
  add column listing_type public.listing_type not null default 'website',
  add column subcategory_id uuid,
  add column brand_id uuid references public.brands(id) on delete set null,
  add column primary_image_url text,
  add column verified boolean not null default false,
  add column moderation_status public.listing_moderation_status not null default 'approved',
  add column moderation_reason text,
  add column moderated_at timestamptz,
  add column moderated_by text,
  add column legacy_migrated boolean not null default false,
  add column search_document tsvector generated always as (
    to_tsvector(
      'simple'::regconfig,
      coalesce(display_name, '') || ' ' || coalesce(description, '') || ' ' || coalesce(domain, '')
    )
  ) stored,
  add constraint listings_subcategory_category_fk
    foreign key (subcategory_id, category_id)
    references public.subcategories(id, category_id)
    on delete restrict,
  add constraint listings_moderation_reason_check
    check (moderation_reason is null or char_length(moderation_reason) <= 2000),
  add constraint listings_moderated_by_check
    check (moderated_by is null or char_length(btrim(moderated_by)) between 1 and 200);

-- Existing installations used UTC daily buckets. Shift them at the next India
-- midnight so no historical/current bucket is rewritten or double-counted;
-- fresh installations use India business dates immediately.
create table public.marketplace_runtime_settings (
  singleton boolean primary key default true check (singleton),
  india_daily_cutover_date date not null,
  created_at timestamptz not null default clock_timestamp()
);

insert into public.marketplace_runtime_settings (singleton, india_daily_cutover_date)
values (
  true,
  (clock_timestamp() at time zone 'Asia/Kolkata')::date
    + case when exists (select 1 from public.listings) then 1 else 0 end
);

create function public.marketplace_business_date(p_at_time timestamptz default clock_timestamp())
returns date
language sql
stable
security invoker
set search_path = ''
as $$
  select case
    when (p_at_time at time zone 'Asia/Kolkata')::date >= settings.india_daily_cutover_date
      then (p_at_time at time zone 'Asia/Kolkata')::date
    else (p_at_time at time zone 'UTC')::date
  end
  from public.marketplace_runtime_settings as settings
  where settings.singleton
$$;

-- Every row present before this migration is a legacy website. These flags keep
-- its spend, click history, visibility, and tie-break timestamp intact.
update public.listings
set listing_type = 'website',
    moderation_status = 'approved',
    legacy_migrated = true;

create table public.products (
  listing_id uuid primary key references public.listings(id) on delete cascade,
  product_name text not null check (char_length(product_name) between 1 and 160),
  brand_name text check (brand_name is null or char_length(brand_name) <= 160),
  long_description text check (long_description is null or char_length(long_description) <= 10000),
  product_image_url text check (product_image_url is null or char_length(btrim(product_image_url)) > 0),
  product_image_path text unique check (
    product_image_path is null
    or product_image_path ~* '^products/[A-Za-z0-9_-]{1,80}/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$'
  ),
  additional_images text[] not null default '{}'::text[] check (cardinality(additional_images) <= 8),
  product_url text,
  seller_url text,
  instagram_url text,
  amazon_url text,
  flipkart_url text,
  website_url text,
  contact_destination text,
  price bigint check (price is null or price >= 0),
  discounted_price bigint check (discounted_price is null or discounted_price >= 0),
  currency text not null default 'INR' check (currency = 'INR'),
  availability_status text check (availability_status is null or char_length(availability_status) <= 80),
  location text check (location is null or char_length(location) <= 160),
  shipping_india boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  search_document tsvector generated always as (
    to_tsvector(
      'simple'::regconfig,
      coalesce(product_name, '') || ' ' || coalesce(brand_name, '') || ' ' || coalesce(long_description, '')
    )
  ) stored,
  constraint products_discount_check check (
    discounted_price is null or price is null or discounted_price <= price
  ),
  constraint products_destination_check check (
    nullif(btrim(product_url), '') is not null
    or nullif(btrim(seller_url), '') is not null
    or nullif(btrim(instagram_url), '') is not null
    or nullif(btrim(amazon_url), '') is not null
    or nullif(btrim(flipkart_url), '') is not null
    or nullif(btrim(website_url), '') is not null
    or nullif(btrim(contact_destination), '') is not null
  )
);

create table public.storage_cleanup_queue (
  path text primary key check (
    path ~* '^products/[A-Za-z0-9_-]{1,80}/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$'
  ),
  bucket text not null default 'product-images' check (bucket = 'product-images'),
  queued_at timestamptz not null default clock_timestamp()
);

create table public.listing_submissions (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid references public.listings(id) on delete restrict,
  listing_type public.listing_type not null,
  category_id uuid not null references public.categories(id) on delete restrict,
  subcategory_id uuid,
  brand_id uuid references public.brands(id) on delete set null,
  submitter_email text not null check (char_length(btrim(submitter_email)) between 3 and 320),
  submitter_phone text check (submitter_phone is null or char_length(btrim(submitter_phone)) between 8 and 32),
  status public.listing_submission_status not null default 'draft',
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  internal_reason text check (internal_reason is null or char_length(internal_reason) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by text,
  constraint listing_submissions_subcategory_category_fk
    foreign key (subcategory_id, category_id)
    references public.subcategories(id, category_id)
    on delete restrict
);

create table public.pending_bids (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid references public.listings(id) on delete restrict,
  submission_id uuid not null references public.listing_submissions(id) on delete restrict,
  amount bigint not null check (amount > 0 and amount % 100 = 0),
  target_total bigint not null check (target_total > 0 and target_total % 100 = 0 and target_total >= amount),
  currency text not null default 'INR' check (currency = 'INR'),
  payment_method text not null default 'manual_upi' check (payment_method = 'manual_upi'),
  payment_reference text not null unique check (payment_reference ~ '^BID-[A-Z0-9]{6,20}$'),
  upi_reference text,
  normalized_upi_reference text,
  payer_name text check (payer_name is null or char_length(payer_name) <= 160),
  payer_email text not null check (char_length(btrim(payer_email)) between 3 and 320),
  payer_phone text check (payer_phone is null or char_length(btrim(payer_phone)) between 8 and 32),
  payer_upi_id text check (payer_upi_id is null or char_length(payer_upi_id) <= 320),
  screenshot_path text check (
    screenshot_path is null
    or screenshot_path ~ '^evidence/[A-Za-z0-9_-]{1,80}/[0-9a-fA-F-]{36}\.(jpg|png|webp)$'
  ),
  duplicate_reference boolean not null default false,
  status public.pending_bid_status not null default 'CREATED',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz,
  payment_submitted_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by text check (reviewed_by is null or char_length(btrim(reviewed_by)) between 1 and 200),
  rejection_reason text check (rejection_reason is null or char_length(rejection_reason) <= 2000),
  approved_payment_id uuid unique references public.payments(id) on delete restrict,
  constraint pending_bids_upi_reference_format_check check (
    normalized_upi_reference is null or normalized_upi_reference ~ '^[A-Z0-9]{8,35}$'
  ),
  constraint pending_bids_submitted_reference_check check (
    status not in ('PAYMENT_SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REFUNDED')
    or normalized_upi_reference is not null
  ),
  constraint pending_bids_approved_payment_check check (
    (status in ('APPROVED', 'REFUNDED') and approved_payment_id is not null)
    or (status not in ('APPROVED', 'REFUNDED') and approved_payment_id is null)
  )
);

alter table public.payments
  add column pending_bid_id uuid unique references public.pending_bids(id) on delete restrict,
  add constraint payments_manual_upi_compatibility_check check (
    provider <> 'manual_upi'
    or (
      currency = 'INR'
      and pending_bid_id is not null
      and provider_payment_id is not null
      and status in ('captured', 'refunded')
    )
  );

create table public.payment_audit_log (
  id bigint generated always as identity primary key,
  pending_bid_id uuid not null references public.pending_bids(id) on delete restrict,
  payment_id uuid references public.payments(id) on delete restrict,
  admin_identity text not null check (char_length(btrim(admin_identity)) between 1 and 200),
  action text not null check (action in ('APPROVE', 'REQUEST_REVIEW', 'REJECT', 'REFUND')),
  previous_status public.pending_bid_status not null,
  new_status public.pending_bid_status not null,
  amount bigint not null check (amount > 0),
  reason text not null check (char_length(btrim(reason)) between 1 and 2000),
  created_at timestamptz not null default clock_timestamp()
);

create table public.analytics_events (
  id bigint generated always as identity primary key,
  event_name text not null check (
    event_name in (
      'category_view',
      'product_detail_view',
      'outbound_product_click',
      'bid_initiated',
      'payment_submitted',
      'payment_approved',
      'payment_rejected',
      'payment_refunded'
    )
  ),
  listing_id uuid references public.listings(id) on delete set null,
  category_id uuid references public.categories(id) on delete set null,
  subcategory_id uuid references public.subcategories(id) on delete set null,
  actor_hash text check (actor_hash is null or char_length(actor_hash) <= 160),
  metadata jsonb not null default '{}'::jsonb check (
    jsonb_typeof(metadata) = 'object'
    and metadata::text !~* '"(upi_reference|utr|payer_name|payer_email|payer_phone|payer_upi_id|screenshot_path)"[[:space:]]*:'
  ),
  created_at timestamptz not null default now()
);

create index categories_search_idx on public.categories using gin (search_document);
create index subcategories_category_order_idx on public.subcategories (category_id, display_order, name) where active;
create index subcategories_search_idx on public.subcategories using gin (search_document);
create index brands_search_idx on public.brands using gin (search_document);
create index brands_verified_idx on public.brands (verified, name) where verified;
create index listings_marketplace_rank_idx
  on public.listings (listing_type, category_id, subcategory_id, all_time_total desc, rank_achieved_at asc)
  where status = 'active' and moderation_status = 'approved';
create index listings_marketplace_recent_idx
  on public.listings (created_at desc)
  where status = 'active' and moderation_status = 'approved';
create index listings_search_idx on public.listings using gin (search_document);
create unique index listings_one_active_brand_listing_idx
  on public.listings (brand_id)
  where listing_type = 'brand'
    and status = 'active'
    and moderation_status = 'approved'
    and all_time_total > 0
    and brand_id is not null;
create index products_search_idx on public.products using gin (search_document);
create index products_price_idx on public.products (coalesce(discounted_price, price));
create index listing_submissions_status_idx on public.listing_submissions (status, created_at desc);
create index pending_bids_status_created_idx on public.pending_bids (status, created_at desc);
create index pending_bids_payment_reference_idx on public.pending_bids (payment_reference);
create index pending_bids_upi_reference_idx on public.pending_bids (normalized_upi_reference)
  where normalized_upi_reference is not null;
create unique index pending_bids_approved_upi_reference_idx
  on public.pending_bids (normalized_upi_reference)
  where status = 'APPROVED' and normalized_upi_reference is not null;
create index payments_pending_bid_idx on public.payments (pending_bid_id) where pending_bid_id is not null;
create index payment_audit_pending_created_idx on public.payment_audit_log (pending_bid_id, created_at desc);
create index analytics_events_name_created_idx on public.analytics_events (event_name, created_at desc);
create index analytics_events_listing_created_idx on public.analytics_events (listing_id, created_at desc)
  where listing_id is not null;

-- Public product images can be read through their public Storage URL. Upload,
-- replacement, and deletion remain server-managed because no anon/authenticated
-- storage.objects policy is created. Payment evidence stays private and is read
-- only through short-lived signed URLs created by trusted server code.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('product-images', 'product-images', true, 4 * 1024 * 1024, array['image/jpeg', 'image/png', 'image/webp']),
  ('payment-screenshots', 'payment-screenshots', false, 4 * 1024 * 1024, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set name = excluded.name,
    public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.set_marketplace_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

create trigger categories_set_updated_at
before update on public.categories
for each row execute function public.set_marketplace_updated_at();

create trigger subcategories_set_updated_at
before update on public.subcategories
for each row execute function public.set_marketplace_updated_at();

create trigger brands_set_updated_at
before update on public.brands
for each row execute function public.set_marketplace_updated_at();

create trigger listings_set_marketplace_updated_at
before update on public.listings
for each row execute function public.set_marketplace_updated_at();

create trigger products_set_updated_at
before update on public.products
for each row execute function public.set_marketplace_updated_at();

create trigger listing_submissions_set_updated_at
before update on public.listing_submissions
for each row execute function public.set_marketplace_updated_at();

create trigger pending_bids_set_updated_at
before update on public.pending_bids
for each row execute function public.set_marketplace_updated_at();

create or replace function public.normalize_pending_bid_upi_reference()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.upi_reference is null or btrim(new.upi_reference) = '' then
    new.upi_reference := null;
    new.normalized_upi_reference := null;
    new.duplicate_reference := false;
    return new;
  end if;

  new.upi_reference := btrim(new.upi_reference);
  new.normalized_upi_reference := upper(
    regexp_replace(new.upi_reference, '[[:space:]-]+', '', 'g')
  );

  if new.normalized_upi_reference !~ '^[A-Z0-9]{8,35}$' then
    raise exception 'invalid_upi_reference' using errcode = '22023';
  end if;

  -- Serialize claims for the same normalized reference so concurrent evidence
  -- submissions cannot both be displayed to reviewers as non-duplicates.
  perform pg_advisory_xact_lock(hashtext('best_boli_upi:' || new.normalized_upi_reference));

  select exists (
    select 1
    from public.pending_bids as existing_bid
    where existing_bid.normalized_upi_reference = new.normalized_upi_reference
      and existing_bid.id is distinct from new.id
  )
  into new.duplicate_reference;

  return new;
end;
$$;

create trigger pending_bids_normalize_upi_reference
before insert or update of upi_reference on public.pending_bids
for each row execute function public.normalize_pending_bid_upi_reference();

create or replace function public.prevent_payment_audit_mutation()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception 'payment_audit_log_is_immutable' using errcode = '55000';
end;
$$;

create trigger payment_audit_log_immutable
before update or delete on public.payment_audit_log
for each row execute function public.prevent_payment_audit_mutation();

-- Existing callers pass the original first four named parameters. The two new
-- optional filters therefore extend the RPC without changing those call sites.
drop function public.get_leaderboard(text, text, integer, integer);

create function public.get_leaderboard(
  p_period text default 'all-time',
  p_category_slug text default null,
  p_limit integer default 50,
  p_offset integer default 0,
  p_listing_type public.listing_type default null,
  p_subcategory_slug text default null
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
  listing_type public.listing_type,
  subcategory_id uuid,
  brand_id uuid,
  primary_image_url text,
  verified boolean,
  moderation_status public.listing_moderation_status,
  legacy_migrated boolean,
  categories jsonb,
  subcategories jsonb,
  brands jsonb,
  products jsonb,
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
      listings.id,
      listings.canonical_key,
      listings.destination_url,
      listings.domain,
      listings.slug,
      listings.display_name,
      listings.description,
      listings.favicon_url,
      listings.category_id,
      listings.all_time_total,
      coalesce(daily.amount, 0)::bigint as today_total,
      listings.click_count,
      listings.created_at,
      listings.updated_at,
      listings.last_bid_at,
      listings.rank_achieved_at,
      listings.status,
      listings.listing_type,
      listings.subcategory_id,
      listings.brand_id,
      listings.primary_image_url,
      listings.verified,
      listings.moderation_status,
      listings.legacy_migrated,
      to_jsonb(categories) - 'search_document' as categories,
      case when subcategories.id is null then null else to_jsonb(subcategories) - 'search_document' end as subcategories,
      case when brands.id is null then null else to_jsonb(brands) - 'search_document' end as brands,
      case when products.listing_id is null then null else to_jsonb(products) - 'search_document' end as products,
      case when p_period = 'today' then coalesce(daily.amount, 0) else listings.all_time_total end::bigint as score,
      case
        when p_period = 'today' then coalesce(daily.first_payment_at, listings.rank_achieved_at)
        else listings.rank_achieved_at
      end as score_achieved_at
    from public.listings as listings
    join public.categories as categories on categories.id = listings.category_id and categories.active
    left join public.subcategories as subcategories
      on subcategories.id = listings.subcategory_id and subcategories.active
    left join public.brands as brands on brands.id = listings.brand_id
    left join public.products as products on products.listing_id = listings.id
    left join public.listing_daily_totals as daily
      on daily.listing_id = listings.id
     and daily.date_utc = public.marketplace_business_date(now())
    where listings.status = 'active'
      and listings.moderation_status = 'approved'
      and (listings.subcategory_id is null or subcategories.id is not null)
      and (listings.legacy_migrated or listings.all_time_total > 0)
      and (p_category_slug is null or categories.slug = p_category_slug)
      and (p_subcategory_slug is null or subcategories.slug = p_subcategory_slug)
      and (p_listing_type is null or listings.listing_type = p_listing_type)
  ), ranked as (
    select scored.*,
           row_number() over (order by score desc, score_achieved_at asc, id)::bigint as rank,
           count(*) over ()::bigint as total_count
    from scored
    where p_period <> 'today' or score > 0
  )
  select id, canonical_key, destination_url, domain, slug, display_name, description, favicon_url,
         category_id, all_time_total, today_total, click_count, created_at, updated_at, last_bid_at,
         rank_achieved_at, status, listing_type, subcategory_id, brand_id, primary_image_url, verified,
         moderation_status, legacy_migrated, categories, subcategories, brands, products, score, rank,
         total_count
  from ranked
  order by rank
  limit greatest(1, least(p_limit, 100))
  offset greatest(p_offset, 0);
$$;

drop function public.get_listing_stats(uuid);

create function public.get_listing_stats(p_listing_id uuid)
returns table (
  overall_rank bigint,
  total_entries bigint,
  category_rank bigint,
  total_in_category bigint,
  subcategory_rank bigint,
  total_in_subcategory bigint,
  type_rank bigint,
  total_in_type bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  with visible as (
    select listings.*
    from public.listings as listings
    join public.categories as categories on categories.id = listings.category_id and categories.active
    left join public.subcategories as subcategories
      on subcategories.id = listings.subcategory_id and subcategories.active
    where listings.status = 'active'
      and listings.moderation_status = 'approved'
      and (listings.subcategory_id is null or subcategories.id is not null)
      and (listings.legacy_migrated or listings.all_time_total > 0)
  ), target as (
    select * from visible where id = p_listing_id
  )
  select
    (select count(*) + 1 from visible as candidate
      where candidate.all_time_total > target.all_time_total
         or (candidate.all_time_total = target.all_time_total and candidate.rank_achieved_at < target.rank_achieved_at))::bigint,
    (select count(*) from visible)::bigint,
    (select count(*) + 1 from visible as candidate
      where candidate.category_id = target.category_id
        and (candidate.all_time_total > target.all_time_total
          or (candidate.all_time_total = target.all_time_total and candidate.rank_achieved_at < target.rank_achieved_at)))::bigint,
    (select count(*) from visible as candidate where candidate.category_id = target.category_id)::bigint,
    case when target.subcategory_id is null then null else
      (select count(*) + 1 from visible as candidate
        where candidate.subcategory_id = target.subcategory_id
          and (candidate.all_time_total > target.all_time_total
            or (candidate.all_time_total = target.all_time_total and candidate.rank_achieved_at < target.rank_achieved_at)))::bigint
    end,
    case when target.subcategory_id is null then 0 else
      (select count(*) from visible as candidate where candidate.subcategory_id = target.subcategory_id)::bigint
    end,
    (select count(*) + 1 from visible as candidate
      where candidate.listing_type = target.listing_type
        and (candidate.all_time_total > target.all_time_total
          or (candidate.all_time_total = target.all_time_total and candidate.rank_achieved_at < target.rank_achieved_at)))::bigint,
    (select count(*) from visible as candidate where candidate.listing_type = target.listing_type)::bigint
  from target;
$$;

create function public.get_marketplace_stats()
returns table (
  listing_count bigint,
  product_count bigint,
  brand_count bigint,
  total_verified_spend bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  with visible as (
    select listings.id, listings.listing_type, listings.brand_id, listings.verified, listings.all_time_total
    from public.listings as listings
    join public.categories as categories
      on categories.id = listings.category_id and categories.active
    left join public.subcategories as subcategories
      on subcategories.id = listings.subcategory_id and subcategories.active
    where listings.status = 'active'
      and listings.moderation_status = 'approved'
      and (listings.subcategory_id is null or subcategories.id is not null)
      and (listings.legacy_migrated or listings.all_time_total > 0)
  )
  select
    count(*)::bigint as listing_count,
    count(*) filter (where listing_type = 'product')::bigint as product_count,
    count(distinct case
      when brand_id is not null and (listing_type = 'brand' or verified) then brand_id
      when listing_type = 'brand' then id
      else null
    end)::bigint as brand_count,
    coalesce(sum(all_time_total), 0)::bigint as total_verified_spend
  from visible;
$$;

create function public.search_marketplace(
  p_query text default null,
  p_category_slug text default null,
  p_subcategory_slug text default null,
  p_listing_type public.listing_type default null,
  p_verified boolean default null,
  p_min_price bigint default null,
  p_max_price bigint default null,
  p_sort text default 'highest-bid',
  p_limit integer default 24,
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
  listing_type public.listing_type,
  subcategory_id uuid,
  brand_id uuid,
  primary_image_url text,
  verified boolean,
  moderation_status public.listing_moderation_status,
  legacy_migrated boolean,
  categories jsonb,
  subcategories jsonb,
  brands jsonb,
  products jsonb,
  score bigint,
  rank bigint,
  total_count bigint
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if p_sort not in ('highest-bid', 'today', 'trending', 'newest', 'most-clicked') then
    raise exception 'invalid_marketplace_sort' using errcode = '22023';
  end if;
  if p_min_price is not null and p_min_price < 0 then
    raise exception 'invalid_min_price' using errcode = '22023';
  end if;
  if p_max_price is not null and p_max_price < 0 then
    raise exception 'invalid_max_price' using errcode = '22023';
  end if;
  if p_min_price is not null and p_max_price is not null and p_min_price > p_max_price then
    raise exception 'invalid_price_range' using errcode = '22023';
  end if;

  return query
  with search_term as (
    select case
      when nullif(btrim(p_query), '') is null then null::tsquery
      else websearch_to_tsquery('simple'::regconfig, btrim(p_query))
    end as query
  ), recent_bids as (
    select payments.listing_id,
           sum(payments.amount)::bigint as recent_spend,
           count(*)::bigint as recent_bid_count
    from public.payments as payments
    where payments.status = 'captured'
      and payments.captured_at >= now() - interval '24 hours'
    group by payments.listing_id
  ), visible as (
    select
      listings.id,
      listings.canonical_key,
      listings.destination_url,
      listings.domain,
      listings.slug,
      listings.display_name,
      listings.description,
      listings.favicon_url,
      listings.category_id,
      listings.all_time_total,
      coalesce(daily.amount, 0)::bigint as today_total,
      listings.click_count,
      listings.created_at,
      listings.updated_at,
      listings.last_bid_at,
      listings.rank_achieved_at,
      listings.status,
      listings.listing_type,
      listings.subcategory_id,
      listings.brand_id,
      listings.primary_image_url,
      listings.verified,
      listings.moderation_status,
      listings.legacy_migrated,
      to_jsonb(category_row) - 'search_document' as categories,
      case when subcategory_row.id is null then null else to_jsonb(subcategory_row) - 'search_document' end as subcategories,
      case when brand_row.id is null then null else to_jsonb(brand_row) - 'search_document' end as brands,
      case when product_row.listing_id is null then null else to_jsonb(product_row) - 'search_document' end as products,
      product_row.price,
      product_row.discounted_price,
      coalesce(recent_bids.recent_spend, 0)::bigint as recent_spend,
      coalesce(recent_bids.recent_bid_count, 0)::bigint as recent_bid_count,
      listings.search_document as listing_search,
      category_row.search_document as category_search,
      subcategory_row.search_document as subcategory_search,
      brand_row.search_document as brand_search,
      product_row.search_document as product_search,
      row_number() over (
        order by listings.all_time_total desc, listings.rank_achieved_at asc, listings.id
      )::bigint as sponsored_rank
    from public.listings as listings
    join public.categories as category_row on category_row.id = listings.category_id and category_row.active
    left join public.subcategories as subcategory_row
      on subcategory_row.id = listings.subcategory_id and subcategory_row.active
    left join public.brands as brand_row on brand_row.id = listings.brand_id
    left join public.products as product_row on product_row.listing_id = listings.id
    left join public.listing_daily_totals as daily
      on daily.listing_id = listings.id
     and daily.date_utc = public.marketplace_business_date(now())
    left join recent_bids on recent_bids.listing_id = listings.id
    where listings.status = 'active'
      and listings.moderation_status = 'approved'
      and (listings.subcategory_id is null or subcategory_row.id is not null)
      and (listings.legacy_migrated or listings.all_time_total > 0)
  ), filtered as (
    select visible.*,
           case p_sort
             when 'today' then visible.today_total
             when 'trending' then visible.recent_spend + (visible.recent_bid_count * 10000) + least(visible.click_count, 1000000)
             when 'newest' then extract(epoch from visible.created_at)::bigint
             when 'most-clicked' then visible.click_count
             else visible.all_time_total
           end::bigint as result_score
    from visible
    cross join search_term
    where (p_category_slug is null or (visible.categories ->> 'slug') = p_category_slug)
      and (p_subcategory_slug is null or (visible.subcategories ->> 'slug') = p_subcategory_slug)
      and (p_listing_type is null or visible.listing_type = p_listing_type)
      and (p_verified is null or visible.verified = p_verified)
      and (
        p_min_price is null
        or coalesce(visible.discounted_price, visible.price) >= p_min_price
      )
      and (
        p_max_price is null
        or coalesce(visible.discounted_price, visible.price) <= p_max_price
      )
      and (
        search_term.query is null
        or visible.listing_search @@ search_term.query
        or visible.category_search @@ search_term.query
        or visible.subcategory_search @@ search_term.query
        or visible.brand_search @@ search_term.query
        or visible.product_search @@ search_term.query
      )
  ), counted as (
    select filtered.*, count(*) over ()::bigint as result_count
    from filtered
  )
  select counted.id, counted.canonical_key, counted.destination_url, counted.domain, counted.slug,
         counted.display_name, counted.description, counted.favicon_url, counted.category_id,
         counted.all_time_total, counted.today_total, counted.click_count, counted.created_at,
         counted.updated_at, counted.last_bid_at, counted.rank_achieved_at, counted.status,
         counted.listing_type, counted.subcategory_id, counted.brand_id, counted.primary_image_url,
         counted.verified, counted.moderation_status, counted.legacy_migrated, counted.categories,
         counted.subcategories, counted.brands, counted.products, counted.result_score,
         counted.sponsored_rank, counted.result_count
  from counted
  order by
    case when p_sort = 'highest-bid' then counted.all_time_total end desc,
    case when p_sort = 'today' then counted.today_total end desc,
    case when p_sort = 'trending' then counted.result_score end desc,
    case when p_sort = 'newest' then counted.created_at end desc,
    case when p_sort = 'most-clicked' then counted.click_count end desc,
    counted.all_time_total desc,
    counted.rank_achieved_at asc,
    counted.id
  limit greatest(1, least(p_limit, 100))
  offset greatest(p_offset, 0);
end;
$$;

create function public.create_marketplace_submission(
  p_payload jsonb,
  p_amount bigint,
  p_target_total bigint,
  p_payment_reference text,
  p_require_approval boolean
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_type_text text;
  v_listing_type public.listing_type;
  v_category_id uuid;
  v_subcategory_id uuid;
  v_brand_id uuid;
  v_listing_id uuid;
  v_submission_id uuid;
  v_pending_bid_id uuid;
  v_category_slug text;
  v_subcategory_slug text;
  v_slug text;
  v_brand_slug text;
  v_brand_name text;
  v_brand_canonical_name text;
  v_display_name text;
  v_description text;
  v_destination_url text;
  v_canonical_key text;
  v_primary_image_url text;
  v_product_image_path text;
  v_previous_product_image_path text;
  v_submitter_email text;
  v_submitter_phone text;
  v_payment_reference text;
  v_product_url text;
  v_contact_destination text;
  v_price bigint;
  v_discounted_price bigint;
  v_additional_images text[] := '{}'::text[];
  v_moderation_status public.listing_moderation_status;
  v_existing_listing public.listings%rowtype;
  v_now timestamptz := clock_timestamp();
begin
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'invalid_submission_payload' using errcode = '22023';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount % 100 <> 0 then
    raise exception 'invalid_bid_amount' using errcode = '22023';
  end if;
  if p_target_total is null or p_target_total <> p_amount or p_target_total % 100 <> 0 then
    raise exception 'invalid_new_listing_target_total' using errcode = '22023';
  end if;

  v_payment_reference := upper(btrim(coalesce(p_payment_reference, '')));
  if v_payment_reference !~ '^BID-[A-Z0-9]{6,20}$' then
    raise exception 'invalid_payment_reference' using errcode = '22023';
  end if;

  v_type_text := lower(btrim(coalesce(p_payload ->> 'listing_type', '')));
  if v_type_text not in ('brand', 'product', 'website', 'app', 'service', 'creator', 'other') then
    raise exception 'invalid_listing_type' using errcode = '22023';
  end if;
  v_listing_type := v_type_text::public.listing_type;

  if nullif(btrim(p_payload ->> 'category_id'), '') is not null then
    if btrim(p_payload ->> 'category_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
      raise exception 'invalid_category_id' using errcode = '22023';
    end if;
    select categories.id into v_category_id
    from public.categories as categories
    where categories.id = (btrim(p_payload ->> 'category_id'))::uuid
      and categories.active
    for share;
  else
    v_category_slug := lower(btrim(coalesce(p_payload ->> 'category_slug', '')));
    select categories.id into v_category_id
    from public.categories as categories
    where categories.slug = v_category_slug and categories.active
    for share;
  end if;
  if v_category_id is null then
    raise exception 'invalid_or_inactive_category' using errcode = '22023';
  end if;

  if nullif(btrim(p_payload ->> 'subcategory_id'), '') is not null then
    if btrim(p_payload ->> 'subcategory_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
      raise exception 'invalid_subcategory_id' using errcode = '22023';
    end if;
    select subcategories.id into v_subcategory_id
    from public.subcategories as subcategories
    where subcategories.id = (btrim(p_payload ->> 'subcategory_id'))::uuid
      and subcategories.category_id = v_category_id
      and subcategories.active
    for share;
  else
    v_subcategory_slug := nullif(lower(btrim(p_payload ->> 'subcategory_slug')), '');
    if v_subcategory_slug is not null then
      select subcategories.id into v_subcategory_id
      from public.subcategories as subcategories
      where subcategories.category_id = v_category_id
        and subcategories.slug = v_subcategory_slug
        and subcategories.active
      for share;
    end if;
  end if;
  if v_listing_type = 'product' and v_subcategory_id is null then
    raise exception 'product_subcategory_required' using errcode = '22023';
  end if;
  if (
    nullif(btrim(p_payload ->> 'subcategory_id'), '') is not null
    or nullif(btrim(p_payload ->> 'subcategory_slug'), '') is not null
  ) and v_subcategory_id is null then
    raise exception 'invalid_or_inactive_subcategory' using errcode = '22023';
  end if;

  v_slug := lower(btrim(coalesce(p_payload ->> 'slug', '')));
  if v_slug !~ '^[a-z0-9-]+$' then
    raise exception 'invalid_listing_slug' using errcode = '22023';
  end if;

  v_brand_name := nullif(btrim(p_payload ->> 'brand_name'), '');
  if v_listing_type = 'brand' and v_brand_name is null then
    v_brand_name := nullif(btrim(p_payload ->> 'display_name'), '');
  end if;
  if v_listing_type = 'brand' and v_brand_name is null then
    raise exception 'brand_name_required' using errcode = '22023';
  end if;
  if v_brand_name is not null and char_length(v_brand_name) > 160 then
    raise exception 'invalid_brand_name' using errcode = '22023';
  end if;

  if v_brand_name is not null then
    v_brand_canonical_name := initcap(lower(regexp_replace(v_brand_name, '[[:space:]]+', ' ', 'g')));
    v_brand_slug := coalesce(
      nullif(
        btrim(
          regexp_replace(
            lower(regexp_replace(v_brand_name, '[''’]', '', 'g')),
            '[^a-z0-9]+',
            '-',
            'g'
          ),
          '-'
        ),
        ''
      ),
      'brand'
    ) || '-' || substring(md5(lower(regexp_replace(v_brand_name, '[[:space:]]+', ' ', 'g'))) from 1 for 8);

    -- Anonymous submissions can create only a deterministic neutral identity.
    -- They cannot choose a shared slug, preserve poisoned casing, or write
    -- profile metadata. Trusted brand moderation may restore intentional case.
    -- The no-op conflict update takes a row lock and returns the canonical brand
    -- atomically, so orphan cleanup cannot race the following listing insert.
    insert into public.brands as canonical_brand (slug, name)
    values (
      v_brand_slug,
      v_brand_canonical_name
    )
    on conflict (normalized_name) do update
    set name = canonical_brand.name
    returning id into v_brand_id;
  end if;

  v_display_name := case
    when v_listing_type = 'product' then coalesce(
      nullif(btrim(p_payload ->> 'product_name'), ''),
      nullif(btrim(p_payload ->> 'display_name'), '')
    )
    when v_listing_type = 'brand' then v_brand_name
    else nullif(btrim(p_payload ->> 'display_name'), '')
  end;
  if v_display_name is null or char_length(v_display_name) > 120 then
    raise exception 'invalid_display_name' using errcode = '22023';
  end if;

  v_description := nullif(btrim(p_payload ->> 'short_description'), '');
  if v_description is null then
    v_description := nullif(btrim(p_payload ->> 'description'), '');
  end if;
  if v_description is not null and char_length(v_description) > 280 then
    raise exception 'short_description_too_long' using errcode = '22023';
  end if;

  v_product_url := nullif(btrim(p_payload ->> 'product_url'), '');
  v_contact_destination := nullif(btrim(p_payload ->> 'contact_destination'), '');
  v_destination_url := coalesce(
    nullif(btrim(p_payload ->> 'destination_url'), ''),
    v_product_url,
    nullif(btrim(p_payload ->> 'seller_url'), ''),
    nullif(btrim(p_payload ->> 'amazon_url'), ''),
    nullif(btrim(p_payload ->> 'flipkart_url'), ''),
    nullif(btrim(p_payload ->> 'website_url'), ''),
    nullif(btrim(p_payload ->> 'instagram_url'), ''),
    v_contact_destination
  );
  if v_destination_url is null
     or v_destination_url !~* '^(https?://|mailto:|tel:)' then
    raise exception 'valid_destination_required' using errcode = '22023';
  end if;

  v_primary_image_url := coalesce(
    nullif(btrim(p_payload ->> 'product_image_url'), ''),
    nullif(btrim(p_payload ->> 'primary_image_url'), ''),
    nullif(btrim(p_payload ->> 'brand_logo_url'), '')
  );
  if v_listing_type = 'product' and v_primary_image_url is null then
    raise exception 'product_primary_image_required' using errcode = '22023';
  end if;
  v_product_image_path := nullif(btrim(p_payload ->> 'product_image_path'), '');
  if v_listing_type = 'product' and (
    v_product_image_path is null
    or v_product_image_path !~* '^products/[A-Za-z0-9_-]{1,80}/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$'
    or position(v_product_image_path in v_primary_image_url) = 0
  ) then
    raise exception 'invalid_product_image_provenance' using errcode = '22023';
  end if;

  v_submitter_email := lower(btrim(coalesce(p_payload ->> 'submitter_email', '')));
  if v_submitter_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
     or char_length(v_submitter_email) > 320 then
    raise exception 'invalid_submitter_email' using errcode = '22023';
  end if;
  v_submitter_phone := nullif(btrim(p_payload ->> 'submitter_phone'), '');

  v_canonical_key := nullif(btrim(p_payload ->> 'canonical_key'), '');
  if v_canonical_key is null then
    v_canonical_key := v_type_text || ':' || v_slug;
  end if;

  if p_payload ? 'additional_images' then
    if jsonb_typeof(p_payload -> 'additional_images') <> 'array' then
      raise exception 'additional_images_must_be_array' using errcode = '22023';
    end if;
    select coalesce(array_agg(image_url), '{}'::text[])
    into v_additional_images
    from jsonb_array_elements_text(p_payload -> 'additional_images') as image_values(image_url);
    if cardinality(v_additional_images) > 8 then
      raise exception 'too_many_additional_images' using errcode = '22023';
    end if;
  end if;

  if nullif(btrim(p_payload ->> 'price'), '') is not null then
    if btrim(p_payload ->> 'price') !~ '^\d+$' then
      raise exception 'invalid_product_price' using errcode = '22023';
    end if;
    v_price := (btrim(p_payload ->> 'price'))::bigint;
  end if;
  if nullif(btrim(p_payload ->> 'discounted_price'), '') is not null then
    if btrim(p_payload ->> 'discounted_price') !~ '^\d+$' then
      raise exception 'invalid_discounted_price' using errcode = '22023';
    end if;
    v_discounted_price := (btrim(p_payload ->> 'discounted_price'))::bigint;
  end if;
  if v_price is not null and v_discounted_price is not null and v_discounted_price > v_price then
    raise exception 'discounted_price_exceeds_price' using errcode = '22023';
  end if;

  v_moderation_status := case
    when coalesce(p_require_approval, true) then 'pending'::public.listing_moderation_status
    else 'approved'::public.listing_moderation_status
  end;

  select candidate.* into v_existing_listing
  from public.listings as candidate
  where candidate.canonical_key = v_canonical_key
  for update;

  if found then
    if v_existing_listing.legacy_migrated
       or v_existing_listing.all_time_total > 0
       or exists (
         select 1 from public.payments as prior_payment
         where prior_payment.listing_id = v_existing_listing.id
           and prior_payment.status = 'captured'
       ) then
      raise exception 'listing_already_exists_use_boost' using errcode = '23505';
    end if;
    update public.pending_bids
    set status = 'EXPIRED', updated_at = v_now
    where listing_id = v_existing_listing.id
      and status in ('CREATED', 'AWAITING_PAYMENT')
      and expires_at <= v_now;

    if exists (
      select 1 from public.pending_bids as claimed_bid
      where claimed_bid.listing_id = v_existing_listing.id
        and claimed_bid.status in ('PAYMENT_SUBMITTED', 'UNDER_REVIEW')
    ) then
      raise exception 'listing_payment_under_review' using errcode = '55000';
    end if;
    if exists (
      select 1 from public.pending_bids as active_bid
      where active_bid.listing_id = v_existing_listing.id
        and active_bid.status in ('CREATED', 'AWAITING_PAYMENT')
    ) then
      raise exception 'listing_payment_intent_active' using errcode = '55000';
    end if;

    v_listing_id := v_existing_listing.id;
    select products.product_image_path into v_previous_product_image_path
    from public.products as products
    where products.listing_id = v_listing_id;

    update public.listings
    set destination_url = v_destination_url,
        domain = nullif(btrim(p_payload ->> 'domain'), ''),
        display_name = v_display_name,
        description = v_description,
        favicon_url = nullif(btrim(p_payload ->> 'favicon_url'), ''),
        category_id = v_category_id,
        listing_type = v_listing_type,
        subcategory_id = v_subcategory_id,
        brand_id = v_brand_id,
        primary_image_url = v_primary_image_url,
        verified = false,
        moderation_status = v_moderation_status,
        moderation_reason = null,
        status = 'active',
        updated_at = v_now
    where id = v_listing_id;
  else
    insert into public.listings (
      canonical_key, destination_url, domain, slug, display_name, description, favicon_url,
      category_id, listing_type, subcategory_id, brand_id, primary_image_url, verified,
      moderation_status, legacy_migrated, status
    )
    values (
      v_canonical_key,
      v_destination_url,
      nullif(btrim(p_payload ->> 'domain'), ''),
      v_slug,
      v_display_name,
      v_description,
      nullif(btrim(p_payload ->> 'favicon_url'), ''),
      v_category_id,
      v_listing_type,
      v_subcategory_id,
      v_brand_id,
      v_primary_image_url,
      false,
      v_moderation_status,
      false,
      'active'
    )
    returning id into v_listing_id;
  end if;

  if v_listing_type = 'product' then
    insert into public.products (
      listing_id, product_name, brand_name, long_description, product_image_url, product_image_path,
      additional_images, product_url, seller_url, instagram_url, amazon_url,
      flipkart_url, website_url, contact_destination, price, discounted_price,
      currency, availability_status, location, shipping_india
    )
    values (
      v_listing_id,
      v_display_name,
      v_brand_name,
      nullif(btrim(p_payload ->> 'long_description'), ''),
      v_primary_image_url,
      v_product_image_path,
      v_additional_images,
      coalesce(v_product_url, case when v_destination_url ~* '^https?://' then v_destination_url end),
      nullif(btrim(p_payload ->> 'seller_url'), ''),
      nullif(btrim(p_payload ->> 'instagram_url'), ''),
      nullif(btrim(p_payload ->> 'amazon_url'), ''),
      nullif(btrim(p_payload ->> 'flipkart_url'), ''),
      nullif(btrim(p_payload ->> 'website_url'), ''),
      v_contact_destination,
      v_price,
      v_discounted_price,
      'INR',
      nullif(btrim(p_payload ->> 'availability_status'), ''),
      nullif(btrim(p_payload ->> 'location'), ''),
      coalesce((p_payload ->> 'shipping_india')::boolean, true)
    )
    on conflict (listing_id) do update
    set product_name = excluded.product_name,
        brand_name = excluded.brand_name,
        long_description = excluded.long_description,
        product_image_url = excluded.product_image_url,
        product_image_path = excluded.product_image_path,
        additional_images = excluded.additional_images,
        product_url = excluded.product_url,
        seller_url = excluded.seller_url,
        instagram_url = excluded.instagram_url,
        amazon_url = excluded.amazon_url,
        flipkart_url = excluded.flipkart_url,
        website_url = excluded.website_url,
        contact_destination = excluded.contact_destination,
        price = excluded.price,
        discounted_price = excluded.discounted_price,
        availability_status = excluded.availability_status,
        location = excluded.location,
        shipping_india = excluded.shipping_india,
        updated_at = v_now;

    if v_previous_product_image_path is not null
       and v_previous_product_image_path <> v_product_image_path then
      insert into public.storage_cleanup_queue (path)
      values (v_previous_product_image_path)
      on conflict (path) do nothing;
    end if;
  end if;

  insert into public.listing_submissions (
    listing_id, listing_type, category_id, subcategory_id, brand_id, submitter_email,
    submitter_phone, status, payload
  )
  values (
    v_listing_id, v_listing_type, v_category_id, v_subcategory_id, v_brand_id,
    v_submitter_email, v_submitter_phone, 'payment_pending', p_payload
  )
  returning id into v_submission_id;

  insert into public.pending_bids (
    listing_id, submission_id, amount, target_total, currency, payment_method,
    payment_reference, payer_email, payer_phone, status, expires_at
  )
  values (
    v_listing_id, v_submission_id, p_amount, p_target_total, 'INR', 'manual_upi',
    v_payment_reference, v_submitter_email, v_submitter_phone, 'AWAITING_PAYMENT', v_now + interval '24 hours'
  )
  returning id into v_pending_bid_id;

  insert into public.analytics_events (
    event_name, listing_id, category_id, subcategory_id, metadata
  )
  values (
    'bid_initiated', v_listing_id, v_category_id, v_subcategory_id,
    jsonb_build_object('amount', p_amount, 'listing_type', v_listing_type)
  );

  return jsonb_build_object(
    'listing_id', v_listing_id,
    'submission_id', v_submission_id,
    'pending_bid_id', v_pending_bid_id,
    'payment_reference', v_payment_reference,
    'brand_id', v_brand_id,
    'moderation_status', v_moderation_status
  );
end;
$$;

create function public.finalize_product_image_claim(
  p_listing_id uuid,
  p_submission_id uuid,
  p_expected_path text,
  p_final_path text,
  p_final_url text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_product public.products%rowtype;
begin
  if p_final_path !~* '^products/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$'
     or position(p_listing_id::text in p_final_path) = 0
     or position(p_final_path in coalesce(p_final_url, '')) = 0 then
    raise exception 'invalid_final_product_image' using errcode = '22023';
  end if;

  select products.* into v_product
  from public.products as products
  where products.listing_id = p_listing_id
  for update;
  if not found then
    raise exception 'product_not_found' using errcode = 'P0002';
  end if;
  perform 1 from public.listing_submissions as submissions
  where submissions.id = p_submission_id and submissions.listing_id = p_listing_id
  for update;
  if not found then
    raise exception 'listing_submission_not_found' using errcode = 'P0002';
  end if;
  if v_product.product_image_path = p_final_path and v_product.product_image_url = p_final_url then
    return jsonb_build_object('duplicate', true);
  end if;
  if v_product.product_image_path <> p_expected_path then
    raise exception 'product_image_claim_mismatch' using errcode = '55000';
  end if;

  update public.products
  set product_image_path = p_final_path,
      product_image_url = p_final_url,
      updated_at = clock_timestamp()
  where listing_id = p_listing_id;
  update public.listings
  set primary_image_url = p_final_url,
      updated_at = clock_timestamp()
  where id = p_listing_id;
  update public.listing_submissions
  set payload = jsonb_set(
        jsonb_set(payload, '{product_image_path}', to_jsonb(p_final_path), true),
        '{product_image_url}', to_jsonb(p_final_url), true
      ),
      updated_at = clock_timestamp()
  where id = p_submission_id;
  return jsonb_build_object('duplicate', false);
end;
$$;

create function public.queue_abandoned_marketplace_drafts(
  p_grace interval default interval '7 days'
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_listing_ids uuid[] := '{}'::uuid[];
  v_now timestamptz := clock_timestamp();
begin
  if p_grace < interval '1 day' or p_grace > interval '90 days' then
    raise exception 'invalid_draft_cleanup_grace' using errcode = '22023';
  end if;

  update public.pending_bids
  set status = 'EXPIRED', updated_at = v_now
  where status in ('CREATED', 'AWAITING_PAYMENT')
    and expires_at <= v_now;

  select coalesce(array_agg(candidate.id), '{}'::uuid[])
  into v_listing_ids
  from (
    select listings.id
    from public.listings as listings
    where not listings.legacy_migrated
      and listings.all_time_total = 0
      and listings.created_at < v_now - p_grace
      and exists (
        select 1 from public.pending_bids as candidate_bid
        where candidate_bid.listing_id = listings.id
      )
      and not exists (
        select 1 from public.pending_bids as live_bid
        where live_bid.listing_id = listings.id
          and live_bid.status not in ('EXPIRED', 'REJECTED')
      )
      and not exists (
        select 1 from public.payments as listing_payment
        where listing_payment.listing_id = listings.id
      )
      and not exists (
        select 1
        from public.payment_audit_log as audit
        join public.pending_bids as audited_bid on audited_bid.id = audit.pending_bid_id
        where audited_bid.listing_id = listings.id
          and audited_bid.status <> 'REJECTED'
      )
    order by listings.created_at
    for update skip locked
    limit 250
  ) as candidate;

  insert into public.storage_cleanup_queue (path)
  select products.product_image_path
  from public.products as products
  where products.listing_id = any(v_listing_ids)
    and products.product_image_path is not null
  on conflict (path) do nothing;

  -- Rejected claims retain their immutable payment/audit evidence but release
  -- the public listing identity. Unaudited expired drafts can be removed fully.
  update public.pending_bids as bids
  set listing_id = null,
      updated_at = v_now
  where bids.listing_id = any(v_listing_ids)
    and exists (
      select 1 from public.payment_audit_log as audit
      where audit.pending_bid_id = bids.id
    );

  delete from public.pending_bids where listing_id = any(v_listing_ids);

  update public.listing_submissions as submissions
  set listing_id = null,
      brand_id = null,
      updated_at = v_now
  where submissions.listing_id = any(v_listing_ids)
    and exists (
      select 1 from public.pending_bids as retained_bid
      where retained_bid.submission_id = submissions.id
    );

  delete from public.listing_submissions where listing_id = any(v_listing_ids);
  delete from public.listings where id = any(v_listing_ids);

  -- Brand rows are shared identities. Remove only unverified identities that
  -- are no longer referenced, while skipping any row locked by a concurrent
  -- submission's atomic brand upsert.
  delete from public.brands as brands
  using (
    select candidate_brand.id
    from public.brands as candidate_brand
    where not candidate_brand.verified
      and not exists (
        select 1 from public.listings as brand_listing
        where brand_listing.brand_id = candidate_brand.id
      )
    order by candidate_brand.created_at
    for update skip locked
    limit 250
  ) as orphan_brand
  where brands.id = orphan_brand.id;

  return cardinality(v_listing_ids);
end;
$$;

-- Storage uploads and PostgREST commits are separate systems. Expose only
-- aged private evidence objects that no payment intent references so the
-- authenticated cron can safely remove definitive orphans in bounded batches.
create function public.get_orphaned_payment_evidence(
  p_older_than interval default interval '24 hours',
  p_limit integer default 1000
)
returns table(path text)
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_older_than < interval '1 hour' or p_older_than > interval '30 days' then
    raise exception 'invalid_evidence_retention_window' using errcode = '22023';
  end if;
  if p_limit is null or p_limit not between 1 and 1000 then
    raise exception 'invalid_evidence_cleanup_limit' using errcode = '22023';
  end if;

  return query
  select objects.name::text
  from storage.objects as objects
  where objects.bucket_id = 'payment-screenshots'
    and objects.name ~* '^evidence/[A-Za-z0-9_-]{1,80}/[0-9a-f-]{36}\.(jpg|png|webp)$'
    and objects.created_at < clock_timestamp() - p_older_than
    and not exists (
      select 1
      from public.pending_bids as bids
      where bids.screenshot_path = objects.name
    )
  order by objects.created_at, objects.name
  limit p_limit;
end;
$$;

create function public.create_marketplace_boost(
  p_listing_id uuid,
  p_submitter_email text,
  p_submitter_phone text,
  p_amount bigint,
  p_target_total bigint,
  p_payment_reference text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_listing public.listings%rowtype;
  v_submission_id uuid;
  v_pending_bid_id uuid;
  v_email text;
  v_phone text;
  v_reference text;
begin
  v_email := lower(btrim(coalesce(p_submitter_email, '')));
  v_phone := nullif(btrim(p_submitter_phone), '');
  v_reference := upper(btrim(coalesce(p_payment_reference, '')));
  if v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
     or char_length(v_email) > 320 then
    raise exception 'invalid_submitter_email' using errcode = '22023';
  end if;
  if v_phone is not null and char_length(v_phone) not between 8 and 32 then
    raise exception 'invalid_submitter_phone' using errcode = '22023';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount % 100 <> 0
     or p_target_total is null or p_target_total <= 0 or p_target_total % 100 <> 0 then
    raise exception 'invalid_boost_amount' using errcode = '22023';
  end if;
  if v_reference !~ '^BID-[A-Z0-9]{6,20}$' then
    raise exception 'invalid_payment_reference' using errcode = '22023';
  end if;

  select candidate.*
  into v_listing
  from public.listings as candidate
  where candidate.id = p_listing_id
  for update;
  if not found
     or v_listing.status <> 'active'
     or v_listing.moderation_status <> 'approved'
     or (not v_listing.legacy_migrated and v_listing.all_time_total <= 0) then
    raise exception 'listing_not_boostable' using errcode = 'P0002';
  end if;
  perform 1 from public.categories as categories
  where categories.id = v_listing.category_id and categories.active
  for share;
  if not found then
    raise exception 'listing_category_inactive' using errcode = '55000';
  end if;
  if v_listing.subcategory_id is not null then
    perform 1 from public.subcategories as subcategories
    where subcategories.id = v_listing.subcategory_id
      and subcategories.category_id = v_listing.category_id
      and subcategories.active
    for share;
    if not found then
      raise exception 'listing_subcategory_inactive' using errcode = '55000';
    end if;
  end if;
  if p_target_total <> v_listing.all_time_total + p_amount then
    raise exception 'boost_target_amount_mismatch' using errcode = '22023';
  end if;

  insert into public.listing_submissions (
    listing_id, listing_type, category_id, subcategory_id, brand_id,
    submitter_email, submitter_phone, status, payload
  )
  values (
    v_listing.id, v_listing.listing_type, v_listing.category_id, v_listing.subcategory_id,
    v_listing.brand_id, v_email, v_phone, 'payment_pending',
    jsonb_build_object('boost', true, 'listing_id', v_listing.id, 'target_total', p_target_total)
  )
  returning id into v_submission_id;

  insert into public.pending_bids (
    listing_id, submission_id, amount, target_total, currency, payment_method,
    payment_reference, payer_email, payer_phone, status, expires_at
  )
  values (
    v_listing.id, v_submission_id, p_amount, p_target_total, 'INR', 'manual_upi',
    v_reference, v_email, v_phone, 'AWAITING_PAYMENT', clock_timestamp() + interval '24 hours'
  )
  returning id into v_pending_bid_id;

  insert into public.analytics_events (event_name, listing_id, category_id, subcategory_id, metadata)
  values (
    'bid_initiated', v_listing.id, v_listing.category_id, v_listing.subcategory_id,
    jsonb_build_object('amount', p_amount, 'listing_type', v_listing.listing_type, 'boost', true)
  );

  return jsonb_build_object(
    'listing_id', v_listing.id,
    'submission_id', v_submission_id,
    'pending_bid_id', v_pending_bid_id,
    'payment_reference', v_reference
  );
end;
$$;

create function public.approve_manual_upi_bid(
  p_pending_bid_id uuid,
  p_admin_identity text,
  p_reason text default 'Manual UPI payment verified against the merchant account.'
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_bid public.pending_bids%rowtype;
  v_listing public.listings%rowtype;
  v_submission_status public.listing_submission_status;
  v_payment_id uuid;
  v_new_total bigint;
  v_rank bigint;
  v_credit_ranking boolean := true;
  v_requires_refund boolean := false;
  v_ineligible_reason text;
  v_now timestamptz := clock_timestamp();
  v_business_date date := public.marketplace_business_date(v_now);
  v_admin_identity text := btrim(coalesce(p_admin_identity, ''));
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if char_length(v_admin_identity) not between 1 and 200 then
    raise exception 'admin_identity_required' using errcode = '22023';
  end if;
  if char_length(v_reason) not between 1 and 2000 then
    raise exception 'approval_reason_required' using errcode = '22023';
  end if;

  select * into v_bid
  from public.pending_bids
  where id = p_pending_bid_id
  for update;
  if not found then
    raise exception 'pending_bid_not_found' using errcode = 'P0002';
  end if;

  if v_bid.status = 'APPROVED' then
    select listings.all_time_total into v_new_total
    from public.listings as listings
    where listings.id = v_bid.listing_id;
    select stats.overall_rank into v_rank
    from public.get_listing_stats(v_bid.listing_id) as stats;
    select
      coalesce(payments.raw_metadata ->> 'ranking_credited', 'true') <> 'false',
      coalesce(payments.raw_metadata ->> 'requires_refund' = 'true', false),
      payments.raw_metadata ->> 'capture_ineligible_reason'
    into v_credit_ranking, v_requires_refund, v_ineligible_reason
    from public.payments as payments
    where payments.id = v_bid.approved_payment_id;
    return jsonb_build_object(
      'duplicate', true,
      'pending_bid_id', v_bid.id,
      'payment_id', v_bid.approved_payment_id,
      'listing_id', v_bid.listing_id,
      'new_total', v_new_total,
      'rank', coalesce(v_rank, 0),
      'ranking_credited', coalesce(v_credit_ranking, true),
      'requires_refund', coalesce(v_requires_refund, not coalesce(v_credit_ranking, true)),
      'reason', v_ineligible_reason,
      'visible', exists (
        select 1
        from public.listings as visible_listing
        join public.categories as visible_category
          on visible_category.id = visible_listing.category_id and visible_category.active
        left join public.subcategories as visible_subcategory
          on visible_subcategory.id = visible_listing.subcategory_id and visible_subcategory.active
        where visible_listing.id = v_bid.listing_id
          and visible_listing.status = 'active'
          and visible_listing.moderation_status = 'approved'
          and visible_listing.all_time_total > 0
          and (visible_listing.subcategory_id is null or visible_subcategory.id is not null)
      )
    );
  end if;
  if v_bid.status not in ('PAYMENT_SUBMITTED', 'UNDER_REVIEW') then
    raise exception 'pending_bid_not_reviewable' using errcode = '55000';
  end if;
  if v_bid.payment_method <> 'manual_upi' or v_bid.currency <> 'INR'
     or v_bid.amount <= 0 or v_bid.amount % 100 <> 0 then
    raise exception 'invalid_pending_bid_amount' using errcode = '22023';
  end if;
  if v_bid.normalized_upi_reference is null then
    raise exception 'upi_reference_required' using errcode = '22023';
  end if;
  if v_bid.listing_id is null then
    raise exception 'pending_bid_listing_required' using errcode = '23502';
  end if;

  if exists (
    select 1
    from public.pending_bids as approved_bid
    where approved_bid.normalized_upi_reference = v_bid.normalized_upi_reference
      and approved_bid.status in ('APPROVED', 'REFUNDED')
      and approved_bid.id <> v_bid.id
  ) or exists (
    select 1
    from public.payments as existing_payment
    where existing_payment.provider = 'manual_upi'
      and existing_payment.provider_payment_id = v_bid.normalized_upi_reference
  ) then
    raise exception 'duplicate_upi_reference' using errcode = '23505';
  end if;

  select submissions.status into v_submission_status
  from public.listing_submissions as submissions
  where submissions.id = v_bid.submission_id
  for update;
  if not found then
    raise exception 'invalid_listing_submission' using errcode = '55000';
  end if;
  if v_submission_status = 'rejected' then
    v_credit_ranking := false;
    v_ineligible_reason := 'submission_rejected';
  end if;

  perform pg_advisory_xact_lock(hashtext('best_boli_rank'));

  select * into v_listing
  from public.listings
  where id = v_bid.listing_id
  for update;
  if not found then
    raise exception 'listing_not_found' using errcode = 'P0002';
  elsif v_credit_ranking and v_listing.status <> 'active' then
    v_credit_ranking := false;
    v_ineligible_reason := 'listing_inactive';
  elsif v_credit_ranking and v_listing.moderation_status = 'rejected' then
    v_credit_ranking := false;
    v_ineligible_reason := 'listing_rejected';
  end if;
  if v_credit_ranking then
    perform 1 from public.categories as categories
    where categories.id = v_listing.category_id and categories.active
    for share;
    if not found then
      v_credit_ranking := false;
      v_ineligible_reason := 'listing_category_inactive';
    end if;
  end if;
  if v_credit_ranking and v_listing.subcategory_id is not null then
    perform 1 from public.subcategories as subcategories
    where subcategories.id = v_listing.subcategory_id
      and subcategories.category_id = v_listing.category_id
      and subcategories.active
    for share;
    if not found then
      v_credit_ranking := false;
      v_ineligible_reason := 'listing_subcategory_inactive';
    end if;
  end if;

  -- Multiple zero-spend brand drafts may legitimately reach moderation before
  -- either one is paid. Serialize approval above, then preserve the verified
  -- money record without ranking a second placement for the same brand.
  if v_credit_ranking and v_listing.listing_type = 'brand' and v_listing.brand_id is not null and exists (
    select 1
    from public.listings as existing_brand_listing
    where existing_brand_listing.brand_id = v_listing.brand_id
      and existing_brand_listing.listing_type = 'brand'
      and existing_brand_listing.all_time_total > 0
      and existing_brand_listing.id <> v_listing.id
  ) then
    v_credit_ranking := false;
    v_ineligible_reason := 'brand_listing_already_ranked';
  end if;

  v_new_total := v_listing.all_time_total + v_bid.amount;

  insert into public.payments (
    listing_id, provider, provider_order_id, provider_payment_id, currency, amount,
    target_total, status, payer_email, captured_at, raw_metadata, pending_bid_id
  )
  values (
    v_listing.id,
    'manual_upi',
    v_bid.payment_reference,
    v_bid.normalized_upi_reference,
    'INR',
    v_bid.amount,
    v_bid.target_total,
    'captured',
    v_bid.payer_email,
    v_now,
    jsonb_build_object(
      'payment_method', 'manual_upi',
      'payment_reference', v_bid.payment_reference,
      'manually_verified', true,
      'ranking_credited', v_credit_ranking,
      'requires_refund', not v_credit_ranking,
      'capture_ineligible_reason', v_ineligible_reason
    ),
    v_bid.id
  )
  returning id into v_payment_id;

  -- Bank-confirmed money remains an immutable captured payment even when the
  -- associated placement has become ineligible. The operator must complete an
  -- external UPI return and then reconcile it through the refund action.
  if not v_credit_ranking then
    update public.pending_bids
    set status = 'APPROVED',
        approved_payment_id = v_payment_id,
        reviewed_at = v_now,
        reviewed_by = v_admin_identity,
        rejection_reason = null
    where id = v_bid.id;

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
          when v_submission_status <> 'rejected' and v_listing.moderation_status = 'approved' then v_admin_identity
          else reviewed_by
        end
    where id = v_bid.submission_id;

    insert into public.payment_audit_log (
      pending_bid_id, payment_id, admin_identity, action, previous_status,
      new_status, amount, reason, created_at
    )
    values (
      v_bid.id, v_payment_id, v_admin_identity, 'APPROVE', v_bid.status,
      'APPROVED', v_bid.amount, v_reason, v_now
    );

    insert into public.moderation_logs (listing_id, action, reason)
    values (
      v_listing.id,
      'payment_capture_requires_refund',
      concat('Captured manual UPI payment ', v_payment_id::text, ' was not ranked: ', v_ineligible_reason)
    );

    insert into public.analytics_events (
      event_name, listing_id, category_id, subcategory_id, metadata, created_at
    )
    values (
      'payment_approved', v_listing.id, v_listing.category_id, v_listing.subcategory_id,
      jsonb_build_object(
        'amount', v_bid.amount,
        'provider', 'manual_upi',
        'ranking_credited', false,
        'requires_refund', true
      ),
      v_now
    );

    return jsonb_build_object(
      'duplicate', false,
      'pending_bid_id', v_bid.id,
      'payment_id', v_payment_id,
      'listing_id', v_listing.id,
      'new_total', v_listing.all_time_total,
      'rank', null,
      'visible', false,
      'ranking_credited', false,
      'requires_refund', true,
      'reason', v_ineligible_reason
    );
  end if;

  update public.listings
  set all_time_total = v_new_total,
      last_bid_at = v_now,
      rank_achieved_at = greatest(
        v_now,
        coalesce((select max(rank_achieved_at) + interval '1 microsecond' from public.listings), v_now)
      )
  where id = v_listing.id;

  insert into public.listing_daily_totals (listing_id, date_utc, amount, first_payment_at)
  values (v_listing.id, v_business_date, v_bid.amount, v_now)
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

  insert into public.activity (
    listing_id, payment_id, amount_added, new_total, rank_snapshot, created_at
  )
  values (v_listing.id, v_payment_id, v_bid.amount, v_new_total, v_rank, v_now);

  update public.pending_bids
  set status = 'APPROVED',
      approved_payment_id = v_payment_id,
      reviewed_at = v_now,
      reviewed_by = v_admin_identity,
      rejection_reason = null
  where id = v_bid.id;

  update public.listing_submissions
  set status = case
        when v_listing.moderation_status = 'approved' then 'approved'::public.listing_submission_status
        else 'submitted'::public.listing_submission_status
      end,
      reviewed_at = case when v_listing.moderation_status = 'approved' then v_now else reviewed_at end,
      reviewed_by = case when v_listing.moderation_status = 'approved' then v_admin_identity else reviewed_by end
  where id = v_bid.submission_id;

  insert into public.payment_audit_log (
    pending_bid_id, payment_id, admin_identity, action, previous_status,
    new_status, amount, reason, created_at
  )
  values (
    v_bid.id, v_payment_id, v_admin_identity, 'APPROVE', v_bid.status,
    'APPROVED', v_bid.amount, v_reason, v_now
  );

  insert into public.analytics_events (
    event_name, listing_id, category_id, subcategory_id, metadata, created_at
  )
  values (
    'payment_approved', v_listing.id, v_listing.category_id, v_listing.subcategory_id,
    jsonb_build_object('amount', v_bid.amount, 'provider', 'manual_upi'), v_now
  );

  return jsonb_build_object(
    'duplicate', false,
    'pending_bid_id', v_bid.id,
    'payment_id', v_payment_id,
    'listing_id', v_listing.id,
    'new_total', v_new_total,
    'rank', v_rank,
    'visible', v_listing.moderation_status = 'approved',
    'ranking_credited', true,
    'requires_refund', false
  );
end;
$$;

create function public.review_manual_upi_bid(
  p_pending_bid_id uuid,
  p_admin_identity text,
  p_action public.pending_bid_status,
  p_reason text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_bid public.pending_bids%rowtype;
  v_now timestamptz := clock_timestamp();
  v_admin_identity text := btrim(coalesce(p_admin_identity, ''));
  v_reason text := btrim(coalesce(p_reason, ''));
  v_action text;
  v_previous_status public.pending_bid_status;
begin
  if char_length(v_admin_identity) not between 1 and 200 then
    raise exception 'admin_identity_required' using errcode = '22023';
  end if;
  if char_length(v_reason) not between 1 and 2000 then
    raise exception 'internal_review_reason_required' using errcode = '22023';
  end if;
  if p_action not in ('UNDER_REVIEW', 'REJECTED') then
    raise exception 'invalid_review_decision' using errcode = '22023';
  end if;

  select * into v_bid
  from public.pending_bids
  where id = p_pending_bid_id
  for update;
  if not found then
    raise exception 'pending_bid_not_found' using errcode = 'P0002';
  end if;

  if v_bid.status = p_action then
    return to_jsonb(v_bid);
  end if;
  if v_bid.status not in ('PAYMENT_SUBMITTED', 'UNDER_REVIEW') then
    raise exception 'pending_bid_not_reviewable' using errcode = '55000';
  end if;
  v_action := case when p_action = 'REJECTED' then 'REJECT' else 'REQUEST_REVIEW' end;
  v_previous_status := v_bid.status;

  update public.pending_bids
  set status = p_action,
      reviewed_at = v_now,
      reviewed_by = v_admin_identity,
      rejection_reason = case when p_action = 'REJECTED' then v_reason else null end
  where id = v_bid.id
  returning * into v_bid;

  insert into public.payment_audit_log (
    pending_bid_id, payment_id, admin_identity, action, previous_status,
    new_status, amount, reason, created_at
  )
  values (
    v_bid.id, null, v_admin_identity, v_action, v_previous_status,
    p_action, v_bid.amount, v_reason, v_now
  );

  if p_action = 'REJECTED' then
    -- A rejected first payment must not keep an anonymous public image or
    -- reserve the canonical identity. Existing paid listings are unaffected
    -- when a later boost claim is rejected.
    insert into public.storage_cleanup_queue (path)
    select products.product_image_path
    from public.products as products
    join public.listings as rejected_listing on rejected_listing.id = products.listing_id
    where products.listing_id = v_bid.listing_id
      and products.product_image_path is not null
      and rejected_listing.all_time_total = 0
      and not rejected_listing.legacy_migrated
    on conflict (path) do nothing;

    update public.products as products
    set product_image_path = null,
        product_image_url = null,
        additional_images = '{}'::text[],
        updated_at = v_now
    from public.listings as rejected_listing
    where products.listing_id = v_bid.listing_id
      and rejected_listing.id = products.listing_id
      and rejected_listing.all_time_total = 0
      and not rejected_listing.legacy_migrated;

    update public.listings
    set status = 'removed',
        primary_image_url = null,
        updated_at = v_now
    where id = v_bid.listing_id
      and all_time_total = 0
      and not legacy_migrated;

    update public.listing_submissions
    set status = 'rejected',
        internal_reason = v_reason,
        reviewed_at = v_now,
        reviewed_by = v_admin_identity
    where id = v_bid.submission_id;

    insert into public.analytics_events (
      event_name, listing_id, metadata, created_at
    )
    values (
      'payment_rejected', v_bid.listing_id,
      jsonb_build_object('amount', v_bid.amount, 'provider', 'manual_upi'), v_now
    );
  end if;

  return to_jsonb(v_bid);
end;
$$;

-- Preserve the provider fulfillment contract while moving all new captures to
-- the advertised India business day. Existing provider/webhook idempotency and
-- integer-money semantics remain intact.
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
  v_credit_ranking boolean := true;
  v_ineligible_reason text;
  v_now timestamptz := clock_timestamp();
  v_business_date date := public.marketplace_business_date(v_now);
begin
  if nullif(btrim(p_provider_payment_id), '') is null
     or nullif(btrim(p_provider_event_id), '') is null
     or nullif(btrim(p_payload_hash), '') is null
     or p_event_type is distinct from 'payment.captured' then
    raise exception 'invalid_provider_capture' using errcode = '22023';
  end if;

  select * into v_payment
  from public.payments
  where id = p_payment_id
  for update;
  if not found then raise exception 'payment_not_found' using errcode = 'P0002'; end if;

  insert into public.payment_events (provider_event_id, provider, event_type, payload_hash)
  values (p_provider_event_id, v_payment.provider, p_event_type, p_payload_hash)
  on conflict (provider_event_id) do nothing
  returning id into v_event_id;
  if v_event_id is null then return jsonb_build_object('duplicate', true); end if;
  if v_payment.status = 'captured' then return jsonb_build_object('duplicate', true); end if;
  if v_payment.status <> 'pending' or v_payment.provider = 'manual_upi'
     or v_payment.currency <> 'INR' or v_payment.amount <= 0 then
    raise exception 'payment_not_eligible_for_capture' using errcode = '55000';
  end if;

  perform pg_advisory_xact_lock(hashtext('best_boli_rank'));
  select * into v_listing
  from public.listings
  where id = v_payment.listing_id
  for update;
  if not found then
    raise exception 'listing_not_found' using errcode = 'P0002';
  elsif v_listing.status <> 'active' then
    v_credit_ranking := false;
    v_ineligible_reason := 'listing_inactive';
  elsif v_listing.moderation_status = 'rejected' then
    v_credit_ranking := false;
    v_ineligible_reason := 'listing_rejected';
  end if;

  if v_credit_ranking then
    perform 1 from public.categories as categories
    where categories.id = v_listing.category_id and categories.active
    for share;
    if not found then
      v_credit_ranking := false;
      v_ineligible_reason := 'listing_category_inactive';
    end if;
  end if;
  if v_credit_ranking and v_listing.subcategory_id is not null then
    perform 1 from public.subcategories as subcategories
    where subcategories.id = v_listing.subcategory_id
      and subcategories.category_id = v_listing.category_id
      and subcategories.active
    for share;
    if not found then
      v_credit_ranking := false;
      v_ineligible_reason := 'listing_subcategory_inactive';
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
    v_ineligible_reason := 'brand_listing_already_ranked';
  end if;

  update public.payments
  set status = 'captured',
      provider_payment_id = btrim(p_provider_payment_id),
      captured_at = v_now,
      raw_metadata = coalesce(raw_metadata, '{}'::jsonb) || jsonb_build_object(
        'ranking_credited', v_credit_ranking,
        'requires_refund', not v_credit_ranking,
        'capture_ineligible_reason', v_ineligible_reason
      )
  where id = v_payment.id;

  -- A verified provider capture must always be persisted. If eligibility
  -- changed after checkout, keep money reconciliation truthful but withhold
  -- leaderboard credit and leave an explicit operator refund trail.
  if not v_credit_ranking then
    insert into public.moderation_logs (listing_id, action, reason)
    values (
      v_listing.id,
      'payment_capture_requires_refund',
      concat('Captured payment ', v_payment.id::text, ' was not ranked: ', v_ineligible_reason)
    );
    return jsonb_build_object(
      'duplicate', false,
      'new_total', v_listing.all_time_total,
      'rank', null,
      'visible', false,
      'ranking_credited', false,
      'requires_refund', true,
      'reason', v_ineligible_reason
    );
  end if;

  v_new_total := v_listing.all_time_total + v_payment.amount;
  update public.listings
  set all_time_total = v_new_total,
      last_bid_at = v_now,
      rank_achieved_at = greatest(
        v_now,
        coalesce((select max(rank_achieved_at) + interval '1 microsecond' from public.listings), v_now)
      ),
      updated_at = v_now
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
          select listing_rank.rank_achieved_at from public.listings as listing_rank where listing_rank.id = v_listing.id
        )
      )
    );

  insert into public.activity (listing_id, payment_id, amount_added, new_total, rank_snapshot, created_at)
  values (v_listing.id, v_payment.id, v_payment.amount, v_new_total, v_rank, v_now);
  insert into public.analytics_events (event_name, listing_id, category_id, subcategory_id, metadata, created_at)
  values (
    'payment_approved', v_listing.id, v_listing.category_id, v_listing.subcategory_id,
    jsonb_build_object('amount', v_payment.amount, 'provider', v_payment.provider), v_now
  );

  return jsonb_build_object(
    'duplicate', false,
    'new_total', v_new_total,
    'rank', v_rank,
    'visible', v_listing.moderation_status = 'approved',
    'ranking_credited', true,
    'requires_refund', false
  );
end;
$$;

-- Refund reconciliation uses the same India business date for every provider.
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
  v_capture_date date;
  v_current_date date;
  v_ranking_credited boolean;
  v_daily_amount bigint;
  v_first_payment_at timestamptz;
begin
  select * into v_payment
  from public.payments
  where id = p_payment_id
  for update;
  if not found then raise exception 'payment_not_found'; end if;

  insert into public.payment_events (provider_event_id, provider, event_type, payload_hash)
  values (p_provider_event_id, v_payment.provider, 'payment.refunded', p_payload_hash)
  on conflict (provider_event_id) do nothing
  returning id into v_event_id;
  if v_event_id is null then return jsonb_build_object('duplicate', true); end if;
  if v_payment.status = 'refunded' then return jsonb_build_object('duplicate', true); end if;
  if v_payment.status <> 'captured' then raise exception 'payment_not_captured'; end if;

  perform pg_advisory_xact_lock(hashtext('best_boli_rank'));
  select * into v_listing
  from public.listings
  where id = v_payment.listing_id
  for update;

  v_ranking_credited := coalesce(v_payment.raw_metadata ->> 'ranking_credited', 'true') <> 'false';
  v_new_total := case
    when v_ranking_credited then greatest(0, v_listing.all_time_total - v_payment.amount)
    else v_listing.all_time_total
  end;
  update public.payments set status = 'refunded' where id = v_payment.id;
  if v_ranking_credited then
    update public.listings
    set all_time_total = v_new_total,
        rank_achieved_at = greatest(
          v_now,
          coalesce((select max(rank_achieved_at) + interval '1 microsecond' from public.listings), v_now)
        ),
        updated_at = v_now
    where id = v_listing.id;
  end if;

  v_capture_date := public.marketplace_business_date(v_payment.captured_at);
  v_current_date := public.marketplace_business_date(v_now);

  if v_ranking_credited and v_capture_date = v_current_date then
    select coalesce(sum(remaining.amount), 0), min(remaining.captured_at)
    into v_daily_amount, v_first_payment_at
    from public.payments as remaining
    where remaining.listing_id = v_listing.id
      and remaining.status = 'captured'
      and coalesce(remaining.raw_metadata ->> 'ranking_credited', 'true') <> 'false'
      and public.marketplace_business_date(remaining.captured_at) = v_current_date;

    if v_daily_amount = 0 then
      delete from public.listing_daily_totals
      where listing_id = v_listing.id and date_utc = v_current_date;
    else
      update public.listing_daily_totals
      set amount = v_daily_amount,
          first_payment_at = v_first_payment_at
      where listing_id = v_listing.id and date_utc = v_current_date;
    end if;
  end if;

  insert into public.moderation_logs (listing_id, action, reason)
  values (v_listing.id, 'payment_refunded', concat('Refunded payment ', v_payment.id::text));

  return jsonb_build_object('duplicate', false, 'new_total', v_new_total);
end;
$$;

-- Manual UPI money movement happens outside the application. This wrapper is
-- intentionally separate from a provider refund request: an administrator may
-- call it only after independently completing or confirming the return, and
-- the identity/reconciliation note flows into the immutable audit trigger.
create function public.refund_manual_upi_payment(
  p_payment_id uuid,
  p_admin_identity text,
  p_reason text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_payment public.payments%rowtype;
  v_admin_identity text := btrim(coalesce(p_admin_identity, ''));
  v_reason text := btrim(coalesce(p_reason, ''));
  v_result jsonb;
begin
  if char_length(v_admin_identity) not between 1 and 200 then
    raise exception 'admin_identity_required' using errcode = '22023';
  end if;
  if char_length(v_reason) not between 8 and 2000 then
    raise exception 'manual_refund_reason_required' using errcode = '22023';
  end if;

  select * into v_payment
  from public.payments
  where id = p_payment_id
  for update;
  if not found then
    raise exception 'payment_not_found' using errcode = 'P0002';
  end if;
  if v_payment.provider <> 'manual_upi' then
    raise exception 'manual_upi_payment_required' using errcode = '22023';
  end if;
  if v_payment.status not in ('captured', 'refunded') then
    raise exception 'payment_not_captured' using errcode = '55000';
  end if;

  perform set_config('app.manual_refund_admin', v_admin_identity, true);
  perform set_config('app.manual_refund_reason', v_reason, true);
  select public.refund_payment(
    v_payment.id,
    'manual-refund:' || v_payment.id::text,
    md5(v_payment.id::text || ':' || v_admin_identity || ':' || v_reason)
  ) into v_result;
  return v_result;
end;
$$;

-- Synchronize a linked pending bid after the proven refund path marks its
-- payment refunded; Razorpay payments have no pending_bid_id and are unaffected.
create function public.sync_manual_upi_refund()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_bid public.pending_bids%rowtype;
  v_admin_identity text := coalesce(
    nullif(current_setting('app.manual_refund_admin', true), ''),
    'system:refund_payment'
  );
  v_reason text := coalesce(
    nullif(current_setting('app.manual_refund_reason', true), ''),
    'Captured manual UPI payment was refunded.'
  );
begin
  if old.status = 'captured' and new.status = 'refunded' and new.pending_bid_id is not null then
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

      insert into public.analytics_events (event_name, listing_id, metadata)
      values (
        'payment_refunded', new.listing_id,
        jsonb_build_object('amount', new.amount, 'provider', 'manual_upi')
      );
    end if;
  end if;
  return new;
end;
$$;

create trigger payments_sync_manual_upi_refund
after update of status on public.payments
for each row execute function public.sync_manual_upi_refund();

alter table public.subcategories enable row level security;
alter table public.brands enable row level security;
alter table public.products enable row level security;
alter table public.listing_submissions enable row level security;
alter table public.pending_bids enable row level security;
alter table public.payment_audit_log enable row level security;
alter table public.analytics_events enable row level security;
alter table public.marketplace_runtime_settings enable row level security;
alter table public.storage_cleanup_queue enable row level security;

revoke all on table public.subcategories from public, anon, authenticated;
revoke all on table public.brands from public, anon, authenticated;
revoke all on table public.products from public, anon, authenticated;
revoke all on table public.listing_submissions from public, anon, authenticated;
revoke all on table public.pending_bids from public, anon, authenticated;
revoke all on table public.payment_audit_log from public, anon, authenticated;
revoke all on table public.analytics_events from public, anon, authenticated;
revoke all on table public.marketplace_runtime_settings from public, anon, authenticated;
revoke all on table public.storage_cleanup_queue from public, anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

grant select, insert, update, delete on table public.subcategories to service_role;
grant select, insert, update, delete on table public.brands to service_role;
grant select, insert, update, delete on table public.products to service_role;
grant select, insert, update, delete on table public.listing_submissions to service_role;
grant select, insert, update, delete on table public.pending_bids to service_role;
grant select, insert on table public.payment_audit_log to service_role;
grant select, insert, update, delete on table public.analytics_events to service_role;
grant select on table public.marketplace_runtime_settings to service_role;
grant select, insert, delete on table public.storage_cleanup_queue to service_role;
grant usage, select on all sequences in schema public to service_role;

revoke execute on function public.set_marketplace_updated_at() from public, anon, authenticated;
revoke execute on function public.normalize_pending_bid_upi_reference() from public, anon, authenticated;
revoke execute on function public.prevent_payment_audit_mutation() from public, anon, authenticated;
revoke execute on function public.marketplace_business_date(timestamptz) from public, anon, authenticated;
revoke execute on function public.get_leaderboard(text, text, integer, integer, public.listing_type, text) from public, anon, authenticated;
revoke execute on function public.get_listing_stats(uuid) from public, anon, authenticated;
revoke execute on function public.get_marketplace_stats() from public, anon, authenticated;
revoke execute on function public.create_marketplace_boost(uuid, text, text, bigint, bigint, text) from public, anon, authenticated;
revoke execute on function public.search_marketplace(text, text, text, public.listing_type, boolean, bigint, bigint, text, integer, integer) from public, anon, authenticated;
revoke execute on function public.create_marketplace_submission(jsonb, bigint, bigint, text, boolean) from public, anon, authenticated;
revoke execute on function public.finalize_product_image_claim(uuid, uuid, text, text, text) from public, anon, authenticated;
revoke execute on function public.queue_abandoned_marketplace_drafts(interval) from public, anon, authenticated;
revoke execute on function public.get_orphaned_payment_evidence(interval, integer) from public, anon, authenticated;
revoke execute on function public.approve_manual_upi_bid(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.review_manual_upi_bid(uuid, text, public.pending_bid_status, text) from public, anon, authenticated;
revoke execute on function public.refund_manual_upi_payment(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.sync_manual_upi_refund() from public, anon, authenticated;

grant execute on function public.get_leaderboard(text, text, integer, integer, public.listing_type, text) to service_role;
grant execute on function public.marketplace_business_date(timestamptz) to service_role;
grant execute on function public.get_listing_stats(uuid) to service_role;
grant execute on function public.get_marketplace_stats() to service_role;
grant execute on function public.create_marketplace_boost(uuid, text, text, bigint, bigint, text) to service_role;
grant execute on function public.search_marketplace(text, text, text, public.listing_type, boolean, bigint, bigint, text, integer, integer) to service_role;
grant execute on function public.create_marketplace_submission(jsonb, bigint, bigint, text, boolean) to service_role;
grant execute on function public.finalize_product_image_claim(uuid, uuid, text, text, text) to service_role;
grant execute on function public.queue_abandoned_marketplace_drafts(interval) to service_role;
grant execute on function public.get_orphaned_payment_evidence(interval, integer) to service_role;
grant execute on function public.approve_manual_upi_bid(uuid, text, text) to service_role;
grant execute on function public.review_manual_upi_bid(uuid, text, public.pending_bid_status, text) to service_role;
grant execute on function public.refund_manual_upi_payment(uuid, text, text) to service_role;

-- Keep content and taxonomy moderation attributable and atomic. Historical
-- moderation rows remain valid; new trusted admin writes populate this field.
alter table public.moderation_logs
  add column admin_identity text,
  add constraint moderation_logs_admin_identity_check
    check (admin_identity is null or char_length(btrim(admin_identity)) between 1 and 200);

create function public.moderate_marketplace_listing(
  p_listing_id uuid,
  p_admin_identity text,
  p_reason text,
  p_status public.listing_status,
  p_moderation_status public.listing_moderation_status,
  p_verified boolean,
  p_update_category boolean,
  p_category_id uuid,
  p_update_subcategory boolean,
  p_subcategory_id uuid,
  p_refresh_metadata boolean,
  p_metadata_display_name text,
  p_metadata_description text,
  p_metadata_favicon_url text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_listing public.listings%rowtype;
  v_admin_identity text := btrim(coalesce(p_admin_identity, ''));
  v_reason text := btrim(coalesce(p_reason, ''));
  v_now timestamptz := clock_timestamp();
  v_effective_category_id uuid;
  v_effective_subcategory_id uuid;
  v_effective_status public.listing_status;
  v_effective_moderation_status public.listing_moderation_status;
  v_taxonomy_changed boolean;
  v_visibility_changed boolean;
  v_was_publicly_eligible boolean;
  v_refund_required_count integer := 0;
  v_action text;
begin
  if char_length(v_admin_identity) not between 1 and 200 then
    raise exception 'admin_identity_required' using errcode = '22023';
  end if;
  if char_length(v_reason) not between 3 and 2000 then
    raise exception 'moderation_reason_required' using errcode = '22023';
  end if;
  if coalesce(p_update_category, false) and p_category_id is null then
    raise exception 'category_id_required' using errcode = '22023';
  end if;
  if not coalesce(p_update_category, false) and p_category_id is not null then
    raise exception 'unexpected_category_id' using errcode = '22023';
  end if;
  if not coalesce(p_update_subcategory, false) and p_subcategory_id is not null then
    raise exception 'unexpected_subcategory_id' using errcode = '22023';
  end if;

  if coalesce(p_refresh_metadata, false) then
    if p_metadata_display_name is null
       or char_length(btrim(p_metadata_display_name)) not between 1 and 120 then
      raise exception 'invalid_metadata_display_name' using errcode = '22023';
    end if;
    if p_metadata_description is not null and char_length(p_metadata_description) > 280 then
      raise exception 'invalid_metadata_description' using errcode = '22023';
    end if;
    if p_metadata_favicon_url is not null and (
      char_length(p_metadata_favicon_url) > 2048
      or p_metadata_favicon_url !~* '^https?://'
    ) then
      raise exception 'invalid_metadata_favicon_url' using errcode = '22023';
    end if;
  elsif p_metadata_display_name is not null
     or p_metadata_description is not null
     or p_metadata_favicon_url is not null then
    raise exception 'unexpected_metadata_fields' using errcode = '22023';
  end if;

  select * into v_listing
  from public.listings
  where id = p_listing_id
  for update;
  if not found then
    raise exception 'listing_not_found' using errcode = 'P0002';
  end if;
  v_was_publicly_eligible := v_listing.status = 'active'
    and v_listing.moderation_status = 'approved';

  v_effective_category_id := case
    when coalesce(p_update_category, false) then p_category_id
    else v_listing.category_id
  end;
  v_effective_subcategory_id := case
    when coalesce(p_update_subcategory, false) then p_subcategory_id
    else v_listing.subcategory_id
  end;
  v_effective_status := coalesce(p_status, v_listing.status);
  v_effective_moderation_status := coalesce(p_moderation_status, v_listing.moderation_status);
  v_taxonomy_changed := v_effective_category_id is distinct from v_listing.category_id
    or v_effective_subcategory_id is distinct from v_listing.subcategory_id;
  v_visibility_changed := (
    v_effective_status is distinct from v_listing.status
    or v_effective_moderation_status is distinct from v_listing.moderation_status
  ) and v_effective_status = 'active' and v_effective_moderation_status = 'approved';

  -- FOR SHARE keeps a concurrent admin disable from racing a successful
  -- validation while still permitting concurrent readers.
  if v_taxonomy_changed or v_visibility_changed then
    perform 1
    from public.categories
    where id = v_effective_category_id and active
    for share;
    if not found then
      raise exception 'invalid_or_inactive_category' using errcode = '22023';
    end if;

    if v_listing.listing_type = 'product' and v_effective_subcategory_id is null then
      raise exception 'product_subcategory_required' using errcode = '22023';
    end if;
    if v_effective_subcategory_id is not null then
      perform 1
      from public.subcategories
      where id = v_effective_subcategory_id
        and category_id = v_effective_category_id
        and active
      for share;
      if not found then
        raise exception 'invalid_or_inactive_subcategory' using errcode = '22023';
      end if;
    end if;
  end if;

  if v_effective_status = 'active'
     and v_effective_moderation_status = 'approved'
     and exists (
       select 1
       from public.payments as unsettled_payment
       where unsettled_payment.listing_id = v_listing.id
         and unsettled_payment.status = 'captured'
         and unsettled_payment.raw_metadata ->> 'requires_refund' = 'true'
     ) then
    raise exception 'listing_payment_requires_refund' using errcode = '55000';
  end if;

  v_action := case
    when coalesce(p_refresh_metadata, false) then 'metadata_refreshed'
    when p_moderation_status is not null
      and p_moderation_status is distinct from v_listing.moderation_status
      then 'moderation_' || p_moderation_status::text
    when v_taxonomy_changed then 'taxonomy_changed'
    when p_verified is not null and p_verified is distinct from v_listing.verified
      then 'verification_' || case when p_verified then 'approved' else 'removed' end
    when p_status is not null and p_status is distinct from v_listing.status
      then 'status_' || p_status::text
    else 'listing_reviewed'
  end;

  update public.listings
  set status = v_effective_status,
      moderation_status = v_effective_moderation_status,
      verified = coalesce(p_verified, v_listing.verified),
      category_id = v_effective_category_id,
      subcategory_id = v_effective_subcategory_id,
      display_name = case
        when coalesce(p_refresh_metadata, false) then btrim(p_metadata_display_name)
        else v_listing.display_name
      end,
      description = case
        when coalesce(p_refresh_metadata, false) then nullif(btrim(p_metadata_description), '')
        else v_listing.description
      end,
      favicon_url = case
        when coalesce(p_refresh_metadata, false) then nullif(btrim(p_metadata_favicon_url), '')
        else v_listing.favicon_url
      end,
      moderation_reason = v_reason,
      moderated_at = v_now,
      moderated_by = v_admin_identity
  where id = v_listing.id
  returning * into v_listing;

  -- A newly captured opening payment may be credited while content moderation
  -- is still pending. If that never-public placement is then rejected or
  -- removed, keep the captured/credited ledger intact until money is actually
  -- returned, but expose an explicit refund obligation to operators and the
  -- payer. The eventual refund remains the only operation that reverses totals.
  if not v_was_publicly_eligible
     and (
       v_listing.moderation_status = 'rejected'
       or v_listing.status = 'removed'
     ) then
    update public.payments
    set raw_metadata = coalesce(raw_metadata, '{}'::jsonb) || jsonb_build_object(
          'requires_refund', true,
          'post_capture_ineligible_reason', case
            when v_listing.moderation_status = 'rejected' then 'listing_rejected_after_capture'
            else 'listing_removed_after_capture'
          end
        )
    where listing_id = v_listing.id
      and status = 'captured'
      and coalesce(raw_metadata ->> 'ranking_credited', 'true') <> 'false'
      and coalesce(raw_metadata ->> 'requires_refund' = 'true', false) = false;
    get diagnostics v_refund_required_count = row_count;

    if v_refund_required_count > 0 then
      insert into public.moderation_logs (listing_id, admin_identity, action, reason)
      values (
        v_listing.id,
        v_admin_identity,
        'payment_capture_requires_refund',
        v_admin_identity || ': ' || v_refund_required_count::text
          || ' captured payment(s) require external return after the never-public placement became ineligible.'
      );
    end if;
  end if;

  if v_listing.listing_type = 'product'
     and (
       v_listing.moderation_status = 'rejected'
       or v_listing.status = 'removed'
     ) then
    insert into public.storage_cleanup_queue (path)
    select products.product_image_path
    from public.products as products
    where products.listing_id = v_listing.id
      and products.product_image_path is not null
    on conflict (path) do nothing;

    update public.products
    set product_image_path = null,
        product_image_url = null,
        additional_images = '{}'::text[],
        updated_at = v_now
    where listing_id = v_listing.id;

    update public.listings
    set primary_image_url = null,
        updated_at = v_now
    where id = v_listing.id;
    v_listing.primary_image_url := null;
  end if;

  -- Product verification stays listing-scoped and acts as explicit approval of
  -- its claimed brand association. Only a trusted brand-listing operation may
  -- correct the shared display identity or shared verification flag.
  if v_listing.listing_type = 'brand' and v_listing.brand_id is not null then
    update public.brands
    set name = case
          when v_listing.status = 'active' and v_listing.moderation_status = 'approved'
            then v_listing.display_name
          else name
        end,
        description = case
          when v_listing.status = 'active' and v_listing.moderation_status = 'approved'
            then v_listing.description
          else description
        end,
        logo_url = case
          when v_listing.status = 'active' and v_listing.moderation_status = 'approved'
            then v_listing.primary_image_url
          else logo_url
        end,
        website_url = case
          when v_listing.status = 'active'
            and v_listing.moderation_status = 'approved'
            and v_listing.destination_url ~* '^https?://'
            then v_listing.destination_url
          else website_url
        end,
        verified = coalesce(p_verified, verified),
        updated_at = v_now
    where id = v_listing.brand_id;
    if not found then
      raise exception 'listing_brand_not_found' using errcode = 'P0002';
    end if;
  end if;

  insert into public.moderation_logs (listing_id, admin_identity, action, reason)
  values (v_listing.id, v_admin_identity, v_action, v_admin_identity || ': ' || v_reason);

  return jsonb_build_object(
    'listing_id', v_listing.id,
    'action', v_action,
    'status', v_listing.status,
    'moderation_status', v_listing.moderation_status,
    'verified', v_listing.verified,
    'requires_refund', v_refund_required_count > 0,
    'category_id', v_listing.category_id,
    'subcategory_id', v_listing.subcategory_id
  );
end;
$$;

create function public.mutate_marketplace_taxonomy(
  p_kind text,
  p_id uuid,
  p_category_id uuid,
  p_name text,
  p_slug text,
  p_description text,
  p_display_order integer,
  p_active boolean,
  p_admin_identity text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_kind text := lower(btrim(coalesce(p_kind, '')));
  v_name text := btrim(coalesce(p_name, ''));
  v_slug text := lower(btrim(coalesce(p_slug, '')));
  v_description text := btrim(coalesce(p_description, ''));
  v_admin_identity text := btrim(coalesce(p_admin_identity, ''));
  v_parent_active boolean;
  v_category public.categories%rowtype;
  v_subcategory public.subcategories%rowtype;
  v_action text;
  v_result jsonb;
begin
  if v_kind not in ('category', 'subcategory') then
    raise exception 'invalid_taxonomy_kind' using errcode = '22023';
  end if;
  if char_length(v_admin_identity) not between 1 and 200 then
    raise exception 'admin_identity_required' using errcode = '22023';
  end if;
  if char_length(v_name) not between 2 and 100 then
    raise exception 'invalid_taxonomy_name' using errcode = '22023';
  end if;
  if v_slug !~ '^[a-z0-9-]{2,80}$' then
    raise exception 'invalid_taxonomy_slug' using errcode = '22023';
  end if;
  if char_length(v_description) > 500 then
    raise exception 'invalid_taxonomy_description' using errcode = '22023';
  end if;
  if p_display_order is null or p_display_order not between 0 and 10000 then
    raise exception 'invalid_taxonomy_display_order' using errcode = '22023';
  end if;
  if p_active is null then
    raise exception 'taxonomy_active_required' using errcode = '22023';
  end if;

  if v_kind = 'category' then
    if p_category_id is not null then
      raise exception 'unexpected_parent_category' using errcode = '22023';
    end if;
    if p_id is null then
      insert into public.categories (slug, name, description, display_order, active)
      values (v_slug, v_name, v_description, p_display_order, p_active)
      returning * into v_category;
      v_action := 'category_created';
    else
      update public.categories
      set slug = v_slug,
          name = v_name,
          description = v_description,
          display_order = p_display_order,
          active = p_active
      where id = p_id
      returning * into v_category;
      if not found then
        raise exception 'category_not_found' using errcode = 'P0002';
      end if;
      v_action := 'category_updated';
    end if;
    v_result := to_jsonb(v_category) - 'search_document';
  else
    if p_category_id is null then
      raise exception 'parent_category_required' using errcode = '22023';
    end if;

    select active into v_parent_active
    from public.categories
    where id = p_category_id
    for share;
    if not found then
      raise exception 'parent_category_not_found' using errcode = 'P0002';
    end if;
    if p_active and not v_parent_active then
      raise exception 'active_subcategory_requires_active_parent' using errcode = '22023';
    end if;

    if p_id is null then
      insert into public.subcategories (
        category_id, slug, name, description, display_order, active
      )
      values (
        p_category_id, v_slug, v_name, v_description, p_display_order, p_active
      )
      returning * into v_subcategory;
      v_action := 'subcategory_created';
    else
      update public.subcategories
      set category_id = p_category_id,
          slug = v_slug,
          name = v_name,
          description = v_description,
          display_order = p_display_order,
          active = p_active
      where id = p_id
      returning * into v_subcategory;
      if not found then
        raise exception 'subcategory_not_found' using errcode = 'P0002';
      end if;
      v_action := 'subcategory_updated';
    end if;
    v_result := to_jsonb(v_subcategory) - 'search_document';
  end if;

  insert into public.moderation_logs (listing_id, admin_identity, action, reason)
  values (
    null,
    v_admin_identity,
    v_action,
    v_admin_identity || ': saved ' || v_name || ' (' || v_slug || ')'
  );

  return v_result || jsonb_build_object('audit_action', v_action);
end;
$$;

revoke execute on function public.moderate_marketplace_listing(
  uuid, text, text, public.listing_status, public.listing_moderation_status,
  boolean, boolean, uuid, boolean, uuid, boolean, text, text, text
) from public, anon, authenticated;
revoke execute on function public.mutate_marketplace_taxonomy(
  text, uuid, uuid, text, text, text, integer, boolean, text
) from public, anon, authenticated;

grant execute on function public.moderate_marketplace_listing(
  uuid, text, text, public.listing_status, public.listing_moderation_status,
  boolean, boolean, uuid, boolean, uuid, boolean, text, text, text
) to service_role;
grant execute on function public.mutate_marketplace_taxonomy(
  text, uuid, uuid, text, text, text, integer, boolean, text
) to service_role;

-- Protected reconciliation lookup. Returning only identifiers keeps private
-- payment rows behind the existing service-role repository while allowing the
-- operator to match the fields used in a bank/UPI reconciliation workflow.
create function public.search_admin_pending_bid_ids(
  p_status public.pending_bid_status default null,
  p_query text default null,
  p_limit integer default 200
)
returns table (id uuid)
language sql
stable
security invoker
set search_path = ''
as $$
  with search_input as (
    select
      lower(nullif(btrim(p_query), '')) as query,
      nullif(regexp_replace(coalesce(p_query, ''), '[^0-9]', '', 'g'), '') as digits
  )
  select pending_bids.id
  from public.pending_bids as pending_bids
  join public.listings as listings on listings.id = pending_bids.listing_id
  cross join search_input
  where (p_status is null or pending_bids.status = p_status)
    and (
      search_input.query is null
      or lower(pending_bids.payment_reference) like '%' || search_input.query || '%'
      or lower(coalesce(pending_bids.upi_reference, '')) like '%' || search_input.query || '%'
      or lower(pending_bids.payer_email) like '%' || search_input.query || '%'
      or lower(listings.display_name) like '%' || search_input.query || '%'
      or (
        search_input.digits is not null
        and (
          pending_bids.amount::text like '%' || search_input.digits || '%'
          or (pending_bids.amount / 100)::text like '%' || search_input.digits || '%'
        )
      )
      or lower(to_char(pending_bids.created_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI')) like '%' || search_input.query || '%'
      or lower(to_char(pending_bids.created_at at time zone 'Asia/Kolkata', 'DD Mon YYYY')) like '%' || search_input.query || '%'
    )
  order by pending_bids.created_at desc
  limit greatest(1, least(coalesce(p_limit, 200), 500));
$$;

revoke execute on function public.search_admin_pending_bid_ids(public.pending_bid_status, text, integer) from public, anon, authenticated;
grant execute on function public.search_admin_pending_bid_ids(public.pending_bid_status, text, integer) to service_role;
