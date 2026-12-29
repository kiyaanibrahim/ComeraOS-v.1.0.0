-- A store's back-room warehouse hangs off the store. A standalone warehouse is its own
-- location, and stores may link one as a stock source. Nothing is deleted.

alter table public.locations
  add column parent_store_id uuid,
  add column stock_warehouse_id uuid;

alter table public.locations
  add constraint locations_parent_store_id_business_id_fkey
  foreign key (parent_store_id, business_id)
  references public.locations (id, business_id)
  on delete restrict;

alter table public.locations
  add constraint locations_stock_warehouse_id_business_id_fkey
  foreign key (stock_warehouse_id, business_id)
  references public.locations (id, business_id)
  on delete restrict;

alter table public.locations
  add constraint locations_parent_store_not_self
  check (parent_store_id is null or parent_store_id <> id);

alter table public.locations
  add constraint locations_stock_warehouse_not_self
  check (stock_warehouse_id is null or stock_warehouse_id <> id);

create index locations_parent_store_business_idx
  on public.locations (parent_store_id, business_id);

create index locations_stock_warehouse_business_idx
  on public.locations (stock_warehouse_id, business_id);

-- Replace the old "an active store needs a warehouse" check before rewriting links.
-- Otherwise a store whose warehouse gets attached to a different store fails the update.
create or replace function private.locations_check_fulfillment()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_parent_kind text;
  v_stock_kind text;
  v_stock_parent uuid;
begin
  if tg_op = 'UPDATE'
    and old.kind in ('store', 'site')
    and new.kind not in ('store', 'site')
    and exists (
      select 1
      from public.registers as register
      where register.location_id = new.id
        and register.business_id = new.business_id
    )
  then
    raise exception 'Move registers off this store before changing its kind';
  end if;

  if new.kind = 'warehouse' then
    new.fulfillment_warehouse_id := null;
    new.stock_warehouse_id := null;
    if new.parent_store_id is not null then
      select location.kind
      into v_parent_kind
      from public.locations as location
      where location.id = new.parent_store_id
        and location.business_id = new.business_id;
      if v_parent_kind is null or v_parent_kind not in ('store', 'site') then
        raise exception 'Attach the warehouse to a store in this business';
      end if;
    end if;
    return new;
  end if;

  if new.kind not in ('store', 'site') then
    new.parent_store_id := null;
    new.stock_warehouse_id := null;
    return new;
  end if;

  new.parent_store_id := null;

  if new.stock_warehouse_id is not null then
    select location.kind, location.parent_store_id
    into v_stock_kind, v_stock_parent
    from public.locations as location
    where location.id = new.stock_warehouse_id
      and location.business_id = new.business_id;
    if v_stock_kind is distinct from 'warehouse' or v_stock_parent is not null then
      raise exception 'Link a standalone warehouse';
    end if;
  end if;

  new.fulfillment_warehouse_id := coalesce(
    (
      select warehouse.id
      from public.locations as warehouse
      where warehouse.parent_store_id = new.id
        and warehouse.business_id = new.business_id
        and warehouse.kind = 'warehouse'
      order by warehouse.created_at, warehouse.id
      limit 1
    ),
    new.stock_warehouse_id
  );

  return new;
end;
$$;

drop trigger locations_check_fulfillment on public.locations;

create trigger locations_check_fulfillment
  before insert or update of kind, is_active, fulfillment_warehouse_id, business_id, parent_store_id, stock_warehouse_id
  on public.locations
  for each row
  execute function private.locations_check_fulfillment();

-- Same name in one business: the warehouse is that store's back room.
-- One warehouse per store, and one store per warehouse. Older rows win ties.
with matches as (
  select
    warehouse.id as warehouse_id,
    store.id as store_id,
    store.created_at as store_created_at,
    warehouse.created_at as warehouse_created_at
  from public.locations as store
  join public.locations as warehouse
    on warehouse.business_id = store.business_id
    and warehouse.kind = 'warehouse'
    and warehouse.id <> store.id
    and lower(btrim(warehouse.name)) = lower(btrim(store.name))
  where store.kind in ('store', 'site')
),
one_warehouse as (
  select distinct on (store_id)
    warehouse_id,
    store_id,
    store_created_at
  from matches
  order by store_id, warehouse_created_at, warehouse_id
),
picked as (
  select distinct on (warehouse_id)
    warehouse_id,
    store_id
  from one_warehouse
  order by warehouse_id, store_created_at, store_id
)
update public.locations as warehouse
set
  parent_store_id = picked.store_id,
  address = store.address,
  place_id = store.place_id
from picked
join public.locations as store on store.id = picked.store_id
where warehouse.id = picked.warehouse_id;

-- A fulfillment link that still points at a standalone warehouse becomes the stock source.
update public.locations as store
set stock_warehouse_id = store.fulfillment_warehouse_id
where store.kind in ('store', 'site')
  and store.fulfillment_warehouse_id is not null
  and exists (
    select 1
    from public.locations as warehouse
    where warehouse.id = store.fulfillment_warehouse_id
      and warehouse.business_id = store.business_id
      and warehouse.kind = 'warehouse'
      and warehouse.parent_store_id is null
  );

-- Resolved stock: the attached warehouse, otherwise the standalone link.
update public.locations as store
set fulfillment_warehouse_id = coalesce(
  (
    select warehouse.id
    from public.locations as warehouse
    where warehouse.parent_store_id = store.id
      and warehouse.business_id = store.business_id
      and warehouse.kind = 'warehouse'
    order by warehouse.created_at, warehouse.id
    limit 1
  ),
  store.stock_warehouse_id
)
where store.kind in ('store', 'site');

update public.registers as register
set warehouse_id = store.fulfillment_warehouse_id
from public.locations as store
where store.id = register.location_id
  and store.business_id = register.business_id
  and store.fulfillment_warehouse_id is not null
  and register.warehouse_id is distinct from store.fulfillment_warehouse_id;

create unique index locations_one_attached_warehouse_idx
  on public.locations (parent_store_id)
  where parent_store_id is not null;

create unique index registers_one_per_store_idx
  on public.registers (location_id)
  where location_id is not null;

create or replace function private.refresh_store_fulfillment(p_store_id uuid, p_business_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_next uuid;
begin
  select coalesce(
    (
      select warehouse.id
      from public.locations as warehouse
      where warehouse.parent_store_id = p_store_id
        and warehouse.business_id = p_business_id
        and warehouse.kind = 'warehouse'
      order by warehouse.created_at, warehouse.id
      limit 1
    ),
    (
      select store.stock_warehouse_id
      from public.locations as store
      where store.id = p_store_id
        and store.business_id = p_business_id
    )
  )
  into v_next;

  update public.locations as store
  set fulfillment_warehouse_id = v_next
  where store.id = p_store_id
    and store.business_id = p_business_id
    and store.fulfillment_warehouse_id is distinct from v_next;
end;
$$;

revoke all on function private.refresh_store_fulfillment(uuid, uuid) from public, anon, authenticated;

create or replace function private.locations_sync_registers()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind = 'warehouse' then
    if tg_op = 'UPDATE'
      and old.parent_store_id is not null
      and old.parent_store_id is distinct from new.parent_store_id
    then
      perform private.refresh_store_fulfillment(old.parent_store_id, new.business_id);
    end if;

    if new.parent_store_id is not null then
      update public.locations as store
      set stock_warehouse_id = null
      where store.business_id = new.business_id
        and store.stock_warehouse_id = new.id;

      perform private.refresh_store_fulfillment(new.parent_store_id, new.business_id);
    end if;

    return new;
  end if;

  if new.kind in ('store', 'site') and new.fulfillment_warehouse_id is not null then
    update public.registers as register
    set warehouse_id = new.fulfillment_warehouse_id
    where register.location_id = new.id
      and register.business_id = new.business_id
      and register.warehouse_id is distinct from new.fulfillment_warehouse_id;
  end if;

  return new;
end;
$$;

drop trigger locations_sync_registers on public.locations;

create trigger locations_sync_registers
  after insert or update
  on public.locations
  for each row
  execute function private.locations_sync_registers();
