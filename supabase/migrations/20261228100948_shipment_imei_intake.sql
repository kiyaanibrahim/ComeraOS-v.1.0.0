-- Shipment IMEI intake: post a shipment's phone units together and
-- split them across stores as transfer requests linked to that shipment.

alter table public.stock_transfers
  add column shipment_id uuid,
  add constraint stock_transfers_shipment_fkey
    foreign key (shipment_id, business_id) references public.shipments (id, business_id) on delete restrict;

create index stock_transfers_shipment_id_idx on public.stock_transfers (shipment_id);

create or replace function private.receive_shipment_imeis(p_shipment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_business uuid;
  v_hold uuid;
  v_count integer := 0;
begin
  select shipment.business_id into v_business
  from public.shipments as shipment
  where shipment.id = p_shipment_id
  for update;

  if not found then
    raise exception 'Shipment not found';
  end if;

  perform private.require_stock_member(v_business);

  if exists (
    select 1
    from public.stock_holds as hold
    join public.product_imeis as unit on unit.hold_id = hold.id
    where hold.shipment_id = p_shipment_id
      and hold.status <> 'received'
      and unit.imei is null
  ) then
    raise exception 'Assign an IMEI to every unit before adding this shipment to inventory';
  end if;

  for v_hold in
    select hold.id
    from public.stock_holds as hold
    where hold.shipment_id = p_shipment_id
      and hold.status <> 'received'
    order by hold.created_at, hold.id
  loop
    perform private.receive_stock_hold(v_hold);
    v_count := v_count + 1;
  end loop;

  if v_count = 0 then
    raise exception 'This shipment has no phone units waiting for inventory';
  end if;
end;
$fn$;

create or replace function private.distribute_shipment_stock(p_shipment_id uuid, p_allocations jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_business uuid;
  v_location uuid;
  v_allocation jsonb;
  v_to uuid;
  v_imeis text[];
  v_seen text[] := '{}';
  v_stores uuid[] := '{}';
  v_imei text;
  v_lines jsonb;
  v_transfer uuid;
  v_count integer := 0;
begin
  select shipment.business_id, shipment.location_id into v_business, v_location
  from public.shipments as shipment
  where shipment.id = p_shipment_id
  for update;

  if not found then
    raise exception 'Shipment not found';
  end if;

  perform private.require_stock_member(v_business);

  if v_location is null then
    raise exception 'This shipment has no destination location';
  end if;

  if p_allocations is null or jsonb_typeof(p_allocations) <> 'array' or jsonb_array_length(p_allocations) = 0 then
    raise exception 'Choose at least one store to send stock to';
  end if;

  for v_allocation in select element.value from jsonb_array_elements(p_allocations) as element(value)
  loop
    v_to := (v_allocation->>'to_location_id')::uuid;
    if v_to is null or not exists (
      select 1 from public.locations as location
      where location.id = v_to and location.business_id = v_business
    ) then
      raise exception 'Choose a store in this business';
    end if;
    if v_to = v_location then
      raise exception 'Choose a store other than the shipment destination';
    end if;
    if v_to = any (v_stores) then
      raise exception 'Each store can only be listed once';
    end if;
    v_stores := v_stores || v_to;

    if jsonb_typeof(v_allocation->'imeis') is distinct from 'array' or jsonb_array_length(v_allocation->'imeis') = 0 then
      raise exception 'Choose at least one unit for each store';
    end if;

    v_imeis := array(
      select private.normalize_imei(element.value)
      from jsonb_array_elements_text(v_allocation->'imeis') as element(value)
    );

    foreach v_imei in array v_imeis
    loop
      if v_imei = any (v_seen) then
        raise exception 'IMEI % is listed more than once', v_imei;
      end if;
      v_seen := v_seen || v_imei;

      perform 1
      from public.product_imeis as unit
      join public.stock_holds as hold on hold.id = unit.hold_id
      where unit.business_id = v_business
        and unit.imei = v_imei
        and hold.shipment_id = p_shipment_id
        and unit.status = 'in_stock'
        and unit.location_id = v_location
      for update of unit;

      if not found then
        raise exception 'IMEI % is not in stock at the shipment destination', v_imei;
      end if;

      if exists (
        select 1
        from public.stock_transfer_lines as line
        join public.stock_transfers as transfer on transfer.id = line.transfer_id
        where transfer.business_id = v_business
          and transfer.status in ('requested', 'partly_received')
          and line.received_qty < line.requested_qty
          and v_imei = any (line.imeis)
      ) then
        raise exception 'IMEI % is already on an open transfer', v_imei;
      end if;
    end loop;

    select jsonb_agg(jsonb_build_object(
      'product_id', grouped.product_id,
      'quantity', cardinality(grouped.imeis),
      'imeis', to_jsonb(grouped.imeis)
    ))
    into v_lines
    from (
      select unit.product_id, array_agg(unit.imei order by unit.created_at, unit.id) as imeis
      from public.product_imeis as unit
      where unit.business_id = v_business
        and unit.imei = any (v_imeis)
      group by unit.product_id
    ) as grouped;

    v_transfer := public.create_stock_transfer(v_business, v_location, v_to, v_lines);
    update public.stock_transfers set shipment_id = p_shipment_id where id = v_transfer;
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$fn$;

create or replace function public.receive_shipment_imeis(p_shipment_id uuid)
returns void
language plpgsql
set search_path = ''
as $fn$
begin
  perform private.receive_shipment_imeis(p_shipment_id);
end;
$fn$;

create or replace function public.distribute_shipment_stock(p_shipment_id uuid, p_allocations jsonb)
returns integer
language plpgsql
set search_path = ''
as $fn$
begin
  return private.distribute_shipment_stock(p_shipment_id, p_allocations);
end;
$fn$;

revoke all on function private.receive_shipment_imeis(uuid) from public, anon, authenticated;
revoke all on function private.distribute_shipment_stock(uuid, jsonb) from public, anon, authenticated;
grant execute on function private.receive_shipment_imeis(uuid) to authenticated;
grant execute on function private.distribute_shipment_stock(uuid, jsonb) to authenticated;

revoke all on function public.receive_shipment_imeis(uuid) from public, anon;
revoke all on function public.distribute_shipment_stock(uuid, jsonb) from public, anon;
grant execute on function public.receive_shipment_imeis(uuid) to authenticated, service_role;
grant execute on function public.distribute_shipment_stock(uuid, jsonb) to authenticated, service_role;
