-- Supplier, company reorder, sale locations, units, and taxes for the inventory product panel.

alter table public.products
  add column if not exists supplier_id uuid,
  add column if not exists company_reorder_level numeric(14, 3) not null default 0;

alter table public.products
  drop constraint if exists products_supplier_id_business_id_fkey;

alter table public.products
  add constraint products_supplier_id_business_id_fkey
    foreign key (supplier_id, business_id) references public.suppliers (id, business_id) on delete set null;

alter table public.products
  drop constraint if exists products_company_reorder_level_check;

alter table public.products
  add constraint products_company_reorder_level_check
    check (company_reorder_level >= 0);

create index if not exists products_supplier_id_idx on public.products (supplier_id);

create table if not exists public.product_locations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  product_id uuid not null,
  location_id uuid not null,
  applicable boolean not null default true,
  created_at timestamptz not null default now(),
  unique (product_id, location_id),
  unique (id, business_id),
  foreign key (product_id, business_id) references public.products (id, business_id) on delete cascade,
  foreign key (location_id, business_id) references public.locations (id, business_id) on delete cascade
);

create index if not exists product_locations_product_id_idx on public.product_locations (product_id);
create index if not exists product_locations_location_id_idx on public.product_locations (location_id);
create index if not exists product_locations_business_id_idx on public.product_locations (business_id);

create table if not exists public.product_units (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  product_id uuid not null,
  name text not null,
  factor numeric(14, 3) not null default 1 check (factor > 0),
  is_base boolean not null default false,
  is_default boolean not null default false,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  unique (product_id, name),
  unique (id, business_id),
  foreign key (product_id, business_id) references public.products (id, business_id) on delete cascade
);

create unique index if not exists product_units_one_base_idx
  on public.product_units (product_id)
  where is_base;

create unique index if not exists product_units_one_default_idx
  on public.product_units (product_id)
  where is_default;

create index if not exists product_units_product_id_idx on public.product_units (product_id);
create index if not exists product_units_business_id_idx on public.product_units (business_id);

create table if not exists public.product_taxes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  product_id uuid not null,
  name text not null,
  rate numeric(14, 3) not null default 0 check (rate >= 0),
  rate_kind text not null default 'percent' check (rate_kind in ('percent', 'fixed')),
  applicable boolean not null default true,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  unique (product_id, name),
  unique (id, business_id),
  foreign key (product_id, business_id) references public.products (id, business_id) on delete cascade
);

create index if not exists product_taxes_product_id_idx on public.product_taxes (product_id);
create index if not exists product_taxes_business_id_idx on public.product_taxes (business_id);

select private.apply_business_access('public.product_locations', 'staff');
select private.apply_business_access('public.product_units', 'staff');
select private.apply_business_access('public.product_taxes', 'staff');
