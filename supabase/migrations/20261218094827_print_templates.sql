-- Receipt layouts. Thermal prints now. A4 and A5 rows are stored for later.

create table if not exists public.print_templates (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  kind text not null check (kind in ('thermal', 'a4', 'a5')),
  name text not null,
  paper text not null,
  is_default boolean not null default false,
  options jsonb not null default '{}'::jsonb check (jsonb_typeof(options) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, kind)
);

create index if not exists print_templates_business_id_idx on public.print_templates (business_id);

create unique index if not exists print_templates_one_default_idx
  on public.print_templates (business_id)
  where is_default;

select private.apply_business_access('public.print_templates', 'admin');
