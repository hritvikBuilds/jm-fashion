-- ============================================================================
-- JM Fashion Clothing (Gurugram) — Initial Supabase Schema
-- Create the owner user in Supabase Authentication FIRST, then run this script
-- once in Supabase Dashboard -> SQL Editor.
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. Products table (Public storefront catalog)
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  sku text not null unique,
  name text not null,
  slug text not null unique,
  gender text not null check (gender in ('men', 'women', 'unisex')),
  category text not null,
  fabric text not null default 'Pure Cotton',
  color text not null default 'Assorted',
  description text not null default '',
  selling_price integer not null check (selling_price >= 0),
  mrp integer check (mrp is null or mrp >= 0),
  is_published boolean not null default true,
  is_featured_3d boolean not null default false,
  featured_order integer not null default 0,
  badge_label text,
  images text[] not null default '{}',
  whatsapp_clicks integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Product Variants (Broken-size / wholesale-lot stock per size)
create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  size_label text not null,
  stock_qty integer not null default 0 check (stock_qty >= 0),
  updated_at timestamptz not null default now(),
  unique (product_id, size_label)
);

create index if not exists idx_variants_product_id on public.product_variants(product_id);
create index if not exists idx_variants_size_stock on public.product_variants(size_label, stock_qty);
create index if not exists idx_products_published_featured on public.products(is_published, is_featured_3d, featured_order);

-- 3. Private Wholesale Cost Table (Strictly Admin-only via RLS!)
create table if not exists public.product_costs (
  product_id uuid primary key references public.products(id) on delete cascade,
  cost_price integer not null default 0 check (cost_price >= 0),
  updated_at timestamptz not null default now()
);

-- 4. Store Settings (Single row id = 1)
create table if not exists public.store_settings (
  id integer primary key default 1 check (id = 1),
  announcement_text text not null default 'Fresh Wholesale Lot Just Unpacked at Main Mahavir Chowk — Affordable Rates & Single-Piece Deals!',
  is_announcement_active boolean not null default true,
  hero_heading text not null default 'Affordable Ready-Made Fashion, Live From Our Racks.',
  hero_subtext text not null default 'Browse what is physically in stock in your size today at Main Mahavir Chowk, Gurugram. Tap Reserve on WhatsApp before your piece sells out.',
  whatsapp_number text not null default '9810193082',
  google_maps_url text not null default 'https://maps.app.goo.gl/2BpTY6DcAgKTS9eL9?g_st=aw',
  updated_at timestamptz not null default now()
);

insert into public.store_settings (id)
values (1)
on conflict (id) do nothing;

-- 5. Dedicated Shop Admin Allowlist Table (Managed only via SQL Editor / service role)
create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  created_at timestamptz not null default now()
);

alter table public.admin_users enable row level security;

drop policy if exists "Users read own admin record" on public.admin_users;
create policy "Users read own admin record"
  on public.admin_users for select
  using (auth.uid() = user_id);

-- Promote existing non-anonymous Supabase Auth owner account(s) automatically
insert into public.admin_users (user_id, email)
select id, email
from auth.users
where coalesce(is_anonymous, false) = false
on conflict (user_id) do nothing;

-- Helper verifying non-anonymous authenticated owner in admin_users
create or replace function public.is_shop_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    auth.uid() is not null
    and auth.role() = 'authenticated'
    and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
    and exists (
      select 1
      from public.admin_users a
      where a.user_id = auth.uid()
    );
$$;

-- 6. Updated_at trigger helper (immutable search_path)
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at
  before update on public.products
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_variants_updated_at on public.product_variants;
create trigger trg_variants_updated_at
  before update on public.product_variants
  for each row execute function public.handle_updated_at();

-- 7. Row Level Security (RLS)
alter table public.products enable row level security;
alter table public.product_variants enable row level security;
alter table public.product_costs enable row level security;
alter table public.store_settings enable row level security;

-- Public read for published products & their variants + store settings
drop policy if exists "Public read published products" on public.products;
create policy "Public read published products"
  on public.products for select
  using (is_published = true or public.is_shop_admin());

drop policy if exists "Admin write products" on public.products;
create policy "Admin write products"
  on public.products for all
  using (public.is_shop_admin())
  with check (public.is_shop_admin());

drop policy if exists "Public read variants" on public.product_variants;
create policy "Public read variants"
  on public.product_variants for select
  using (
    exists (
      select 1 from public.products p
      where p.id = product_variants.product_id
      and (p.is_published = true or public.is_shop_admin())
    )
  );

drop policy if exists "Admin write variants" on public.product_variants;
create policy "Admin write variants"
  on public.product_variants for all
  using (public.is_shop_admin())
  with check (public.is_shop_admin());

-- Wholesale cost is NEVER readable by anonymous visitors or non-admin users
drop policy if exists "Admin only product costs" on public.product_costs;
create policy "Admin only product costs"
  on public.product_costs for all
  using (public.is_shop_admin())
  with check (public.is_shop_admin());

drop policy if exists "Public read store settings" on public.store_settings;
create policy "Public read store settings"
  on public.store_settings for select
  using (true);

drop policy if exists "Admin write store settings" on public.store_settings;
create policy "Admin write store settings"
  on public.store_settings for all
  using (public.is_shop_admin())
  with check (public.is_shop_admin());

-- 8. Safe Atomic RPC Functions
create or replace function public.adjust_variant_stock(
  p_variant_id uuid,
  p_delta integer
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_new_qty integer;
begin
  if not public.is_shop_admin() then
    raise exception 'Unauthorized';
  end if;

  if p_delta is null or p_delta < -1000 or p_delta > 1000 then
    raise exception 'Stock adjustment out of allowed range';
  end if;

  update public.product_variants
  set stock_qty = greatest(0, stock_qty + p_delta),
      updated_at = now()
  where id = p_variant_id
  returning stock_qty into v_new_qty;

  return coalesce(v_new_qty, 0);
end;
$$;

create or replace function public.increment_whatsapp_click(p_product_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.products
  set whatsapp_clicks = whatsapp_clicks + 1
  where id = p_product_id and is_published = true;
end;
$$;

grant usage on schema public to anon, authenticated;
grant select on public.products, public.product_variants, public.store_settings to anon, authenticated;
grant select on public.admin_users to authenticated;
grant insert, update, delete on public.products, public.product_variants, public.product_costs, public.store_settings to authenticated;
grant select on public.product_costs to authenticated;
grant execute on function public.is_shop_admin() to anon, authenticated;
grant execute on function public.adjust_variant_stock(uuid, integer) to authenticated;
grant execute on function public.increment_whatsapp_click(uuid) to anon, authenticated;

-- 9. Storage Bucket for Product Photos (1 GB Free Tier, raster-only + 5 MB cap)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-images',
  'product-images',
  true,
  5242880,
  array['image/webp', 'image/jpeg', 'image/png']
)
on conflict (id) do update
set file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public view product images" on storage.objects;
create policy "Public view product images"
  on storage.objects for select
  using (bucket_id = 'product-images');

drop policy if exists "Admin upload product images" on storage.objects;
create policy "Admin upload product images"
  on storage.objects for insert
  with check (bucket_id = 'product-images' and public.is_shop_admin());

drop policy if exists "Admin delete product images" on storage.objects;
create policy "Admin delete product images"
  on storage.objects for delete
  using (bucket_id = 'product-images' and public.is_shop_admin());
