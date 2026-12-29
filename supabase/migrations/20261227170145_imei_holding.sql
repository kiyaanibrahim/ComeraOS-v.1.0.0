-- IMEI holding: shipment units wait here until every phone has an IMEI,
-- then the destination location can receive the stock.

alter table public.categories
  add column if not exists tracks_imei boolean not null default false;

alter table public.products
  add column if not exists track_imei boolean not null default false;

create table public.stock_holds (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  shipment_id uuid not null,
  shipment_line_id uuid not null,
  product_id uuid not null,
  location_id uuid not null,
  quantity numeric(14, 3) not null,
  status text not null default 'holding',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, business_id),
  check (quantity > 0),
  check (status in ('holding', 'ready', 'received')),
  foreign key (shipment_id, business_id) references public.shipments (id, business_id) on delete restrict,
  foreign key (shipment_line_id, business_id) references public.shipment_lines (id, business_id) on delete restrict,
  foreign key (product_id, business_id) references public.products (id, business_id) on delete restrict,
  foreign key (location_id, business_id) references public.locations (id, business_id) on delete restrict
);

create index stock_holds_business_id_idx on public.stock_holds (business_id);
create index stock_holds_shipment_id_idx on public.stock_holds (shipment_id);
create index stock_holds_shipment_line_id_idx on public.stock_holds (shipment_line_id);
create index stock_holds_product_id_idx on public.stock_holds (product_id);
create index stock_holds_location_id_idx on public.stock_holds (location_id);
create index stock_holds_business_status_idx on public.stock_holds (business_id, status);

create table public.product_imeis (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  hold_id uuid,
  product_id uuid not null,
  location_id uuid,
  shipment_line_id uuid,
  imei text,
  status text not null default 'holding',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, business_id),
  check (status in ('holding', 'in_stock', 'sold', 'written_off')),
  check (imei is null or imei ~ '^[0-9]{15}$'),
  foreign key (hold_id, business_id) references public.stock_holds (id, business_id) on delete restrict,
  foreign key (product_id, business_id) references public.products (id, business_id) on delete restrict,
  foreign key (location_id, business_id) references public.locations (id, business_id) on delete restrict,
  foreign key (shipment_line_id, business_id) references public.shipment_lines (id, business_id) on delete restrict
);

create unique index product_imeis_business_imei_key
  on public.product_imeis (business_id, imei)
  where imei is not null;

create index product_imeis_business_id_idx on public.product_imeis (business_id);
create index product_imeis_hold_id_idx on public.product_imeis (hold_id);
create index product_imeis_product_id_idx on public.product_imeis (product_id);
create index product_imeis_location_id_idx on public.product_imeis (location_id);
create index product_imeis_shipment_line_id_idx on public.product_imeis (shipment_line_id);
create index product_imeis_hold_status_idx on public.product_imeis (hold_id, status);

create trigger stock_holds_set_updated_at
before update on public.stock_holds
for each row execute function private.set_updated_at();

create trigger product_imeis_set_updated_at
before update on public.product_imeis
for each row execute function private.set_updated_at();

alter table public.stock_holds enable row level security;
alter table public.product_imeis enable row level security;

revoke all on table public.stock_holds from public, anon, authenticated;
revoke all on table public.product_imeis from public, anon, authenticated;
grant select on table public.stock_holds to authenticated;
grant select on table public.product_imeis to authenticated;

create policy select_stock_hold on public.stock_holds
for select to authenticated
using (private.is_business_member(business_id) or (select private.is_platform_operator()));

create policy select_product_imei on public.product_imeis
for select to authenticated
using (private.is_business_member(business_id) or (select private.is_platform_operator()));

create or replace function private.normalize_imei(p_imei text)
returns text
language plpgsql
immutable
set search_path = ''
as $fn$
declare
  v_imei text := regexp_replace(coalesce(p_imei, ''), '\D', '', 'g');
  v_sum integer := 0;
  v_digit integer;
  v_i integer;
begin
  if v_imei !~ '^[0-9]{15}$' then
    raise exception 'IMEI must be 15 digits';
  end if;

  for v_i in 1..15 loop
    v_digit := substr(v_imei, v_i, 1)::integer;
    if (15 - v_i) % 2 = 1 then
      v_digit := v_digit * 2;
      if v_digit > 9 then
        v_digit := v_digit - 9;
      end if;
    end if;
    v_sum := v_sum + v_digit;
  end loop;

  if v_sum % 10 <> 0 then
    raise exception 'IMEI check digit is invalid';
  end if;

  return v_imei;
end;
$fn$;

create or replace function private.category_tracks_imei(p_category_id uuid, p_business_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $fn$
  select exists (
    select 1
    from public.categories as category
    left join public.categories as parent
      on parent.id = category.parent_id
     and parent.business_id = category.business_id
    where category.id = p_category_id
      and category.business_id = p_business_id
      and (category.tracks_imei or coalesce(parent.tracks_imei, false))
  );
$fn$;

create or replace function private.sync_product_track_imei()
returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  new.track_imei := private.category_tracks_imei(new.category_id, new.business_id);
  return new;
end;
$fn$;

drop trigger if exists products_sync_track_imei on public.products;
create trigger products_sync_track_imei
before insert or update of category_id, business_id on public.products
for each row execute function private.sync_product_track_imei();

create or replace function private.refresh_category_track_imei()
returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  update public.products as product
  set track_imei = private.category_tracks_imei(product.category_id, product.business_id)
  where product.business_id = new.business_id
    and (
      product.category_id = new.id
      or product.category_id in (
        select child.id
        from public.categories as child
        where child.parent_id = new.id
          and child.business_id = new.business_id
      )
    );
  return new;
end;
$fn$;

drop trigger if exists categories_refresh_track_imei on public.categories;
create trigger categories_refresh_track_imei
after insert or update of tracks_imei, parent_id on public.categories
for each row execute function private.refresh_category_track_imei();

create or replace function private.refresh_hold_status(p_hold_id uuid)
returns void
language plpgsql
set search_path = ''
as $fn$
declare
  v_missing integer;
  v_status text;
begin
  select hold.status into v_status
  from public.stock_holds as hold
  where hold.id = p_hold_id
  for update;

  if v_status is null or v_status = 'received' then
    return;
  end if;

  select count(*) into v_missing
  from public.product_imeis as unit
  where unit.hold_id = p_hold_id
    and unit.imei is null;

  update public.stock_holds as hold
  set status = case when v_missing = 0 then 'ready' else 'holding' end
  where hold.id = p_hold_id;
end;
$fn$;

create or replace function private.hold_shipment_units(
  p_business_id uuid,
  p_shipment_id uuid,
  p_line_id uuid,
  p_product_id uuid,
  p_location_id uuid,
  p_quantity numeric
) returns uuid
language plpgsql
set search_path = ''
as $fn$
declare
  v_hold uuid;
  v_i integer;
  v_qty integer;
begin
  if p_quantity <> trunc(p_quantity) then
    raise exception 'IMEI products must be received as whole units';
  end if;

  v_qty := p_quantity::integer;
  if v_qty <= 0 then
    raise exception 'Quantity must be greater than zero';
  end if;

  insert into public.stock_holds (
    business_id, shipment_id, shipment_line_id, product_id, location_id, quantity, status
  ) values (
    p_business_id, p_shipment_id, p_line_id, p_product_id, p_location_id, v_qty, 'holding'
  ) returning id into v_hold;

  for v_i in 1..v_qty loop
    insert into public.product_imeis (
      business_id, hold_id, product_id, location_id, shipment_line_id, status
    ) values (
      p_business_id, v_hold, p_product_id, p_location_id, p_line_id, 'holding'
    );
  end loop;

  return v_hold;
end;
$fn$;

create or replace function private.post_received_stock(
  p_business_id uuid,
  p_product_id uuid,
  p_location_id uuid,
  p_quantity numeric,
  p_unit_cost numeric,
  p_track boolean,
  p_reference text
) returns void
language plpgsql
set search_path = ''
as $fn$
declare
  v_on_hand numeric(14, 3);
  v_product_cost numeric(14, 2);
  v_new_cost numeric(14, 2);
  v_batch uuid;
begin
  select product.cost into v_product_cost
  from public.products as product
  where product.id = p_product_id
    and product.business_id = p_business_id;

  select coalesce(sum(balance.quantity), 0)
  into v_on_hand
  from public.inventory_balances as balance
  where balance.business_id = p_business_id
    and balance.product_id = p_product_id;

  if v_on_hand <= 0 then
    v_new_cost := round(p_unit_cost, 2);
  else
    v_new_cost := round(
      (v_on_hand * v_product_cost + p_quantity * p_unit_cost) / (v_on_hand + p_quantity),
      2
    );
  end if;

  update public.products as product
  set cost = v_new_cost
  where product.id = p_product_id
    and product.business_id = p_business_id;

  insert into public.inventory_balances (business_id, product_id, location_id, quantity)
  values (p_business_id, p_product_id, p_location_id, p_quantity)
  on conflict (business_id, product_id, location_id)
  do update set quantity = public.inventory_balances.quantity + excluded.quantity,
                updated_at = now();

  v_batch := null;
  if p_track then
    insert into public.batches (business_id, product_id, location_id, lot_code, quantity)
    values (p_business_id, p_product_id, p_location_id, p_reference, p_quantity)
    on conflict (business_id, product_id, lot_code)
    do update set quantity = public.batches.quantity + excluded.quantity,
                  updated_at = now()
    returning id into v_batch;
  end if;

  insert into public.inventory_movements (
    business_id, product_id, location_id, batch_id, quantity, reason, reference, created_by
  ) values (
    p_business_id, p_product_id, p_location_id, v_batch, p_quantity,
    'procurement_receipt', p_reference, auth.uid()
  );
end;
$fn$;

create or replace function private.shipment_holds_open(p_shipment_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $fn$
  select exists (
    select 1
    from public.stock_holds as hold
    where hold.shipment_id = p_shipment_id
      and hold.status <> 'received'
  );
$fn$;

create or replace function private.receive_shipment(p_shipment_id uuid, p_lines jsonb default null)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_business uuid;
  v_location uuid;
  v_status text;
  v_reference text;
  v_direction text;
  v_line record;
  v_recv numeric(14, 3);
  v_posted boolean := false;
  v_held boolean := false;
begin
  select shipment.business_id, shipment.location_id, shipment.status, shipment.reference, shipment.direction
  into v_business, v_location, v_status, v_reference, v_direction
  from public.shipments as shipment
  where shipment.id = p_shipment_id
  for update;

  if not found then
    raise exception 'Shipment not found';
  end if;

  if not (private.is_business_member(v_business) or private.is_platform_operator()) then
    raise exception 'You are not a member of this business';
  end if;

  if v_direction <> 'inbound' then
    raise exception 'Only inbound shipments receive stock';
  end if;

  if v_status = 'cancelled' then
    raise exception 'A cancelled shipment cannot receive stock';
  end if;

  if v_status = 'delivered' then
    return;
  end if;

  if v_location is null then
    raise exception 'Choose a destination location before receiving';
  end if;

  if p_lines is not null and (
    jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0
  ) then
    raise exception 'Choose a quantity to receive';
  end if;

  if p_lines is not null and exists (
    select 1
    from jsonb_array_elements(p_lines) as element(value)
    where not exists (
      select 1
      from public.shipment_lines as line
      where line.id = (element.value->>'line_id')::uuid
        and line.shipment_id = p_shipment_id
    )
  ) then
    raise exception 'A line on this receipt is not part of the shipment';
  end if;

  for v_line in
    select
      line.id,
      line.product_id,
      line.quantity,
      line.quantity_received,
      line.unit_landing_cost,
      product.track_inventory,
      product.track_imei,
      product.name as product_name
    from public.shipment_lines as line
    join public.products as product
      on product.id = line.product_id
     and product.business_id = line.business_id
    where line.shipment_id = p_shipment_id
      and line.quantity_received < line.quantity
      and (
        p_lines is null
        or line.id in (
          select (element.value->>'line_id')::uuid
          from jsonb_array_elements(p_lines) as element(value)
        )
      )
    order by line.position, line.id
  loop
    if p_lines is null then
      v_recv := v_line.quantity - v_line.quantity_received;
    else
      select (element.value->>'quantity')::numeric
      into v_recv
      from jsonb_array_elements(p_lines) as element(value)
      where (element.value->>'line_id')::uuid = v_line.id
      limit 1;

      if v_recv is null or v_recv <= 0 then
        raise exception 'Quantity must be greater than zero';
      end if;

      if v_recv > v_line.quantity - v_line.quantity_received then
        raise exception 'Quantity exceeds what is still outstanding for %', v_line.product_name;
      end if;
    end if;

    if v_line.track_imei then
      perform private.hold_shipment_units(
        v_business, p_shipment_id, v_line.id, v_line.product_id, v_location, v_recv
      );
      v_held := true;
    else
      perform private.post_received_stock(
        v_business,
        v_line.product_id,
        v_location,
        v_recv,
        v_line.unit_landing_cost,
        v_line.track_inventory,
        coalesce(v_reference, p_shipment_id::text)
      );
    end if;

    update public.shipment_lines as line
    set quantity_received = line.quantity_received + v_recv
    where line.id = v_line.id;

    v_posted := true;
  end loop;

  if p_lines is not null and not v_posted then
    raise exception 'Nothing outstanding to receive';
  end if;

  if not exists (
    select 1
    from public.shipment_lines as line
    where line.shipment_id = p_shipment_id
      and line.quantity_received < line.quantity
  ) then
    update public.shipments as shipment
    set status = 'delivered'
    where shipment.id = p_shipment_id;

    insert into public.shipment_events (business_id, shipment_id, status, note, actor_id)
    values (
      v_business,
      p_shipment_id,
      'delivered',
      case
        when v_held or private.shipment_holds_open(p_shipment_id)
          then 'Received into holding for IMEI assignment'
        else 'Received into inventory'
      end,
      auth.uid()
    );
  elsif v_posted then
    insert into public.shipment_events (business_id, shipment_id, status, note, actor_id)
    values (
      v_business,
      p_shipment_id,
      v_status,
      case
        when v_held then 'Partial receipt held for IMEI assignment'
        else 'Partial receipt posted to inventory'
      end,
      auth.uid()
    );
  end if;

  if v_posted then
    insert into public.audit_events (business_id, actor_id, action, entity, entity_id, payload)
    values (
      v_business, auth.uid(), 'shipment.received', 'shipments', p_shipment_id,
      jsonb_build_object('reference', v_reference, 'held', v_held)
    );
  end if;
end;
$fn$;

create or replace function private.confirm_shipment_actuals(
  p_shipment_id uuid,
  p_package_count integer,
  p_charges jsonb,
  p_batch_references jsonb,
  p_chargeable_weight_kg numeric default null,
  p_freight_per_kg numeric default null
) returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_business uuid;
  v_status text;
  v_received boolean;
begin
  select shipment.business_id, shipment.status
  into v_business, v_status
  from public.shipments as shipment
  where shipment.id = p_shipment_id
  for update;

  if not found then
    raise exception 'Shipment not found';
  end if;

  if not (private.is_business_member(v_business) or private.is_platform_operator()) then
    raise exception 'You are not a member of this business';
  end if;

  if v_status = 'cancelled' then
    raise exception 'A cancelled shipment cannot receive stock';
  end if;

  if v_status = 'delivered' then
    raise exception 'This shipment is already closed';
  end if;

  select exists (
    select 1
    from public.shipment_lines as line
    where line.shipment_id = p_shipment_id
      and line.quantity_received > 0
  )
  into v_received;

  if not v_received then
    perform private.save_shipment_actuals(
      p_shipment_id,
      p_package_count,
      p_charges,
      p_batch_references,
      p_chargeable_weight_kg,
      p_freight_per_kg
    );
  end if;

  perform private.assert_shipment_actuals(p_shipment_id);

  update public.shipments as shipment
  set actuals_locked = true
  where shipment.id = p_shipment_id;

  perform private.receive_shipment(p_shipment_id, null);

  update public.shipments as shipment
  set stage = 'stock_added'
  where shipment.id = p_shipment_id
    and shipment.stage <> 'stock_added'
    and not private.shipment_holds_open(p_shipment_id);
end;
$fn$;

create or replace function private.assign_hold_imei(p_unit_id uuid, p_imei text)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_unit public.product_imeis%rowtype;
  v_imei text;
  v_hold_status text;
begin
  select unit.* into v_unit
  from public.product_imeis as unit
  where unit.id = p_unit_id
  for update;

  if not found then
    raise exception 'Holding unit not found';
  end if;

  if not (private.is_business_member(v_unit.business_id) or private.is_platform_operator()) then
    raise exception 'You are not a member of this business';
  end if;

  if v_unit.status <> 'holding' or v_unit.hold_id is null then
    raise exception 'This unit is not waiting for an IMEI';
  end if;

  select hold.status into v_hold_status
  from public.stock_holds as hold
  where hold.id = v_unit.hold_id
  for update;

  if v_hold_status = 'received' then
    raise exception 'This holding lot is already in inventory';
  end if;

  v_imei := private.normalize_imei(p_imei);

  if exists (
    select 1
    from public.product_imeis as other
    where other.business_id = v_unit.business_id
      and other.imei = v_imei
      and other.id <> v_unit.id
  ) then
    raise exception 'IMEI % is already assigned', v_imei;
  end if;

  update public.product_imeis as unit
  set imei = v_imei
  where unit.id = v_unit.id;

  perform private.refresh_hold_status(v_unit.hold_id);
end;
$fn$;

create or replace function private.assign_hold_imeis(p_hold_id uuid, p_imeis jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_hold public.stock_holds%rowtype;
  v_imei text;
  v_unit uuid;
  v_count integer;
  v_needed integer;
begin
  select hold.* into v_hold
  from public.stock_holds as hold
  where hold.id = p_hold_id
  for update;

  if not found then
    raise exception 'Holding lot not found';
  end if;

  if not (private.is_business_member(v_hold.business_id) or private.is_platform_operator()) then
    raise exception 'You are not a member of this business';
  end if;

  if v_hold.status = 'received' then
    raise exception 'This holding lot is already in inventory';
  end if;

  if p_imeis is null or jsonb_typeof(p_imeis) <> 'array' or jsonb_array_length(p_imeis) = 0 then
    raise exception 'Paste or scan at least one IMEI';
  end if;

  select count(*) into v_needed
  from public.product_imeis as unit
  where unit.hold_id = p_hold_id
    and unit.imei is null;

  v_count := jsonb_array_length(p_imeis);
  if v_count > v_needed then
    raise exception 'This lot only needs % more IMEI numbers', v_needed;
  end if;

  for v_imei in
    select private.normalize_imei(element.value #>> '{}')
    from jsonb_array_elements(p_imeis) as element(value)
  loop
    select unit.id into v_unit
    from public.product_imeis as unit
    where unit.hold_id = p_hold_id
      and unit.imei is null
    order by unit.created_at, unit.id
    limit 1
    for update;

    if v_unit is null then
      raise exception 'Every unit in this lot already has an IMEI';
    end if;

    if exists (
      select 1
      from public.product_imeis as other
      where other.business_id = v_hold.business_id
        and other.imei = v_imei
    ) then
      raise exception 'IMEI % is already assigned', v_imei;
    end if;

    update public.product_imeis as unit
    set imei = v_imei
    where unit.id = v_unit;
  end loop;

  perform private.refresh_hold_status(p_hold_id);
end;
$fn$;

create or replace function private.receive_stock_hold(p_hold_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_hold public.stock_holds%rowtype;
  v_missing integer;
  v_track boolean;
  v_cost numeric(14, 4);
  v_reference text;
  v_open_holds boolean;
  v_outstanding boolean;
begin
  select hold.* into v_hold
  from public.stock_holds as hold
  where hold.id = p_hold_id
  for update;

  if not found then
    raise exception 'Holding lot not found';
  end if;

  if not (private.is_business_member(v_hold.business_id) or private.is_platform_operator()) then
    raise exception 'You are not a member of this business';
  end if;

  if v_hold.status = 'received' then
    return;
  end if;

  select count(*) into v_missing
  from public.product_imeis as unit
  where unit.hold_id = p_hold_id
    and (unit.imei is null or unit.status <> 'holding');

  if v_missing > 0 then
    raise exception 'Assign an IMEI to every unit before this location can receive the stock';
  end if;

  select product.track_inventory into v_track
  from public.products as product
  where product.id = v_hold.product_id
    and product.business_id = v_hold.business_id;

  select line.unit_landing_cost into v_cost
  from public.shipment_lines as line
  where line.id = v_hold.shipment_line_id;

  select coalesce(shipment.reference, shipment.id::text) into v_reference
  from public.shipments as shipment
  where shipment.id = v_hold.shipment_id;

  perform private.post_received_stock(
    v_hold.business_id,
    v_hold.product_id,
    v_hold.location_id,
    v_hold.quantity,
    v_cost,
    v_track,
    v_reference
  );

  update public.product_imeis as unit
  set status = 'in_stock'
  where unit.hold_id = p_hold_id;

  update public.stock_holds as hold
  set status = 'received'
  where hold.id = p_hold_id;

  select private.shipment_holds_open(v_hold.shipment_id) into v_open_holds;
  select exists (
    select 1
    from public.shipment_lines as line
    where line.shipment_id = v_hold.shipment_id
      and line.quantity_received < line.quantity
  ) into v_outstanding;

  if not v_open_holds and not v_outstanding then
    update public.shipments as shipment
    set stage = 'stock_added'
    where shipment.id = v_hold.shipment_id
      and shipment.stage <> 'stock_added';
  end if;

  insert into public.audit_events (business_id, actor_id, action, entity, entity_id, payload)
  values (
    v_hold.business_id, auth.uid(), 'hold.received', 'stock_holds', p_hold_id,
    jsonb_build_object('shipment_id', v_hold.shipment_id, 'quantity', v_hold.quantity)
  );
end;
$fn$;

create or replace function public.assign_hold_imei(p_unit_id uuid, p_imei text)
returns void
language plpgsql
set search_path = ''
as $fn$
begin
  perform private.assign_hold_imei(p_unit_id, p_imei);
end;
$fn$;

create or replace function public.assign_hold_imeis(p_hold_id uuid, p_imeis jsonb)
returns void
language plpgsql
set search_path = ''
as $fn$
begin
  perform private.assign_hold_imeis(p_hold_id, p_imeis);
end;
$fn$;

create or replace function public.receive_stock_hold(p_hold_id uuid)
returns void
language plpgsql
set search_path = ''
as $fn$
begin
  perform private.receive_stock_hold(p_hold_id);
end;
$fn$;

revoke all on function private.normalize_imei(text) from public, anon, authenticated;
revoke all on function private.category_tracks_imei(uuid, uuid) from public, anon, authenticated;
revoke all on function private.sync_product_track_imei() from public, anon, authenticated;
revoke all on function private.refresh_category_track_imei() from public, anon, authenticated;
revoke all on function private.refresh_hold_status(uuid) from public, anon, authenticated;
revoke all on function private.hold_shipment_units(uuid, uuid, uuid, uuid, uuid, numeric) from public, anon, authenticated;
revoke all on function private.post_received_stock(uuid, uuid, uuid, numeric, numeric, boolean, text) from public, anon, authenticated;
revoke all on function private.shipment_holds_open(uuid) from public, anon, authenticated;
revoke all on function private.assign_hold_imei(uuid, text) from public, anon, authenticated;
revoke all on function private.assign_hold_imeis(uuid, jsonb) from public, anon, authenticated;
revoke all on function private.receive_stock_hold(uuid) from public, anon, authenticated;

grant execute on function private.assign_hold_imei(uuid, text) to authenticated;
grant execute on function private.assign_hold_imeis(uuid, jsonb) to authenticated;
grant execute on function private.receive_stock_hold(uuid) to authenticated;

revoke all on function public.assign_hold_imei(uuid, text) from public, anon;
revoke all on function public.assign_hold_imeis(uuid, jsonb) from public, anon;
revoke all on function public.receive_stock_hold(uuid) from public, anon;
grant execute on function public.assign_hold_imei(uuid, text) to authenticated, service_role;
grant execute on function public.assign_hold_imeis(uuid, jsonb) to authenticated, service_role;
grant execute on function public.receive_stock_hold(uuid) to authenticated, service_role;

-- Dreams Mobile: Electronics is the retail category that tracks IMEI.
insert into public.categories (business_id, name, slug, tracks_imei)
select business.id, 'Electronics', 'electronics', true
from public.businesses as business
where business.id in (
  '408441c5-48ea-4e5d-ac9b-12b4131d9314',
  '64b93fc3-a0ae-4cc2-aa6f-9783dfe06d54'
)
and not exists (
  select 1
  from public.categories as category
  where category.business_id = business.id
    and category.slug = 'electronics'
);

update public.categories as phones
set parent_id = electronics.id
from public.categories as electronics
where phones.business_id = electronics.business_id
  and phones.slug = 'phones'
  and electronics.slug = 'electronics'
  and phones.business_id in (
    '408441c5-48ea-4e5d-ac9b-12b4131d9314',
    '64b93fc3-a0ae-4cc2-aa6f-9783dfe06d54'
  );

update public.categories as category
set tracks_imei = true
where category.slug = 'electronics'
  and category.business_id in (
    '408441c5-48ea-4e5d-ac9b-12b4131d9314',
    '64b93fc3-a0ae-4cc2-aa6f-9783dfe06d54'
  );

update public.products as product
set track_imei = private.category_tracks_imei(product.category_id, product.business_id)
where product.business_id in (
  '408441c5-48ea-4e5d-ac9b-12b4131d9314',
  '64b93fc3-a0ae-4cc2-aa6f-9783dfe06d54'
);
