-- ============================================================================
-- JM Fashion Clothing (Gurugram) — Security Hardening Migration
-- Run this once in Supabase Dashboard -> SQL Editor if 001_initial_schema.sql
-- was already applied earlier.
-- ============================================================================

-- 1. Create dedicated shop admin allowlist (fail-closed authorization)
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

-- Promote existing non-anonymous Supabase Auth owner account(s)
insert into public.admin_users (user_id, email)
select id, email
from auth.users
where coalesce(is_anonymous, false) = false
on conflict (user_id) do nothing;

-- 2. Centralize strict non-anonymous admin check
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

-- 3. Harden handle_updated_at search_path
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

-- 4. Upgrade RLS policies from generic authenticated to is_shop_admin()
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

drop policy if exists "Admin only product costs" on public.product_costs;
create policy "Admin only product costs"
  on public.product_costs for all
  using (public.is_shop_admin())
  with check (public.is_shop_admin());

drop policy if exists "Admin write store settings" on public.store_settings;
create policy "Admin write store settings"
  on public.store_settings for all
  using (public.is_shop_admin())
  with check (public.is_shop_admin());

-- 5. Add delta bounds and admin check inside adjust_variant_stock RPC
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

grant select on public.admin_users to authenticated;
grant execute on function public.is_shop_admin() to anon, authenticated;

-- 6. Lock down storage bucket to safe raster image MIME types & 5 MB limit
update storage.buckets
set file_size_limit = 5242880,
    allowed_mime_types = array['image/webp', 'image/jpeg', 'image/png']
where id = 'product-images';

drop policy if exists "Admin upload product images" on storage.objects;
create policy "Admin upload product images"
  on storage.objects for insert
  with check (bucket_id = 'product-images' and public.is_shop_admin());

drop policy if exists "Admin delete product images" on storage.objects;
create policy "Admin delete product images"
  on storage.objects for delete
  using (bucket_id = 'product-images' and public.is_shop_admin());
