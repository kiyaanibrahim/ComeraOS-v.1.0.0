create or replace function private.locations_keep_attached_warehouse_active()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind = 'warehouse' and new.parent_store_id is not null then
    if exists (
      select 1
      from public.locations as store
      where store.id = new.parent_store_id
        and store.is_active
    ) then
      new.is_active := true;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function private.locations_keep_attached_warehouse_active() from public, anon, authenticated;

drop trigger if exists locations_keep_attached_warehouse_active on public.locations;

create trigger locations_keep_attached_warehouse_active
  before insert or update of is_active, parent_store_id, kind
  on public.locations
  for each row
  execute function private.locations_keep_attached_warehouse_active();

create or replace function private.locations_activate_store_warehouse()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind in ('store', 'site') and new.is_active then
    update public.locations
    set is_active = true
    where parent_store_id = new.id
      and kind = 'warehouse'
      and is_active = false;
  end if;
  return new;
end;
$$;

revoke all on function private.locations_activate_store_warehouse() from public, anon, authenticated;

drop trigger if exists locations_activate_store_warehouse on public.locations;

create trigger locations_activate_store_warehouse
  after insert or update of is_active
  on public.locations
  for each row
  execute function private.locations_activate_store_warehouse();

update public.locations as warehouse
set is_active = true
from public.locations as store
where warehouse.parent_store_id = store.id
  and warehouse.kind = 'warehouse'
  and store.kind in ('store', 'site')
  and store.is_active
  and warehouse.is_active = false;
