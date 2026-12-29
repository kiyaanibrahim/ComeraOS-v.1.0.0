-- Food and beverage pack. Flavour, weight, pack size, batches, and optional
-- expiry live here. Electronics keeps IMEI. General has neither.

alter table public.companies drop constraint if exists companies_retail_category_check;
alter table public.businesses drop constraint if exists businesses_retail_category_check;

alter table public.companies
  add constraint companies_retail_category_check
  check (retail_category in ('retail', 'electronics', 'food_beverage'));

alter table public.businesses
  add constraint businesses_retail_category_check
  check (retail_category in ('retail', 'electronics', 'food_beverage'));

update public.businesses
set retail_category = 'food_beverage'
where slug = 'juicify-2';

alter table public.products
  add column if not exists track_expiry boolean not null default false;

alter table public.shipment_lines
  add column if not exists expires_on date;

create or replace function private.business_is_food_beverage(p_business_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $fn$
  select exists (
    select 1
    from public.businesses as business
    where business.id = p_business_id
      and business.retail_category = 'food_beverage'
  );
$fn$;

create or replace function private.sync_product_track_expiry()
returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  if not private.business_is_food_beverage(new.business_id) then
    if new.track_expiry then
      raise exception 'Expiry tracking is only for Food and beverage';
    end if;
    new.track_expiry := false;
  end if;
  return new;
end;
$fn$;

drop trigger if exists products_sync_track_expiry on public.products;
create trigger products_sync_track_expiry
before insert or update of track_expiry, business_id on public.products
for each row execute function private.sync_product_track_expiry();

create or replace function private.clear_business_expiry_when_not_food_beverage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if new.retail_category is distinct from 'food_beverage' and old.retail_category = 'food_beverage' then
    update public.products as product
    set track_expiry = false
    where product.business_id = new.id
      and product.track_expiry;
  end if;
  return new;
end;
$fn$;

drop trigger if exists businesses_clear_expiry_off_food_beverage on public.businesses;
create trigger businesses_clear_expiry_off_food_beverage
after update of retail_category on public.businesses
for each row execute function private.clear_business_expiry_when_not_food_beverage();

create or replace function private.apply_product_track_expiry(
  p_business_id uuid,
  p_product_id uuid,
  p_track_expiry boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if not p_track_expiry then
    return;
  end if;
  update public.products as product
  set track_expiry = true
  where product.business_id = p_business_id
    and (product.id = p_product_id or product.parent_id = p_product_id);
end;
$fn$;

create or replace function public.save_product(p_business_id uuid, p_payload jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $fn$
declare
  v_result jsonb;
begin
  v_result := private.save_product(p_business_id, p_payload);
  perform private.apply_product_track_imei(
    p_business_id,
    (v_result->>'id')::uuid,
    coalesce((p_payload->>'track_imei')::boolean, false)
  );
  perform private.apply_product_track_expiry(
    p_business_id,
    (v_result->>'id')::uuid,
    coalesce((p_payload->>'track_expiry')::boolean, false)
  );
  return v_result;
end;
$fn$;

revoke all on function private.apply_product_track_expiry(uuid, uuid, boolean) from public, anon, authenticated;
revoke all on function public.save_product(uuid, jsonb) from public, anon;
grant execute on function public.save_product(uuid, jsonb) to authenticated, service_role;

drop function if exists private.post_received_stock(uuid, uuid, uuid, numeric, numeric, boolean, text);

create or replace function private.post_received_stock(
  p_business_id uuid,
  p_product_id uuid,
  p_location_id uuid,
  p_quantity numeric,
  p_unit_cost numeric,
  p_track boolean,
  p_reference text,
  p_lot_code text default null,
  p_expires_on date default null
) returns void
language plpgsql
set search_path = ''
as $fn$
declare
  v_on_hand numeric(14, 3);
  v_product_cost numeric(14, 2);
  v_new_cost numeric(14, 2);
  v_batch uuid;
  v_lot text := coalesce(nullif(btrim(coalesce(p_lot_code, '')), ''), p_reference);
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
    if p_expires_on is null then
      raise exception 'Enter an expiry date for this lot';
    end if;
    insert into public.batches (business_id, product_id, location_id, lot_code, quantity, expires_on)
    values (p_business_id, p_product_id, p_location_id, v_lot, p_quantity, p_expires_on)
    on conflict (business_id, product_id, lot_code)
    do update set quantity = public.batches.quantity + excluded.quantity,
                  expires_on = coalesce(public.batches.expires_on, excluded.expires_on),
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
  v_expires date;
  v_lot text;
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
      line.batch_reference,
      line.expires_on,
      product.track_inventory,
      product.track_imei,
      product.track_expiry,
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

    v_expires := v_line.expires_on;
    v_lot := nullif(btrim(coalesce(v_line.batch_reference, '')), '');
    if p_lines is not null then
      select
        coalesce(
          nullif(btrim(coalesce(element.value->>'expires_on', '')), '')::date,
          v_expires
        ),
        coalesce(
          nullif(btrim(coalesce(element.value->>'lot_code', '')), ''),
          v_lot
        )
      into v_expires, v_lot
      from jsonb_array_elements(p_lines) as element(value)
      where (element.value->>'line_id')::uuid = v_line.id
      limit 1;
    end if;

    if v_line.track_imei then
      perform private.hold_shipment_units(
        v_business, p_shipment_id, v_line.id, v_line.product_id, v_location, v_recv
      );
      v_held := true;
    else
      if v_line.track_expiry and v_expires is null then
        raise exception 'Enter an expiry date for %', v_line.product_name;
      end if;
      perform private.post_received_stock(
        v_business,
        v_line.product_id,
        v_location,
        v_recv,
        v_line.unit_landing_cost,
        v_line.track_expiry,
        coalesce(v_reference, p_shipment_id::text),
        v_lot,
        v_expires
      );
    end if;

    update public.shipment_lines as line
    set quantity_received = line.quantity_received + v_recv,
        expires_on = coalesce(v_expires, line.expires_on),
        batch_reference = coalesce(v_lot, line.batch_reference)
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

create or replace function private.save_shipment_actuals(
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
  v_stage text;
  v_locked boolean;
  v_ref jsonb;
  v_line uuid;
begin
  select shipment.business_id, shipment.status, shipment.stage, shipment.actuals_locked
  into v_business, v_status, v_stage, v_locked
  from public.shipments as shipment
  where shipment.id = p_shipment_id
  for update;

  if not found then
    raise exception 'Shipment not found';
  end if;

  if not (private.is_business_member(v_business) or private.is_platform_operator()) then
    raise exception 'You are not a member of this business';
  end if;

  if v_locked or v_status in ('delivered', 'cancelled') or v_stage = 'draft_order' then
    raise exception 'Actuals can be saved on an open shipment';
  end if;

  if exists (
    select 1
    from public.shipment_lines as line
    where line.shipment_id = p_shipment_id
      and line.quantity_received > 0
  ) then
    raise exception 'Costs are locked after stock has been received';
  end if;

  if p_package_count is null or p_package_count < 0 then
    raise exception 'Save the package count before confirming';
  end if;

  if p_chargeable_weight_kg is not null and p_chargeable_weight_kg < 0 then
    raise exception 'Chargeable weight cannot be negative';
  end if;

  if p_freight_per_kg is not null and p_freight_per_kg < 0 then
    raise exception 'Freight rate cannot be negative';
  end if;

  update public.shipments as shipment
  set package_count_actual = p_package_count,
      chargeable_weight_kg = coalesce(p_chargeable_weight_kg, shipment.chargeable_weight_kg),
      freight_per_kg = coalesce(p_freight_per_kg, shipment.freight_per_kg)
  where shipment.id = p_shipment_id;

  if p_batch_references is not null and jsonb_typeof(p_batch_references) = 'array' then
    for v_ref in
      select element.value
      from jsonb_array_elements(p_batch_references) as element(value)
    loop
      v_line := (v_ref->>'line_id')::uuid;
      update public.shipment_lines as line
      set batch_reference = nullif(btrim(coalesce(v_ref->>'batch_reference', '')), ''),
          expires_on = nullif(btrim(coalesce(v_ref->>'expires_on', '')), '')::date
      where line.id = v_line
        and line.shipment_id = p_shipment_id;
    end loop;
  end if;

  perform private.replace_shipment_charges(v_business, p_shipment_id, p_charges, 'actual', true);
  perform private.recalculate_shipment(p_shipment_id);
end;
$fn$;

drop function if exists public.adjust_inventory(uuid, uuid, uuid, numeric, text, text, text[]);

create or replace function public.adjust_inventory(
  p_business_id uuid,
  p_product_id uuid,
  p_location_id uuid,
  p_quantity numeric,
  p_reason text default 'adjustment',
  p_reference text default null,
  p_imeis text[] default null,
  p_lot_code text default null,
  p_expires_on date default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_move uuid;
  v_type text;
  v_reason text;
  v_track_imei boolean;
  v_track_expiry boolean;
  v_imeis text[];
  v_imei text;
  v_needed integer;
  v_batch uuid := null;
  v_lot text := nullif(btrim(coalesce(p_lot_code, '')), '');
begin
  if not (private.is_business_member(p_business_id) or private.is_platform_operator()) then
    raise exception 'You are not a member of this business';
  end if;
  if coalesce(p_quantity, 0) = 0 then
    raise exception 'Quantity cannot be zero';
  end if;
  select product.product_type, product.track_imei, product.track_expiry
  into v_type, v_track_imei, v_track_expiry
  from public.products as product
  where product.id = p_product_id and product.business_id = p_business_id;
  if not private.product_is_stockable(v_type) then
    raise exception 'Variable parents and bundles do not hold inventory';
  end if;
  v_reason := case
    when p_reason in ('adjustment', 'wastage', 'damaged', 'correction', 'count', 'opening', 'transfer_in', 'transfer_out') then p_reason
    else 'adjustment'
  end;

  if v_track_imei then
    if p_quantity <> trunc(p_quantity) then
      raise exception 'IMEI products move as whole units';
    end if;
    v_imeis := private.imei_list(p_imeis);
    v_needed := abs(p_quantity)::integer;
    if p_quantity < 0
      and coalesce(array_length(v_imeis, 1), 0) = 0
      and v_reason = 'correction'
      and nullif(btrim(coalesce(p_reference, '')), '') = 'IMEI reconcile' then
      null;
    elsif coalesce(array_length(v_imeis, 1), 0) <> v_needed then
      raise exception 'Enter one IMEI for each unit';
    end if;
  end if;

  if v_track_expiry and p_quantity > 0 then
    if v_lot is null then
      raise exception 'Enter a lot code for this expiry-tracked product';
    end if;
    if p_expires_on is null then
      raise exception 'Enter an expiry date for this lot';
    end if;
  end if;

  insert into public.inventory_balances (business_id, product_id, location_id, quantity)
  values (p_business_id, p_product_id, p_location_id, p_quantity)
  on conflict (business_id, product_id, location_id)
  do update set quantity = public.inventory_balances.quantity + excluded.quantity,
                updated_at = now();

  if v_track_expiry and p_quantity > 0 then
    insert into public.batches (business_id, product_id, location_id, lot_code, quantity, expires_on)
    values (p_business_id, p_product_id, p_location_id, v_lot, p_quantity, p_expires_on)
    on conflict (business_id, product_id, lot_code)
    do update set quantity = public.batches.quantity + excluded.quantity,
                  expires_on = coalesce(public.batches.expires_on, excluded.expires_on),
                  updated_at = now()
    returning id into v_batch;
  end if;

  insert into public.inventory_movements (
    business_id, product_id, location_id, batch_id, quantity, reason, reference, created_by
  ) values (
    p_business_id, p_product_id, p_location_id, v_batch, p_quantity, v_reason,
    nullif(btrim(coalesce(p_reference, '')), ''),
    auth.uid()
  ) returning id into v_move;

  if v_track_imei and p_quantity > 0 then
    foreach v_imei in array v_imeis loop
      if exists (
        select 1 from public.product_imeis as unit
        where unit.business_id = p_business_id and unit.imei = v_imei
      ) then
        raise exception 'IMEI % is already assigned', v_imei;
      end if;
      insert into public.product_imeis (
        business_id, product_id, location_id, imei, status, movement_id
      ) values (
        p_business_id, p_product_id, p_location_id, v_imei, 'in_stock', v_move
      );
    end loop;
  elsif v_track_imei and coalesce(array_length(v_imeis, 1), 0) > 0 then
    foreach v_imei in array v_imeis loop
      update public.product_imeis as unit
      set status = 'written_off', movement_id = v_move
      where unit.business_id = p_business_id
        and unit.product_id = p_product_id
        and unit.location_id = p_location_id
        and unit.imei = v_imei
        and unit.status = 'in_stock';
      if not found then
        raise exception 'IMEI % is not in stock at this location', v_imei;
      end if;
    end loop;
  end if;

  return v_move;
end;
$fn$;

revoke all on function public.adjust_inventory(uuid, uuid, uuid, numeric, text, text, text[], text, date) from public, anon;
grant execute on function public.adjust_inventory(uuid, uuid, uuid, numeric, text, text, text[], text, date) to authenticated, service_role;
