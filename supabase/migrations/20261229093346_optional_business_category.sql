-- Category is optional. Retail businesses still default to General.
-- Other industries can leave retail_category empty.

alter table public.businesses alter column retail_category drop not null;
alter table public.businesses alter column retail_category drop default;

alter table public.businesses drop constraint if exists businesses_retail_category_check;
alter table public.businesses
  add constraint businesses_retail_category_check
  check (
    retail_category is null
    or retail_category in ('retail', 'electronics', 'food_beverage')
  );

create or replace function private.industry_is_retail(p_industry_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $fn$
  select exists (
    select 1
    from public.company_industries as industry
    where industry.id = p_industry_id
      and lower(btrim(industry.name)) = 'retail'
  );
$fn$;

create or replace function private.default_retail_pack()
returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  if tg_table_name = 'companies' then
    if new.retail_category is null then
      new.retail_category := 'retail';
    end if;
    return new;
  end if;

  if new.retail_category is null and private.industry_is_retail(new.industry_id) then
    new.retail_category := 'retail';
  end if;

  if new.retail_category is not null and not private.industry_is_retail(new.industry_id) then
    new.retail_category := null;
  end if;

  return new;
end;
$fn$;

drop trigger if exists businesses_default_retail_pack on public.businesses;
create trigger businesses_default_retail_pack
before insert or update of retail_category, industry_id on public.businesses
for each row execute function private.default_retail_pack();

revoke all on function private.industry_is_retail(uuid) from public, anon, authenticated;
