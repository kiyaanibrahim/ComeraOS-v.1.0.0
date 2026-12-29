-- Named retail packs per business. Base retail is the default. Electronics
-- can opt into IMEI. Company category is not copied onto every business.

alter table public.companies drop constraint if exists companies_retail_category_check;
alter table public.businesses drop constraint if exists businesses_retail_category_check;

update public.businesses
set retail_category = 'retail'
where slug = 'juicify-2';

update public.businesses
set retail_category = 'electronics'
where slug = 'dreams-mobile';

update public.businesses
set retail_category = 'retail'
where retail_category is null;

update public.companies as company
set retail_category = 'electronics'
where exists (
  select 1
  from public.businesses as business
  where business.company_id = company.id
    and business.retail_category = 'electronics'
);

update public.companies
set retail_category = 'retail'
where retail_category is null;

alter table public.companies
  add constraint companies_retail_category_check
  check (retail_category in ('retail', 'electronics'));

alter table public.businesses
  add constraint businesses_retail_category_check
  check (retail_category in ('retail', 'electronics'));

alter table public.companies alter column retail_category set default 'retail';
alter table public.businesses alter column retail_category set default 'retail';
alter table public.companies alter column retail_category set not null;
alter table public.businesses alter column retail_category set not null;

delete from public.categories as category
using public.businesses as business
where category.business_id = business.id
  and business.retail_category <> 'electronics'
  and category.slug = 'electronics'
  and category.tracks_imei
  and not exists (
    select 1
    from public.products as product
    where product.category_id = category.id
  );

update public.products as product
set track_imei = false
from public.businesses as business
where product.business_id = business.id
  and business.retail_category <> 'electronics'
  and product.track_imei;

create or replace function private.business_is_electronics(p_business_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $fn$
  select exists (
    select 1
    from public.businesses as business
    where business.id = p_business_id
      and business.retail_category = 'electronics'
  );
$fn$;

create or replace function private.default_retail_pack()
returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  if new.retail_category is null then
    new.retail_category := 'retail';
  end if;
  return new;
end;
$fn$;

drop trigger if exists businesses_copy_retail_category on public.businesses;
create trigger businesses_default_retail_pack
before insert or update of retail_category on public.businesses
for each row execute function private.default_retail_pack();

drop trigger if exists companies_copy_retail_category on public.companies;
create trigger companies_default_retail_pack
before insert or update of retail_category on public.companies
for each row execute function private.default_retail_pack();

drop trigger if exists companies_seed_electronics_category on public.companies;

create or replace function private.sync_product_track_imei()
returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  if not private.business_is_electronics(new.business_id) then
    if new.track_imei then
      raise exception 'IMEI tracking is only for Electronics';
    end if;
    new.track_imei := false;
  end if;
  return new;
end;
$fn$;

drop trigger if exists products_sync_track_imei on public.products;
create trigger products_sync_track_imei
before insert or update of track_imei, category_id, business_id on public.products
for each row execute function private.sync_product_track_imei();

create or replace function private.refresh_category_track_imei()
returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  if not private.business_is_electronics(new.business_id) then
    update public.products as product
    set track_imei = false
    where product.business_id = new.business_id
      and product.track_imei;
  end if;
  return new;
end;
$fn$;

create or replace function private.clear_business_imei_when_not_electronics()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if new.retail_category is distinct from 'electronics' and old.retail_category = 'electronics' then
    update public.products as product
    set track_imei = false
    where product.business_id = new.id
      and product.track_imei;
  end if;
  return new;
end;
$fn$;

drop trigger if exists businesses_clear_imei_off_electronics on public.businesses;
create trigger businesses_clear_imei_off_electronics
after update of retail_category on public.businesses
for each row execute function private.clear_business_imei_when_not_electronics();

create or replace function public.save_product(p_business_id uuid, p_payload jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $fn$
declare
  v_result jsonb;
  v_product_id uuid;
  v_track_imei boolean := coalesce((p_payload->>'track_imei')::boolean, false);
begin
  v_result := private.save_product(p_business_id, p_payload);
  if not v_track_imei then
    return v_result;
  end if;
  v_product_id := (v_result->>'id')::uuid;
  update public.products as product
  set track_imei = true
  where product.business_id = p_business_id
    and (product.id = v_product_id or product.parent_id = v_product_id);
  return v_result;
end;
$fn$;

revoke all on function private.business_is_electronics(uuid) from public, anon, authenticated;
revoke all on function private.default_retail_pack() from public, anon, authenticated;
revoke all on function private.clear_business_imei_when_not_electronics() from public, anon, authenticated;
revoke all on function public.save_product(uuid, jsonb) from public, anon;
grant execute on function public.save_product(uuid, jsonb) to authenticated, service_role;
