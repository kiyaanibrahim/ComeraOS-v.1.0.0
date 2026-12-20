-- Each member keeps their own home widget layout for one business.

create or replace function private.home_layout_widgets_valid(widgets jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select
    jsonb_typeof(widgets) = 'array'
    and jsonb_array_length(widgets) <= 6
    and not exists (
      select 1
      from jsonb_array_elements(widgets) as entry(item)
      where jsonb_typeof(entry.item) <> 'object'
        or coalesce(entry.item->>'id', '') not in ('registers', 'net', 'today', 'month', 'stock', 'top')
        or coalesce(entry.item->>'column', '') not in ('full', 'main', 'side')
        or (entry.item->>'id' = 'registers' and entry.item->>'column' <> 'full')
        or (entry.item->>'id' <> 'registers' and entry.item->>'column' = 'full')
    )
    and (
      select count(*) = count(distinct entry.item->>'id')
      from jsonb_array_elements(widgets) as entry(item)
    );
$$;

revoke all on function private.home_layout_widgets_valid(jsonb) from public, anon;
grant execute on function private.home_layout_widgets_valid(jsonb) to authenticated;

create table public.home_layouts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  widgets jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  unique (business_id, user_id),
  check (private.home_layout_widgets_valid(widgets))
);

create index home_layouts_business_id_idx on public.home_layouts (business_id);
create index home_layouts_user_id_idx on public.home_layouts (user_id);

alter table public.home_layouts enable row level security;
revoke all on table public.home_layouts from public, anon, authenticated;
grant select, insert, update on table public.home_layouts to authenticated;

create policy select_own_home_layout on public.home_layouts
  for select to authenticated
  using (
    user_id = (select auth.uid())
    and (private.is_business_member(business_id) or (select private.is_platform_operator()))
  );

create policy insert_own_home_layout on public.home_layouts
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (private.is_business_member(business_id) or (select private.is_platform_operator()))
  );

create policy update_own_home_layout on public.home_layouts
  for update to authenticated
  using (
    user_id = (select auth.uid())
    and (private.is_business_member(business_id) or (select private.is_platform_operator()))
  )
  with check (
    user_id = (select auth.uid())
    and (private.is_business_member(business_id) or (select private.is_platform_operator()))
  );
