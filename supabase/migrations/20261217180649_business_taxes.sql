-- Business-level product taxes. Products toggle which of these apply.

create table if not exists public.business_taxes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null,
  code text not null,
  rate numeric(14, 3) not null default 0 check (rate >= 0),
  rate_kind text not null default 'percent' check (rate_kind in ('percent', 'fixed')),
  default_for_new boolean not null default false,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  unique (business_id, name),
  unique (business_id, code),
  unique (id, business_id)
);

create index if not exists business_taxes_business_id_idx on public.business_taxes (business_id);

do $$
declare
  tax record;
  next_code text;
  attempt integer;
begin
  for tax in
    select distinct on (product_tax.business_id, product_tax.name)
      product_tax.business_id,
      product_tax.name,
      product_tax.rate,
      product_tax.rate_kind
    from public.product_taxes as product_tax
    order by product_tax.business_id, product_tax.name, product_tax.created_at
  loop
    next_code := upper(substr(regexp_replace(tax.name, '[^A-Za-z0-9]', '', 'g'), 1, 4));
    if next_code = '' then
      next_code := 'T';
    end if;
    attempt := 1;
    while exists (
      select 1
      from public.business_taxes as business_tax
      where business_tax.business_id = tax.business_id
        and business_tax.code = next_code
    ) loop
      attempt := attempt + 1;
      next_code := upper(substr(regexp_replace(tax.name, '[^A-Za-z0-9]', '', 'g'), 1, 3)) || attempt::text;
    end loop;
    insert into public.business_taxes (business_id, name, code, rate, rate_kind)
    values (tax.business_id, tax.name, next_code, tax.rate, tax.rate_kind)
    on conflict (business_id, name) do nothing;
  end loop;
end $$;

alter table public.product_taxes
  add column if not exists business_tax_id uuid;

update public.product_taxes as product_tax
set business_tax_id = business_tax.id
from public.business_taxes as business_tax
where business_tax.business_id = product_tax.business_id
  and business_tax.name = product_tax.name
  and product_tax.business_tax_id is null;

alter table public.product_taxes
  drop constraint if exists product_taxes_business_tax_id_business_id_fkey;

alter table public.product_taxes
  add constraint product_taxes_business_tax_id_business_id_fkey
    foreign key (business_tax_id, business_id) references public.business_taxes (id, business_id) on delete cascade;

create unique index if not exists product_taxes_product_id_business_tax_id_key
  on public.product_taxes (product_id, business_tax_id)
  where business_tax_id is not null;

create index if not exists product_taxes_business_tax_id_idx on public.product_taxes (business_tax_id);

select private.apply_business_access('public.business_taxes', 'staff');
