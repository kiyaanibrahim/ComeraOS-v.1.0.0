-- Electronics holds post without a batch. Remaining F&B lots persist after a
-- partial receive. POS consumes unexpired lots soonest-first.

create or replace function private.receive_stock_hold(p_hold_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_hold public.stock_holds%rowtype;
  v_missing integer;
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
    false,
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

create or replace function private.save_remaining_shipment_lots(
  p_shipment_id uuid,
  p_batch_references jsonb
) returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_ref jsonb;
  v_line uuid;
begin
  if p_batch_references is null or jsonb_typeof(p_batch_references) <> 'array' then
    return;
  end if;

  for v_ref in
    select element.value
    from jsonb_array_elements(p_batch_references) as element(value)
  loop
    v_line := (v_ref->>'line_id')::uuid;
    update public.shipment_lines as line
    set batch_reference = coalesce(
          nullif(btrim(coalesce(v_ref->>'batch_reference', '')), ''),
          line.batch_reference
        ),
        expires_on = coalesce(
          nullif(btrim(coalesce(v_ref->>'expires_on', '')), '')::date,
          line.expires_on
        )
    where line.id = v_line
      and line.shipment_id = p_shipment_id
      and line.quantity_received < line.quantity;
  end loop;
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
  else
    perform private.save_remaining_shipment_lots(p_shipment_id, p_batch_references);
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

create or replace function private.deduct_product_stock(
  p_business_id uuid,
  p_product_id uuid,
  p_location_id uuid,
  p_quantity numeric,
  p_track boolean,
  p_reference text
) returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_left numeric(14, 3);
  v_take numeric(14, 3);
  v_batch record;
  v_track_expiry boolean := false;
  v_name text;
begin
  select product.track_expiry, product.name
  into v_track_expiry, v_name
  from public.products as product
  where product.id = p_product_id
    and product.business_id = p_business_id;

  insert into public.inventory_balances (business_id, product_id, location_id, quantity)
  values (p_business_id, p_product_id, p_location_id, -p_quantity)
  on conflict (business_id, product_id, location_id)
  do update set quantity = public.inventory_balances.quantity + excluded.quantity,
                updated_at = now();

  if coalesce(v_track_expiry, false) then
    v_left := p_quantity;
    for v_batch in
      select batch.id, batch.quantity
      from public.batches as batch
      where batch.business_id = p_business_id
        and batch.product_id = p_product_id
        and batch.location_id = p_location_id
        and batch.quantity > 0
        and batch.expires_on is not null
        and batch.expires_on >= current_date
      order by batch.expires_on, batch.created_at, batch.id
      for update
    loop
      exit when v_left <= 0;
      v_take := least(v_batch.quantity, v_left);
      update public.batches as batch set quantity = batch.quantity - v_take where batch.id = v_batch.id;
      insert into public.inventory_movements (business_id, product_id, location_id, batch_id, quantity, reason, reference, created_by)
      values (p_business_id, p_product_id, p_location_id, v_batch.id, -v_take, 'pos_sale', p_reference, auth.uid());
      v_left := v_left - v_take;
    end loop;
    if v_left > 0 then
      raise exception 'Not enough unexpired stock for %', coalesce(v_name, 'this product');
    end if;
  elsif p_track then
    v_left := p_quantity;
    for v_batch in
      select batch.id, batch.quantity from public.batches as batch
      where batch.business_id = p_business_id
        and batch.product_id = p_product_id
        and batch.location_id = p_location_id
        and batch.quantity > 0
      order by batch.created_at, batch.id
      for update
    loop
      exit when v_left <= 0;
      v_take := least(v_batch.quantity, v_left);
      update public.batches as batch set quantity = batch.quantity - v_take where batch.id = v_batch.id;
      insert into public.inventory_movements (business_id, product_id, location_id, batch_id, quantity, reason, reference, created_by)
      values (p_business_id, p_product_id, p_location_id, v_batch.id, -v_take, 'pos_sale', p_reference, auth.uid());
      v_left := v_left - v_take;
    end loop;
    if v_left > 0 then
      insert into public.inventory_movements (business_id, product_id, location_id, quantity, reason, reference, created_by)
      values (p_business_id, p_product_id, p_location_id, -v_left, 'pos_sale', p_reference, auth.uid());
    end if;
  else
    insert into public.inventory_movements (business_id, product_id, location_id, quantity, reason, reference, created_by)
    values (p_business_id, p_product_id, p_location_id, -p_quantity, 'pos_sale', p_reference, auth.uid());
  end if;
end;
$fn$;

revoke all on function private.save_remaining_shipment_lots(uuid, jsonb) from public, anon, authenticated;
