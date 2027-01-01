-- Rename procurement draft orders to purchase orders.

alter table public.shipments
  drop constraint shipments_stage_check;
alter table public.shipment_events
  drop constraint shipment_events_stage_check;
update public.shipments
set stage = 'purchase_order'
where stage = 'draft_order';
update public.shipment_events
set stage = 'purchase_order'
where stage = 'draft_order';
alter table public.shipments
  add constraint shipments_stage_check check (stage in (
    'purchase_order',
    'order_placed',
    'at_forwarder',
    'handed_to_freight',
    'arrived',
    'customs',
    'cleared',
    'received',
    'stock_added'
  ));
alter table public.shipment_events
  add constraint shipment_events_stage_check check (stage is null or stage in (
    'purchase_order',
    'order_placed',
    'at_forwarder',
    'handed_to_freight',
    'arrived',
    'customs',
    'cleared',
    'received',
    'stock_added'
  ));
create or replace function private.save_purchase_order(
  p_business_id uuid,
  p_shipment_id uuid,
  p_location_id uuid,
  p_lines jsonb,
  p_supplier_id uuid default null,
  p_name text default null,
  p_origin_country text default null,
  p_carrier text default null,
  p_tracking_number text default null,
  p_expected_on date default null,
  p_allocation_method text default 'weight',
  p_discount_percent numeric default 0,
  p_origin_currency text default null,
  p_origin_to_usd_rate numeric default 1,
  p_usd_to_business_rate numeric default 1,
  p_freight_per_kg numeric default 0,
  p_declared_value numeric default null,
  p_charges jsonb default '[]'::jsonb,
  p_chargeable_weight_kg numeric default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_shipment uuid;
  v_reference text;
  v_currency text;
  v_origin text;
  v_line jsonb;
  v_product_id uuid;
  v_seen uuid[] := '{}';
  v_sku text;
  v_name text;
  v_description text;
  v_price numeric(14, 2);
  v_cost numeric(14, 2);
  v_weight numeric(14, 3);
  v_supplier_sku text;
  v_status text;
  v_track_imei boolean;
  v_qty numeric(14, 3);
  v_unit numeric(14, 2);
  v_position integer := 0;
  v_rate numeric(16, 6);
  v_declared numeric(14, 2) := 0;
  v_kg numeric(18, 6) := 0;
  v_freight numeric(14, 2);
  v_method text;
  v_retail text;
begin
  if not (private.is_business_member(p_business_id) or private.is_platform_operator()) then
    raise exception 'You are not a member of this business';
  end if;

  select business.retail_category
  into v_retail
  from public.businesses as business
  where business.id = p_business_id;

  v_method := coalesce(p_allocation_method, case when v_retail = 'electronics' then 'quantity' else 'weight' end);

  if v_method not in ('value', 'quantity', 'weight') then
    raise exception 'Allocation method must be value, quantity, or weight';
  end if;

  if p_discount_percent < 0 or p_discount_percent > 100 then
    raise exception 'Discount must be between 0 and 100';
  end if;

  if p_origin_to_usd_rate <= 0 or p_usd_to_business_rate <= 0 then
    raise exception 'Exchange rates must be greater than zero';
  end if;

  if p_freight_per_kg < 0 then
    raise exception 'Freight rate cannot be negative';
  end if;

  if p_chargeable_weight_kg is not null and p_chargeable_weight_kg < 0 then
    raise exception 'Chargeable weight cannot be negative';
  end if;

  if p_lines is null or jsonb_typeof(p_lines) <> 'array' then
    raise exception 'Add the product list';
  end if;

  if not exists (
    select 1
    from public.locations as location
    where location.id = p_location_id
      and location.business_id = p_business_id
  ) then
    raise exception 'Choose a destination location in this business';
  end if;

  if p_supplier_id is not null and not exists (
    select 1
    from public.suppliers as supplier
    where supplier.id = p_supplier_id
      and supplier.business_id = p_business_id
  ) then
    raise exception 'Supplier is not in this business';
  end if;

  select business.currency
  into v_currency
  from public.businesses as business
  where business.id = p_business_id;

  v_origin := coalesce(nullif(btrim(coalesce(p_origin_currency, '')), ''), v_currency, 'USD');
  v_rate := p_origin_to_usd_rate * p_usd_to_business_rate;

  if p_shipment_id is null then
    v_reference := private.next_shipment_reference(p_business_id);
    insert into public.shipments (
      business_id, direction, status, stage, carrier, tracking_number, location_id, supplier_id,
      allocation_method, reference, expected_on, name, origin_country, discount_percent,
      origin_currency, origin_to_usd_rate, usd_to_business_rate, freight_per_kg,
      chargeable_weight_kg
    ) values (
      p_business_id, 'inbound', 'pending', 'purchase_order',
      nullif(btrim(coalesce(p_carrier, '')), ''),
      nullif(btrim(coalesce(p_tracking_number, '')), ''),
      p_location_id, p_supplier_id, v_method, v_reference, p_expected_on,
      nullif(btrim(coalesce(p_name, '')), ''),
      nullif(btrim(coalesce(p_origin_country, '')), ''),
      p_discount_percent, v_origin, p_origin_to_usd_rate, p_usd_to_business_rate, p_freight_per_kg,
      p_chargeable_weight_kg
    ) returning id into v_shipment;

    insert into public.shipment_events (business_id, shipment_id, status, stage, note, actor_id)
    values (p_business_id, v_shipment, 'pending', 'purchase_order', 'Purchase order saved', auth.uid());
  else
    select shipment.id
    into v_shipment
    from public.shipments as shipment
    where shipment.id = p_shipment_id
      and shipment.business_id = p_business_id
      and shipment.stage = 'purchase_order'
      and shipment.status = 'pending'
      and shipment.actuals_locked = false
    for update;

    if not found then
      raise exception 'Only an open purchase order can be edited';
    end if;

    if exists (
      select 1
      from public.shipment_lines as line
      where line.shipment_id = v_shipment
        and line.quantity_received > 0
    ) then
      raise exception 'Received stock has to stay on this shipment';
    end if;

    update public.shipments as shipment
    set carrier = nullif(btrim(coalesce(p_carrier, '')), ''),
        tracking_number = nullif(btrim(coalesce(p_tracking_number, '')), ''),
        location_id = p_location_id,
        supplier_id = p_supplier_id,
        allocation_method = v_method,
        expected_on = p_expected_on,
        name = nullif(btrim(coalesce(p_name, '')), ''),
        origin_country = nullif(btrim(coalesce(p_origin_country, '')), ''),
        discount_percent = p_discount_percent,
        origin_currency = v_origin,
        origin_to_usd_rate = p_origin_to_usd_rate,
        usd_to_business_rate = p_usd_to_business_rate,
        freight_per_kg = p_freight_per_kg,
        chargeable_weight_kg = p_chargeable_weight_kg
    where shipment.id = v_shipment;

    delete from public.shipment_lines as line
    where line.shipment_id = v_shipment;
  end if;

  for v_line in
    select element.value
    from jsonb_array_elements(p_lines) as element(value)
  loop
    v_product_id := (v_line->>'product_id')::uuid;
    if v_product_id = any (v_seen) then
      raise exception 'Each product can only be added once';
    end if;
    v_seen := array_append(v_seen, v_product_id);

    select product.sku, product.name, product.description, product.price, product.cost,
           product.weight_grams, product.supplier_sku, product.status, product.track_imei
    into v_sku, v_name, v_description, v_price, v_cost, v_weight, v_supplier_sku, v_status, v_track_imei
    from public.products as product
    where product.id = v_product_id
      and product.business_id = p_business_id;

    if not found then
      raise exception 'Product is not in this business';
    end if;

    if v_status <> 'active' then
      raise exception 'Only active products can be purchased';
    end if;

    v_qty := (v_line->>'quantity')::numeric;
    if v_qty is null or v_qty <= 0 then
      raise exception 'Quantity must be greater than zero';
    end if;

    if v_method = 'weight' and not coalesce(v_track_imei, false) and coalesce(v_weight, 0) <= 0 then
      raise exception 'Add a unit weight for % before allocating by weight', v_name;
    end if;

    v_unit := round(v_cost * (1 - p_discount_percent / 100) * v_rate, 2);
    v_declared := v_declared + round(v_qty * v_cost * (1 - p_discount_percent / 100) * p_origin_to_usd_rate, 2);
    v_kg := v_kg + (v_qty * coalesce(v_weight, 0) / 1000);
    v_position := v_position + 1;

    insert into public.shipment_lines (
      business_id, shipment_id, product_id, position, sku, name, description, sell_price,
      catalog_cost, quantity, unit_cost, unit_weight_grams, supplier_sku
    ) values (
      p_business_id, v_shipment, v_product_id, v_position, v_sku, v_name, v_description, v_price,
      v_cost, v_qty, v_unit, coalesce(v_weight, 0), v_supplier_sku
    );
  end loop;

  perform private.replace_shipment_charges(p_business_id, v_shipment, p_charges, 'projected', false);

  if p_chargeable_weight_kg is not null then
    v_kg := p_chargeable_weight_kg;
  end if;

  if p_freight_per_kg > 0 and not exists (
    select 1
    from public.shipment_charges as charge
    where charge.shipment_id = v_shipment
      and charge.cost_group = 'freight'
  ) then
    v_freight := round(v_kg * p_freight_per_kg * p_usd_to_business_rate, 2);
    if v_freight > 0 then
      insert into public.shipment_charges (
        business_id, shipment_id, kind, description, amount, recoverable, cost_group, source
      ) values (
        p_business_id, v_shipment, 'freight', 'Projected from weight', v_freight, false, 'freight', 'projected'
      );
    end if;
  end if;

  update public.shipments as shipment
  set declared_value = coalesce(p_declared_value, v_declared)
  where shipment.id = v_shipment;

  perform private.recalculate_shipment(v_shipment);

  insert into public.audit_events (business_id, actor_id, action, entity, entity_id, payload)
  values (
    p_business_id, auth.uid(), 'shipment.purchase_order_saved', 'shipments', v_shipment,
    jsonb_build_object('reference', (select shipment.reference from public.shipments as shipment where shipment.id = v_shipment))
  );

  return v_shipment;
end;
$fn$;
create or replace function public.save_purchase_order(
  p_business_id uuid,
  p_shipment_id uuid,
  p_location_id uuid,
  p_lines jsonb,
  p_supplier_id uuid default null,
  p_name text default null,
  p_origin_country text default null,
  p_carrier text default null,
  p_tracking_number text default null,
  p_expected_on date default null,
  p_allocation_method text default 'weight',
  p_discount_percent numeric default 0,
  p_origin_currency text default null,
  p_origin_to_usd_rate numeric default 1,
  p_usd_to_business_rate numeric default 1,
  p_freight_per_kg numeric default 0,
  p_declared_value numeric default null,
  p_charges jsonb default '[]'::jsonb,
  p_chargeable_weight_kg numeric default null
) returns uuid
language plpgsql
security invoker
set search_path = ''
as $fn$
begin
  return private.save_purchase_order(
    p_business_id, p_shipment_id, p_location_id, p_lines, p_supplier_id, p_name, p_origin_country,
    p_carrier, p_tracking_number, p_expected_on, p_allocation_method, p_discount_percent,
    p_origin_currency, p_origin_to_usd_rate, p_usd_to_business_rate, p_freight_per_kg,
    p_declared_value, p_charges, p_chargeable_weight_kg
  );
end;
$fn$;
create or replace function private.duplicate_shipment(p_shipment_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_source public.shipments%rowtype;
  v_shipment uuid;
  v_reference text;
  v_line public.shipment_lines%rowtype;
  v_charge public.shipment_charges%rowtype;
begin
  select shipment.*
  into v_source
  from public.shipments as shipment
  where shipment.id = p_shipment_id
  for update;

  if not found then
    raise exception 'Shipment not found';
  end if;

  if not (private.is_business_member(v_source.business_id) or private.is_platform_operator()) then
    raise exception 'You are not a member of this business';
  end if;

  if v_source.stage <> 'purchase_order' then
    raise exception 'Only a purchase order can be duplicated';
  end if;

  v_reference := private.next_shipment_reference(v_source.business_id);

  insert into public.shipments (
    business_id, direction, status, stage, carrier, tracking_number, location_id, supplier_id,
    allocation_method, reference, expected_on, name, origin_country, discount_percent,
    origin_currency, origin_to_usd_rate, usd_to_business_rate, freight_per_kg, declared_value,
    chargeable_weight_kg
  ) values (
    v_source.business_id, 'inbound', 'pending', 'purchase_order', v_source.carrier, v_source.tracking_number,
    v_source.location_id, v_source.supplier_id, v_source.allocation_method, v_reference, v_source.expected_on,
    v_source.name, v_source.origin_country, v_source.discount_percent, v_source.origin_currency,
    v_source.origin_to_usd_rate, v_source.usd_to_business_rate, v_source.freight_per_kg, v_source.declared_value,
    v_source.chargeable_weight_kg
  ) returning id into v_shipment;

  for v_line in
    select line.*
    from public.shipment_lines as line
    where line.shipment_id = p_shipment_id
    order by line.position, line.id
  loop
    insert into public.shipment_lines (
      business_id, shipment_id, product_id, position, sku, name, description, sell_price, catalog_cost,
      quantity, unit_cost, unit_weight_grams, supplier_sku
    ) values (
      v_line.business_id, v_shipment, v_line.product_id, v_line.position, v_line.sku, v_line.name,
      v_line.description, v_line.sell_price, v_line.catalog_cost, v_line.quantity, v_line.unit_cost,
      v_line.unit_weight_grams, v_line.supplier_sku
    );
  end loop;

  for v_charge in
    select charge.*
    from public.shipment_charges as charge
    where charge.shipment_id = p_shipment_id
  loop
    insert into public.shipment_charges (
      business_id, shipment_id, kind, description, amount, recoverable, cost_group, source
    ) values (
      v_charge.business_id, v_shipment, v_charge.kind, v_charge.description, v_charge.amount,
      v_charge.recoverable, v_charge.cost_group, 'projected'
    );
  end loop;

  perform private.recalculate_shipment(v_shipment);

  insert into public.shipment_events (business_id, shipment_id, status, stage, note, actor_id)
  values (
    v_source.business_id, v_shipment, 'pending', 'purchase_order',
    'Duplicated from ' || coalesce(v_source.reference, 'shipment'), auth.uid()
  );

  return v_shipment;
end;
$fn$;
create or replace function private.convert_purchase_order(p_shipment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_business uuid;
begin
  select shipment.business_id
  into v_business
  from public.shipments as shipment
  where shipment.id = p_shipment_id
    and shipment.stage = 'purchase_order'
    and shipment.status = 'pending'
  for update;

  if not found then
    raise exception 'Only an open purchase order can be converted';
  end if;

  if not (private.is_business_member(v_business) or private.is_platform_operator()) then
    raise exception 'You are not a member of this business';
  end if;

  if not exists (
    select 1 from public.shipment_lines as line where line.shipment_id = p_shipment_id
  ) then
    raise exception 'Add at least one product';
  end if;

  update public.shipments as shipment
  set stage = 'order_placed'
  where shipment.id = p_shipment_id;

  insert into public.shipment_events (business_id, shipment_id, status, stage, note, actor_id)
  values (v_business, p_shipment_id, 'pending', 'order_placed', 'Purchase order converted', auth.uid());
end;
$fn$;
create or replace function public.convert_purchase_order(p_shipment_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $fn$
begin
  perform private.convert_purchase_order(p_shipment_id);
end;
$fn$;
create or replace function private.delete_purchase_order(p_shipment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_business uuid;
  v_reference text;
begin
  select shipment.business_id, shipment.reference
  into v_business, v_reference
  from public.shipments as shipment
  where shipment.id = p_shipment_id
    and shipment.stage = 'purchase_order'
    and shipment.status = 'pending'
  for update;

  if not found then
    raise exception 'Only an open purchase order can be deleted';
  end if;

  if not (private.is_business_member(v_business) or private.is_platform_operator()) then
    raise exception 'You are not a member of this business';
  end if;

  if exists (
    select 1
    from public.shipment_lines as line
    where line.shipment_id = p_shipment_id
      and line.quantity_received > 0
  ) then
    raise exception 'Received stock has to stay on this shipment';
  end if;

  delete from public.shipments as shipment
  where shipment.id = p_shipment_id;

  insert into public.audit_events (business_id, actor_id, action, entity, entity_id, payload)
  values (
    v_business, auth.uid(), 'shipment.purchase_order_deleted', 'shipments', p_shipment_id,
    jsonb_build_object('reference', v_reference)
  );
end;
$fn$;
create or replace function public.delete_purchase_order(p_shipment_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $fn$
begin
  perform private.delete_purchase_order(p_shipment_id);
end;
$fn$;
create or replace function private.set_shipment_status(
  p_shipment_id uuid,
  p_status text,
  p_note text default null
) returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_business uuid;
  v_status text;
  v_stage text;
begin
  select shipment.business_id, shipment.status, shipment.stage
  into v_business, v_status, v_stage
  from public.shipments as shipment
  where shipment.id = p_shipment_id
  for update;

  if not found then
    raise exception 'Shipment not found';
  end if;

  if not (private.is_business_member(v_business) or private.is_platform_operator()) then
    raise exception 'You are not a member of this business';
  end if;

  if p_status = 'delivered' then
    raise exception 'Confirm actuals to add this shipment to inventory';
  end if;

  if v_stage = 'purchase_order' then
    raise exception 'Convert the purchase order before tracking it';
  end if;

  if v_status in ('delivered', 'cancelled') then
    raise exception 'This shipment is already closed';
  end if;

  if p_status not in ('pending', 'in_transit', 'cancelled') then
    raise exception 'Unknown shipment status';
  end if;

  if p_status = 'cancelled' and exists (
    select 1
    from public.shipment_lines as line
    where line.shipment_id = p_shipment_id
      and line.quantity_received > 0
  ) then
    raise exception 'Received stock has to be returned before this shipment can be cancelled';
  end if;

  update public.shipments as shipment
  set status = p_status
  where shipment.id = p_shipment_id;

  insert into public.shipment_events (business_id, shipment_id, status, stage, note, actor_id)
  values (
    v_business, p_shipment_id, p_status, v_stage,
    nullif(btrim(coalesce(p_note, '')), ''), auth.uid()
  );
end;
$fn$;
create or replace function private.set_shipment_stage(
  p_shipment_id uuid,
  p_stage text,
  p_note text default null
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

  if p_stage not in (
    'order_placed', 'at_forwarder', 'handed_to_freight', 'arrived', 'customs', 'cleared', 'received', 'stock_added'
  ) then
    raise exception 'Unknown shipment stage';
  end if;

  if v_status = 'cancelled' or v_stage = 'purchase_order' then
    raise exception 'Convert the purchase order before tracking it';
  end if;

  if v_stage = 'stock_added' or v_locked then
    raise exception 'This shipment is already closed';
  end if;

  if p_stage = 'stock_added' and (v_status <> 'delivered' or not v_locked) then
    raise exception 'Confirm actuals before marking stock as added';
  end if;

  if v_status = 'delivered' and p_stage <> 'stock_added' then
    raise exception 'Delivered shipments stay closed';
  end if;

  update public.shipments as shipment
  set stage = p_stage
  where shipment.id = p_shipment_id;

  insert into public.shipment_events (business_id, shipment_id, status, stage, note, actor_id)
  values (
    v_business, p_shipment_id, v_status, p_stage,
    nullif(btrim(coalesce(p_note, '')), ''), auth.uid()
  );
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

  if v_locked or v_status in ('delivered', 'cancelled') or v_stage = 'purchase_order' then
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
create or replace function private.save_shipment_duty(p_shipment_id uuid, p_duty jsonb, p_confirm boolean default false)
returns numeric
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_shipment public.shipments%rowtype;
  v_existing public.shipment_duties%rowtype;
  v_id uuid;
  v_rate numeric(18, 6);
  v_invoice numeric(16, 2);
  v_freight numeric(16, 2);
  v_insurance numeric(16, 2);
  v_fee_rate numeric(7, 3);
  v_default_fee numeric(7, 3);
  v_currency text;
  v_line_sum numeric;
  v_line jsonb;
  v_shipment_line public.shipment_lines%rowtype;
  v_unit numeric(16, 4);
  v_line_invoice numeric(16, 2);
  v_share numeric;
  v_alloc_freight numeric(16, 2);
  v_alloc_insurance numeric(16, 2);
  v_cif numeric(16, 2);
  v_override numeric(16, 2);
  v_customs numeric(16, 2);
  v_duty_rate numeric(7, 3);
  v_duty numeric(16, 2);
  v_fee numeric(16, 2);
  v_cif_total numeric(16, 2);
  v_customs_total numeric(16, 2) := 0;
  v_duty_total numeric(16, 2) := 0;
  v_fee_total numeric(16, 2) := 0;
  v_charges numeric(16, 2);
  v_charge_id uuid;
begin
  select * into v_shipment from public.shipments where id = p_shipment_id for update;
  if not found then
    raise exception 'Shipment not found';
  end if;
  perform private.require_stock_member(v_shipment.business_id);

  if v_shipment.status = 'cancelled' then
    raise exception 'A cancelled shipment cannot have a duty calculation';
  end if;

  select * into v_existing from public.shipment_duties where shipment_id = p_shipment_id for update;
  if found and v_existing.status = 'confirmed' then
    raise exception 'Reopen the confirmed duty calculation before changing it';
  end if;

  if p_confirm and (
    v_shipment.actuals_locked
    or v_shipment.status = 'delivered'
    or v_shipment.stage = 'purchase_order'
    or exists (select 1 from public.shipment_lines as line where line.shipment_id = p_shipment_id and line.quantity_received > 0)
  ) then
    raise exception 'Duty can only be confirmed while the shipment costs are editable';
  end if;

  v_currency := upper(btrim(coalesce(p_duty->>'invoice_currency', '')));
  v_rate := (p_duty->>'exchange_rate')::numeric;
  v_invoice := coalesce((p_duty->>'invoice_value')::numeric, 0);
  v_freight := coalesce((p_duty->>'freight')::numeric, 0);
  v_insurance := coalesce((p_duty->>'insurance')::numeric, 0);
  v_fee_rate := (p_duty->>'revenue_fee_rate')::numeric;

  if v_currency = '' then
    raise exception 'Enter the supplier invoice currency';
  end if;
  if v_rate is null or v_rate <= 0 then
    raise exception 'Customs exchange rate must be greater than zero';
  end if;
  if v_invoice < 0 or v_freight < 0 or v_insurance < 0 then
    raise exception 'Invoice, freight, and insurance cannot be negative';
  end if;

  select coalesce((select settings.revenue_fee_rate from public.duty_settings as settings where settings.business_id = v_shipment.business_id), 1)
  into v_default_fee;
  v_fee_rate := coalesce(v_fee_rate, v_default_fee);
  if v_fee_rate < 0 or v_fee_rate > 100 then
    raise exception 'Revenue fee rate must be between 0 and 100';
  end if;
  if v_fee_rate <> coalesce(v_existing.revenue_fee_rate, v_default_fee)
    and v_fee_rate <> v_default_fee
    and not private.can_manage_duty(v_shipment.business_id) then
    raise exception 'Only a manager or admin can change the revenue fee rate';
  end if;

  if jsonb_typeof(p_duty->'lines') is distinct from 'array' or jsonb_array_length(p_duty->'lines') = 0 then
    raise exception 'This shipment has no products for duty';
  end if;

  select coalesce(sum(round(line.quantity * (element.value->>'unit_cost')::numeric(16, 4), 2)), 0)
  into v_line_sum
  from jsonb_array_elements(p_duty->'lines') as element(value)
  join public.shipment_lines as line
    on line.id = (element.value->>'shipment_line_id')::uuid
   and line.shipment_id = p_shipment_id;

  insert into public.shipment_duties as duty (
    business_id, shipment_id, invoice_currency, exchange_rate, invoice_value, freight, insurance,
    customs_reference, clearance_date, country_of_origin, revenue_fee_rate
  ) values (
    v_shipment.business_id, p_shipment_id, v_currency, v_rate, v_invoice, v_freight, v_insurance,
    nullif(btrim(coalesce(p_duty->>'customs_reference', '')), ''),
    nullif(p_duty->>'clearance_date', '')::date,
    nullif(btrim(coalesce(p_duty->>'country_of_origin', '')), ''),
    v_fee_rate
  )
  on conflict (shipment_id) do update set
    invoice_currency = excluded.invoice_currency,
    exchange_rate = excluded.exchange_rate,
    invoice_value = excluded.invoice_value,
    freight = excluded.freight,
    insurance = excluded.insurance,
    customs_reference = excluded.customs_reference,
    clearance_date = excluded.clearance_date,
    country_of_origin = excluded.country_of_origin,
    revenue_fee_rate = excluded.revenue_fee_rate
  returning duty.id into v_id;

  delete from public.shipment_duty_lines where duty_id = v_id;

  for v_line in select element.value from jsonb_array_elements(p_duty->'lines') as element(value)
  loop
    select * into v_shipment_line
    from public.shipment_lines as line
    where line.id = (v_line->>'shipment_line_id')::uuid and line.shipment_id = p_shipment_id;
    if not found then
      raise exception 'A duty line is not part of this shipment';
    end if;

    v_unit := coalesce((v_line->>'unit_cost')::numeric, 0);
    v_duty_rate := coalesce((v_line->>'duty_rate')::numeric, 0);
    v_override := nullif(v_line->>'customs_override', '')::numeric;
    if v_unit < 0 or v_duty_rate < 0 or v_duty_rate > 1000 or (v_override is not null and v_override < 0) then
      raise exception 'Check the duty values for %', v_shipment_line.name;
    end if;

    v_line_invoice := round(v_shipment_line.quantity * v_unit, 2);
    v_share := case when v_line_sum > 0 then v_line_invoice / v_line_sum else 0 end;
    v_alloc_freight := round(v_freight * v_share * v_rate, 2);
    v_alloc_insurance := round(v_insurance * v_share * v_rate, 2);
    v_cif := round(v_invoice * v_share * v_rate, 2) + v_alloc_freight + v_alloc_insurance;
    v_customs := coalesce(v_override, v_cif);
    v_duty := round(v_customs * v_duty_rate / 100, 2);
    v_fee := round(v_customs * v_fee_rate / 100, 2);

    insert into public.shipment_duty_lines (
      business_id, duty_id, shipment_line_id, hs_code, quantity, unit_cost, invoice_value,
      allocated_freight, allocated_insurance, cif_value, customs_override, customs_value,
      duty_rate, preferential_agreement, duty_amount, revenue_fee, total_charges, landed_unit_cost
    ) values (
      v_shipment.business_id, v_id, v_shipment_line.id,
      nullif(btrim(coalesce(v_line->>'hs_code', '')), ''),
      v_shipment_line.quantity, v_unit, v_line_invoice,
      v_alloc_freight, v_alloc_insurance, v_cif, v_override, v_customs,
      v_duty_rate, nullif(btrim(coalesce(v_line->>'preferential_agreement', '')), ''),
      v_duty, v_fee, v_duty + v_fee,
      round((v_cif + v_duty + v_fee) / v_shipment_line.quantity, 4)
    );

    v_customs_total := v_customs_total + v_customs;
    v_duty_total := v_duty_total + v_duty;
    v_fee_total := v_fee_total + v_fee;
  end loop;

  v_cif_total := round(v_invoice * v_rate, 2) + round(v_freight * v_rate, 2) + round(v_insurance * v_rate, 2);
  v_charges := v_duty_total + v_fee_total;

  update public.shipment_duties set
    cif_value = v_cif_total,
    customs_value = v_customs_total,
    duty_total = v_duty_total,
    revenue_fee_total = v_fee_total,
    charges_total = v_charges,
    landed_total = v_cif_total + v_charges,
    status = case when p_confirm then 'confirmed' else 'draft' end,
    confirmed_at = case when p_confirm then now() else null end,
    confirmed_by = case when p_confirm then auth.uid() else null end
  where id = v_id;

  if p_confirm then
    select charge.id into v_charge_id
    from public.shipment_charges as charge
    where charge.shipment_id = p_shipment_id
      and charge.cost_group = 'clearance'
      and btrim(coalesce(charge.description, '')) = 'Duty'
    limit 1;

    if v_charge_id is null then
      insert into public.shipment_charges (business_id, shipment_id, kind, description, amount, recoverable, cost_group, source)
      values (v_shipment.business_id, p_shipment_id, 'duty', 'Duty', v_charges, false, 'clearance', 'actual');
    else
      update public.shipment_charges
      set amount = v_charges, source = 'actual', kind = 'duty', recoverable = false
      where id = v_charge_id;
    end if;

    perform private.recalculate_shipment(p_shipment_id);
  end if;

  return v_charges;
end;
$fn$;
create or replace function public.home_snapshot(
  p_business_id uuid,
  p_location_id uuid default null
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_zone text;
  v_currency text;
  v_today date;
  v_yesterday date;
  v_weekday date;
  v_month_start date;
  v_prior_month_start date;
  v_prior_month_end date;
  v_from date;
  v_start timestamptz;
  v_end timestamptz;
  v_location uuid;
  v_warehouse uuid;
  v_stock_places uuid[];
  v_widgets jsonb;
  v_display_name text;
  v_places jsonb;
  v_enabled jsonb;
  v_days date[];
  v_revenue numeric[];
  v_counts bigint[];
  v_today_hours numeric[];
  v_yesterday_hours numeric[];
  v_weekday_hours numeric[];
  v_month_customers bigint;
  v_prior_customers bigint;
  v_month_units numeric;
  v_prior_units numeric;
  v_month_refunds bigint;
  v_prior_refunds bigint;
  v_month_voids bigint;
  v_prior_voids bigint;
  v_credit numeric;
  v_top jsonb;
  v_low bigint;
  v_in_transit bigint;
  v_ready bigint;
  v_purchase_orders bigint;
  v_open bigint;
  v_closed bigint;
  v_floor jsonb;
  v_has_sales boolean;
begin
  v_zone := private.analytics_zone(p_business_id);
  select coalesce(nullif(business.currency, ''), 'USD')
    into v_currency
  from public.businesses as business
  where business.id = p_business_id;

  if p_location_id is not null then
    select location.id, location.stock_warehouse_id
      into v_location, v_warehouse
    from public.locations as location
    where location.id = p_location_id
      and location.business_id = p_business_id
      and location.kind = 'store'
      and location.is_active;
    if v_location is null then
      p_location_id := null;
    end if;
  end if;

  v_today := (now() at time zone v_zone)::date;
  v_yesterday := v_today - 1;
  v_weekday := v_today - 7;
  v_month_start := date_trunc('month', v_today)::date;
  v_prior_month_end := v_month_start - 1;
  v_prior_month_start := date_trunc('month', v_prior_month_end)::date;
  v_from := v_today - 69;
  v_start := (v_from::timestamp at time zone v_zone);
  v_end := ((v_today + 1)::timestamp at time zone v_zone);

  select layout.widgets
    into v_widgets
  from public.home_layouts as layout
  where layout.business_id = p_business_id
    and layout.user_id = (select auth.uid());

  select profile.display_name
    into v_display_name
  from public.profiles as profile
  where profile.id = (select auth.uid());

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', location.id,
    'name', location.name,
    'stock_warehouse_id', location.stock_warehouse_id
  ) order by location.name), '[]'::jsonb)
    into v_places
  from public.locations as location
  where location.business_id = p_business_id
    and location.kind = 'store'
    and location.is_active;

  select coalesce(jsonb_agg(capability.capability_key), '[]'::jsonb)
    into v_enabled
  from public.business_capabilities as capability
  where capability.business_id = p_business_id
    and capability.enabled;

  select array_agg(day::date order by day)
    into v_days
  from generate_series(v_today - 29, v_today, interval '1 day') as day;

  if p_location_id is not null then
    v_stock_places := array_remove(array[p_location_id, v_warehouse], null);
  end if;

  with sales as (
    select
      sale.id,
      sale.total,
      sale.created_at,
      sale.location_id,
      sale.customer_id,
      sale.status,
      (sale.created_at at time zone v_zone)::date as day,
      extract(hour from (sale.created_at at time zone v_zone))::int as hour
    from public.orders as sale
    where sale.business_id = p_business_id
      and sale.status in ('completed', 'void')
      and sale.created_at >= v_start
      and sale.created_at < v_end
      and (p_location_id is null or sale.location_id = p_location_id)
  ),
  completed as (
    select * from sales where status = 'completed'
  ),
  refunds as (
    select
      ret.amount,
      ret.created_at,
      ret.order_id,
      (ret.created_at at time zone v_zone)::date as day
    from public.sale_returns as ret
    join public.orders as sale on sale.id = ret.order_id and sale.business_id = ret.business_id
    where ret.business_id = p_business_id
      and ret.created_at >= v_start
      and ret.created_at < v_end
      and (p_location_id is null or sale.location_id = p_location_id)
  ),
  daily as (
    select
      days.day,
      coalesce(sum(completed.total), 0) - coalesce((
        select sum(refunds.amount) from refunds where refunds.day = days.day
      ), 0) as revenue,
      coalesce(count(completed.id), 0) as tickets
    from unnest(v_days) as days(day)
    left join completed on completed.day = days.day
    group by days.day
  ),
  hours as (
    select
      completed.day,
      completed.hour,
      sum(completed.total) as revenue
    from completed
    where completed.day in (v_today, v_yesterday, v_weekday)
    group by completed.day, completed.hour
  )
  select
    exists(select 1 from sales),
    array(select daily.revenue from daily order by daily.day),
    array(select daily.tickets from daily order by daily.day),
    array(
      select coalesce((
        select hours.revenue from hours
        where hours.day = v_today and hours.hour = slot.hour
      ), 0)
      from generate_series(0, 23) as slot(hour)
    ),
    array(
      select coalesce((
        select hours.revenue from hours
        where hours.day = v_yesterday and hours.hour = slot.hour
      ), 0)
      from generate_series(0, 23) as slot(hour)
    ),
    array(
      select coalesce((
        select hours.revenue from hours
        where hours.day = v_weekday and hours.hour = slot.hour
      ), 0)
      from generate_series(0, 23) as slot(hour)
    ),
    (select count(distinct completed.customer_id) from completed
      where completed.customer_id is not null and completed.day >= v_month_start),
    (select count(distinct completed.customer_id) from completed
      where completed.customer_id is not null
        and completed.day >= v_prior_month_start
        and completed.day <= v_prior_month_end),
    (select count(*) from sales where status = 'void' and day >= v_month_start),
    (select count(*) from sales
      where status = 'void' and day >= v_prior_month_start and day <= v_prior_month_end),
    (select count(*) from refunds where day >= v_month_start),
    (select count(*) from refunds
      where day >= v_prior_month_start and day <= v_prior_month_end)
  into
    v_has_sales,
    v_revenue,
    v_counts,
    v_today_hours,
    v_yesterday_hours,
    v_weekday_hours,
    v_month_customers,
    v_prior_customers,
    v_month_voids,
    v_prior_voids,
    v_month_refunds,
    v_prior_refunds;

  select coalesce(sum(line.quantity), 0)
    into v_month_units
  from public.order_lines as line
  join public.orders as sale on sale.id = line.order_id and sale.business_id = line.business_id
  where sale.business_id = p_business_id
    and sale.status = 'completed'
    and (sale.created_at at time zone v_zone)::date >= v_month_start
    and (sale.created_at at time zone v_zone)::date <= v_today
    and (p_location_id is null or sale.location_id = p_location_id);

  select coalesce(sum(line.quantity), 0)
    into v_prior_units
  from public.order_lines as line
  join public.orders as sale on sale.id = line.order_id and sale.business_id = line.business_id
  where sale.business_id = p_business_id
    and sale.status = 'completed'
    and (sale.created_at at time zone v_zone)::date >= v_prior_month_start
    and (sale.created_at at time zone v_zone)::date <= v_prior_month_end
    and (p_location_id is null or sale.location_id = p_location_id);

  select coalesce(sum(payment.amount), 0)
    into v_credit
  from public.payments as payment
  left join public.orders as sale on sale.id = payment.order_id and sale.business_id = payment.business_id
  where payment.business_id = p_business_id
    and payment.method = 'on_account'
    and payment.status = 'succeeded'
    and (payment.created_at at time zone v_zone)::date = v_today
    and (p_location_id is null or sale.location_id = p_location_id);

  with lines as (
    select
      coalesce(parent.name, product.name, line.description, 'Product') as name,
      line.line_total,
      line.quantity,
      (sale.created_at at time zone v_zone)::date as day
    from public.order_lines as line
    join public.orders as sale on sale.id = line.order_id and sale.business_id = line.business_id
    left join public.products as product on product.id = line.product_id and product.business_id = line.business_id
    left join public.products as parent on parent.id = product.parent_id and parent.business_id = product.business_id
    where sale.business_id = p_business_id
      and sale.status = 'completed'
      and sale.created_at >= ((v_today - 29)::timestamp at time zone v_zone)
      and sale.created_at < v_end
      and (p_location_id is null or sale.location_id = p_location_id)
  ),
  ranked as (
    select
      lines.name,
      sum(lines.line_total) as revenue,
      sum(lines.quantity) as sold
    from lines
    group by lines.name
    order by sum(lines.line_total) desc
    limit 8
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'name', ranked.name,
    'revenue', ranked.revenue,
    'sold', ranked.sold,
    'trend', (
      select coalesce(jsonb_agg(coalesce(day_sales.revenue, 0) order by days.day), '[]'::jsonb)
      from unnest(v_days) as days(day)
      left join (
        select lines.day, sum(lines.line_total) as revenue
        from lines
        where lines.name = ranked.name
        group by lines.day
      ) as day_sales on day_sales.day = days.day
    )
  ) order by ranked.revenue desc), '[]'::jsonb)
    into v_top
  from ranked;

  with on_hand as (
    select balance.product_id, sum(balance.quantity) as quantity
    from public.inventory_balances as balance
    where balance.business_id = p_business_id
      and (v_stock_places is null or balance.location_id = any(v_stock_places))
    group by balance.product_id
  )
  select count(*)
    into v_low
  from public.products as product
  left join on_hand on on_hand.product_id = product.id
  where product.business_id = p_business_id
    and product.track_inventory
    and product.status = 'active'
    and product.product_type in ('standard', 'variant')
    and product.reorder_level > 0
    and coalesce(on_hand.quantity, 0) <= product.reorder_level;

  select
    count(*) filter (
      where shipment.status = 'in_transit'
        and shipment.stage is distinct from 'purchase_order'
        and shipment.stage not in ('arrived', 'customs', 'cleared', 'received')
    ),
    count(*) filter (where shipment.stage in ('arrived', 'customs', 'cleared', 'received')),
    count(*) filter (where shipment.stage = 'purchase_order')
    into v_in_transit, v_ready, v_purchase_orders
  from public.shipments as shipment
  where shipment.business_id = p_business_id
    and shipment.direction = 'inbound'
    and shipment.status not in ('cancelled', 'delivered')
    and (v_stock_places is null or shipment.location_id = any(v_stock_places));

  with open_sessions as (
    select distinct on (session.register_id)
      session.register_id,
      session.opened_at
    from public.register_sessions as session
    where session.business_id = p_business_id
      and session.status = 'open'
    order by session.register_id, session.opened_at desc
  ),
  tills as (
    select
      register.id,
      register.name,
      register.location_id,
      open_sessions.opened_at
    from public.registers as register
    left join open_sessions on open_sessions.register_id = register.id
    where register.business_id = p_business_id
      and register.status = 'active'
  ),
  place_register as (
    select distinct on (till.location_id)
      till.location_id,
      till.id,
      till.name,
      till.opened_at
    from tills as till
    order by till.location_id, (till.opened_at is not null) desc, till.name
  ),
  today_sales as (
    select sale.location_id, sum(sale.total) as revenue, count(*) as bills
    from public.orders as sale
    where sale.business_id = p_business_id
      and sale.status = 'completed'
      and (sale.created_at at time zone v_zone)::date = v_today
    group by sale.location_id
  ),
  yesterday_sales as (
    select sale.location_id, sum(sale.total) as revenue
    from public.orders as sale
    where sale.business_id = p_business_id
      and sale.status = 'completed'
      and (sale.created_at at time zone v_zone)::date = v_yesterday
    group by sale.location_id
  )
  select
    (select count(*) from tills where opened_at is not null),
    (select count(*) from tills where opened_at is null),
    coalesce(jsonb_agg(jsonb_build_object(
      'id', location.id,
      'name', location.name,
      'open', place_register.opened_at is not null,
      'register', place_register.name,
      'registerId', place_register.id,
      'openedAt', place_register.opened_at,
      'revenue', coalesce(today_sales.revenue, 0),
      'bills', coalesce(today_sales.bills, 0),
      'yesterday', coalesce(yesterday_sales.revenue, 0)
    ) order by location.name), '[]'::jsonb)
    into v_open, v_closed, v_floor
  from public.locations as location
  left join place_register on place_register.location_id = location.id
  left join today_sales on today_sales.location_id = location.id
  left join yesterday_sales on yesterday_sales.location_id = location.id
  where location.business_id = p_business_id
    and location.kind = 'store'
    and location.is_active;

  return jsonb_build_object(
    'currency', v_currency,
    'timezone', v_zone,
    'display_name', coalesce(v_display_name, ''),
    'widgets', v_widgets,
    'places', v_places,
    'enabled_keys', v_enabled,
    'selected_location', p_location_id,
    'has_sales', coalesce(v_has_sales, false),
    'days', to_jsonb(v_days),
    'revenue', to_jsonb(coalesce(v_revenue, array[]::numeric[])),
    'counts', to_jsonb(coalesce(v_counts, array[]::bigint[])),
    'today_hours', to_jsonb(coalesce(v_today_hours, array[]::numeric[])),
    'yesterday_hours', to_jsonb(coalesce(v_yesterday_hours, array[]::numeric[])),
    'weekday_hours', to_jsonb(coalesce(v_weekday_hours, array[]::numeric[])),
    'month_customers', coalesce(v_month_customers, 0),
    'prior_customers', coalesce(v_prior_customers, 0),
    'month_units', coalesce(v_month_units, 0),
    'prior_units', coalesce(v_prior_units, 0),
    'month_refunds', coalesce(v_month_refunds, 0),
    'prior_refunds', coalesce(v_prior_refunds, 0),
    'month_voids', coalesce(v_month_voids, 0),
    'prior_voids', coalesce(v_prior_voids, 0),
    'credit', coalesce(v_credit, 0),
    'top', coalesce(v_top, '[]'::jsonb),
    'stock', jsonb_build_object(
      'low', coalesce(v_low, 0),
      'inTransit', coalesce(v_in_transit, 0),
      'ready', coalesce(v_ready, 0),
      'purchaseOrders', coalesce(v_purchase_orders, 0)
    ),
    'floor', jsonb_build_object(
      'open', coalesce(v_open, 0),
      'closed', coalesce(v_closed, 0),
      'locations', coalesce(v_floor, '[]'::jsonb)
    )
  );
end;
$$;
revoke all on function private.save_purchase_order(uuid, uuid, uuid, jsonb, uuid, text, text, text, text, date, text, numeric, text, numeric, numeric, numeric, numeric, jsonb, numeric) from public, anon;
grant execute on function private.save_purchase_order(uuid, uuid, uuid, jsonb, uuid, text, text, text, text, date, text, numeric, text, numeric, numeric, numeric, numeric, jsonb, numeric) to authenticated;
revoke all on function public.save_purchase_order(uuid, uuid, uuid, jsonb, uuid, text, text, text, text, date, text, numeric, text, numeric, numeric, numeric, numeric, jsonb, numeric) from public, anon;
grant execute on function public.save_purchase_order(uuid, uuid, uuid, jsonb, uuid, text, text, text, text, date, text, numeric, text, numeric, numeric, numeric, numeric, jsonb, numeric) to authenticated;
revoke all on function private.convert_purchase_order(uuid) from public, anon;
revoke all on function private.delete_purchase_order(uuid) from public, anon;
grant execute on function private.convert_purchase_order(uuid) to authenticated;
grant execute on function private.delete_purchase_order(uuid) to authenticated;
revoke all on function public.convert_purchase_order(uuid) from public, anon;
revoke all on function public.delete_purchase_order(uuid) from public, anon;
grant execute on function public.convert_purchase_order(uuid) to authenticated;
grant execute on function public.delete_purchase_order(uuid) to authenticated;
drop function if exists public.save_shipment_draft(uuid, uuid, uuid, jsonb, uuid, text, text, text, text, date, text, numeric, text, numeric, numeric, numeric, numeric, jsonb, numeric);
drop function if exists public.convert_shipment_draft(uuid);
drop function if exists public.delete_shipment_draft(uuid);
drop function if exists private.save_shipment_draft(uuid, uuid, uuid, jsonb, uuid, text, text, text, text, date, text, numeric, text, numeric, numeric, numeric, numeric, jsonb, numeric);
drop function if exists private.convert_shipment_draft(uuid);
drop function if exists private.delete_shipment_draft(uuid);
notify pgrst, 'reload schema';
