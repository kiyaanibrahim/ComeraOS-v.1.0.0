-- Public theme marketplace: prices, purchases, and catalog reads.

alter table public.theme_catalog
  add column if not exists price numeric(12, 2) not null default 0 check (price >= 0),
  add column if not exists currency text not null default 'MVR';

update public.theme_catalog
set price = 0,
    currency = 'MVR'
where slug = 'harbor';

update public.theme_catalog
set price = 890,
    currency = 'MVR'
where slug = 'market';

create table if not exists public.theme_purchases (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  catalog_theme_id uuid not null references public.theme_catalog (id) on delete restrict,
  amount numeric(12, 2) not null check (amount >= 0),
  currency text not null default 'MVR',
  created_at timestamptz not null default now(),
  unique (business_id, catalog_theme_id)
);

create index if not exists theme_purchases_business_id_idx on public.theme_purchases (business_id);
create index if not exists theme_purchases_catalog_theme_id_idx on public.theme_purchases (catalog_theme_id);

select private.apply_business_access('public.theme_purchases', 'admin');

create or replace function public.theme_marketplace()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', catalog.id,
    'slug', catalog.slug,
    'name', catalog.name,
    'description', catalog.description,
    'preview', catalog.preview,
    'price', catalog.price,
    'currency', catalog.currency
  ) order by catalog.price, catalog.name), '[]'::jsonb)
  from public.theme_catalog as catalog;
$$;

create or replace function public.theme_marketplace_theme(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', catalog.id,
    'slug', catalog.slug,
    'name', catalog.name,
    'description', catalog.description,
    'preview', catalog.preview,
    'price', catalog.price,
    'currency', catalog.currency
  )
  from public.theme_catalog as catalog
  where catalog.slug = p_slug;
$$;

create or replace function public.install_storefront_theme(p_business_id uuid, p_catalog_theme_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_catalog public.theme_catalog;
  v_theme_id uuid;
begin
  if not (private.is_business_admin(p_business_id) or private.is_platform_operator()) then
    raise exception 'Not allowed';
  end if;
  perform public.ensure_storefront(p_business_id);
  select catalog.* into v_catalog from public.theme_catalog as catalog where catalog.id = p_catalog_theme_id;
  if not found then
    raise exception 'Theme not found';
  end if;
  if v_catalog.price > 0 and not exists (
    select 1
    from public.theme_purchases as purchase
    where purchase.business_id = p_business_id
      and purchase.catalog_theme_id = v_catalog.id
  ) then
    raise exception 'Buy this theme before adding it';
  end if;
  select theme.id into v_theme_id
  from public.storefront_themes as theme
  where theme.business_id = p_business_id
    and theme.catalog_theme_id = v_catalog.id
    and theme.role = 'library'
  order by theme.updated_at desc
  limit 1;
  if v_theme_id is not null then
    return v_theme_id;
  end if;
  insert into public.storefront_themes (business_id, catalog_theme_id, name, role, files, settings)
  values (
    p_business_id,
    v_catalog.id,
    v_catalog.name,
    'library',
    v_catalog.files,
    private.theme_settings_from_files(v_catalog.files)
  )
  returning id into v_theme_id;
  return v_theme_id;
end;
$$;

create or replace function public.acquire_storefront_theme(p_business_id uuid, p_catalog_theme_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_catalog public.theme_catalog;
begin
  if not (private.is_business_admin(p_business_id) or private.is_platform_operator()) then
    raise exception 'Not allowed';
  end if;
  select catalog.* into v_catalog from public.theme_catalog as catalog where catalog.id = p_catalog_theme_id;
  if not found then
    raise exception 'Theme not found';
  end if;
  if v_catalog.price > 0 then
    insert into public.theme_purchases (business_id, catalog_theme_id, amount, currency)
    values (p_business_id, v_catalog.id, v_catalog.price, v_catalog.currency)
    on conflict (business_id, catalog_theme_id) do nothing;
  end if;
  return public.install_storefront_theme(p_business_id, p_catalog_theme_id);
end;
$$;

revoke all on function public.theme_marketplace() from public;
revoke all on function public.theme_marketplace_theme(text) from public;
revoke all on function public.acquire_storefront_theme(uuid, uuid) from public, anon;

grant execute on function public.theme_marketplace() to anon, authenticated, service_role;
grant execute on function public.theme_marketplace_theme(text) to anon, authenticated, service_role;
grant execute on function public.acquire_storefront_theme(uuid, uuid) to authenticated, service_role;
