-- Retail businesses pick a category. Electronics is the IMEI category and
-- skips per-unit weight. Freight still uses shipment chargeable kilograms.

alter table public.companies
  add column if not exists retail_category text;

alter table public.businesses
  add column if not exists retail_category text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'companies_retail_category_check'
      and conrelid = 'public.companies'::regclass
  ) then
    alter table public.companies
      add constraint companies_retail_category_check
      check (retail_category is null or retail_category = 'electronics');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'businesses_retail_category_check'
      and conrelid = 'public.businesses'::regclass
  ) then
    alter table public.businesses
      add constraint businesses_retail_category_check
      check (retail_category is null or retail_category = 'electronics');
  end if;
end $$;

create or replace function private.electronics_tracks_imei()
returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  if new.tracks_imei and new.slug <> 'electronics' then
    raise exception 'IMEI tracking is only for Electronics';
  end if;
  return new;
end;
$fn$;

drop trigger if exists categories_electronics_tracks_imei on public.categories;
create trigger categories_electronics_tracks_imei
before insert or update of tracks_imei, slug on public.categories
for each row execute function private.electronics_tracks_imei();

create or replace function private.copy_company_retail_category()
returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  if new.retail_category is null then
    select company.retail_category
    into new.retail_category
    from public.companies as company
    where company.id = new.company_id;
  end if;
  return new;
end;
$fn$;

create or replace function private.seed_electronics_category()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if new.retail_category = 'electronics' then
    insert into public.categories (business_id, name, slug, tracks_imei)
    values (new.id, 'Electronics', 'electronics', true)
    on conflict (business_id, slug) do update
      set tracks_imei = true,
          name = 'Electronics';
  end if;
  return new;
end;
$fn$;

drop trigger if exists businesses_copy_retail_category on public.businesses;
create trigger businesses_copy_retail_category
before insert or update of retail_category, company_id on public.businesses
for each row execute function private.copy_company_retail_category();

drop trigger if exists businesses_seed_electronics_category on public.businesses;
create trigger businesses_seed_electronics_category
after insert or update of retail_category on public.businesses
for each row execute function private.seed_electronics_category();

create or replace function private.seed_electronics_after_category()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if new.retail_category = 'electronics' then
    update public.businesses as business
    set retail_category = 'electronics'
    where business.company_id = new.id
      and business.retail_category is distinct from 'electronics';
  end if;
  return new;
end;
$fn$;

drop trigger if exists companies_seed_electronics_category on public.companies;
create trigger companies_seed_electronics_category
after insert or update of retail_category on public.companies
for each row execute function private.seed_electronics_after_category();

revoke all on function private.electronics_tracks_imei() from public, anon, authenticated;
revoke all on function private.copy_company_retail_category() from public, anon, authenticated;
revoke all on function private.seed_electronics_category() from public, anon, authenticated;
revoke all on function private.seed_electronics_after_category() from public, anon, authenticated;

update public.businesses as business
set retail_category = 'electronics'
where exists (
  select 1
  from public.categories as category
  where category.business_id = business.id
    and category.slug = 'electronics'
);

update public.companies as company
set retail_category = 'electronics'
where exists (
  select 1
  from public.businesses as business
  where business.company_id = company.id
    and business.retail_category = 'electronics'
);

update public.categories as category
set tracks_imei = true
where category.slug = 'electronics';

update public.products as product
set track_imei = private.category_tracks_imei(product.category_id, product.business_id);

create or replace function private.save_shipment_draft(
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
      p_business_id, 'inbound', 'pending', 'draft_order',
      nullif(btrim(coalesce(p_carrier, '')), ''),
      nullif(btrim(coalesce(p_tracking_number, '')), ''),
      p_location_id, p_supplier_id, v_method, v_reference, p_expected_on,
      nullif(btrim(coalesce(p_name, '')), ''),
      nullif(btrim(coalesce(p_origin_country, '')), ''),
      p_discount_percent, v_origin, p_origin_to_usd_rate, p_usd_to_business_rate, p_freight_per_kg,
      p_chargeable_weight_kg
    ) returning id into v_shipment;

    insert into public.shipment_events (business_id, shipment_id, status, stage, note, actor_id)
    values (p_business_id, v_shipment, 'pending', 'draft_order', 'Draft saved', auth.uid());
  else
    select shipment.id
    into v_shipment
    from public.shipments as shipment
    where shipment.id = p_shipment_id
      and shipment.business_id = p_business_id
      and shipment.stage = 'draft_order'
      and shipment.status = 'pending'
      and shipment.actuals_locked = false
    for update;

    if not found then
      raise exception 'Only an open draft can be edited';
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
    p_business_id, auth.uid(), 'shipment.draft_saved', 'shipments', v_shipment,
    jsonb_build_object('reference', (select shipment.reference from public.shipments as shipment where shipment.id = v_shipment))
  );

  return v_shipment;
end;
$fn$;

create or replace function private.recalculate_shipment(p_shipment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_method text;
  v_business uuid;
  v_pool numeric(14, 2);
  v_shared numeric(14, 2);
  v_duty_id uuid;
  v_duty_total numeric(14, 2) := 0;
  v_line_duty numeric(14, 2);
  v_merch numeric(14, 2) := 0;
  v_qty numeric(14, 3) := 0;
  v_weight numeric(18, 3) := 0;
  v_count integer := 0;
  v_index integer := 0;
  v_remaining numeric(14, 2);
  v_allocated numeric(14, 2);
  v_line_merch numeric(14, 2);
  v_line_weight numeric(18, 3);
  v_line record;
begin
  select shipment.allocation_method, shipment.business_id
  into v_method, v_business
  from public.shipments as shipment
  where shipment.id = p_shipment_id;

  if not found then
    raise exception 'Shipment not found';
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
    raise exception 'Costs are locked after stock has been received';
  end if;

  select coalesce(sum(charge.amount), 0)
  into v_pool
  from public.shipment_charges as charge
  where charge.shipment_id = p_shipment_id
    and charge.recoverable = false;

  select duty.id, duty.charges_total
  into v_duty_id, v_duty_total
  from public.shipment_duties as duty
  where duty.shipment_id = p_shipment_id
    and duty.status = 'confirmed'
    and duty.charges_total = (
      select sum(charge.amount)
      from public.shipment_charges as charge
      where charge.shipment_id = p_shipment_id
        and charge.cost_group = 'clearance'
        and btrim(coalesce(charge.description, '')) = 'Duty'
        and charge.recoverable = false
    )
    and duty.charges_total = (
      select coalesce(sum(duty_line.total_charges), 0)
      from public.shipment_duty_lines as duty_line
      where duty_line.duty_id = duty.id
    );

  if v_duty_id is null then
    v_duty_total := 0;
  end if;
  v_shared := v_pool - v_duty_total;

  select count(*)
  into v_count
  from public.shipment_lines as line
  where line.shipment_id = p_shipment_id;

  for v_line in
    select line.quantity, line.unit_cost, line.unit_weight_grams
    from public.shipment_lines as line
    where line.shipment_id = p_shipment_id
  loop
    v_merch := v_merch + round(v_line.quantity * v_line.unit_cost, 2);
    v_qty := v_qty + v_line.quantity;
    v_weight := v_weight + round(v_line.quantity * v_line.unit_weight_grams, 3);
  end loop;

  if v_method = 'weight' and v_count > 0 and exists (
    select 1
    from public.shipment_lines as line
    join public.products as product
      on product.id = line.product_id
     and product.business_id = line.business_id
    where line.shipment_id = p_shipment_id
      and not product.track_imei
      and line.unit_weight_grams <= 0
  ) then
    raise exception 'Add a unit weight before allocating by weight';
  end if;

  v_remaining := v_shared;

  for v_line in
    select line.id, line.quantity, line.unit_cost, line.unit_weight_grams
    from public.shipment_lines as line
    where line.shipment_id = p_shipment_id
    order by line.position, line.id
  loop
    v_index := v_index + 1;
    v_line_merch := round(v_line.quantity * v_line.unit_cost, 2);
    v_line_weight := round(v_line.quantity * v_line.unit_weight_grams, 3);

    if v_index = v_count then
      v_allocated := v_remaining;
    elsif v_method = 'quantity' and v_qty > 0 then
      v_allocated := round(v_shared * v_line.quantity / v_qty, 2);
      v_remaining := v_remaining - v_allocated;
    elsif v_method = 'weight' and v_weight > 0 then
      v_allocated := round(v_shared * v_line_weight / v_weight, 2);
      v_remaining := v_remaining - v_allocated;
    elsif v_merch > 0 then
      v_allocated := round(v_shared * v_line_merch / v_merch, 2);
      v_remaining := v_remaining - v_allocated;
    elsif v_qty > 0 then
      v_allocated := round(v_shared * v_line.quantity / v_qty, 2);
      v_remaining := v_remaining - v_allocated;
    else
      v_allocated := 0;
    end if;

    if v_duty_id is not null then
      select coalesce(sum(duty_line.total_charges), 0)
      into v_line_duty
      from public.shipment_duty_lines as duty_line
      where duty_line.duty_id = v_duty_id
        and duty_line.shipment_line_id = v_line.id;
      v_allocated := v_allocated + v_line_duty;
    end if;

    update public.shipment_lines as line
    set allocated_charge = v_allocated,
        line_landing_total = v_line_merch + v_allocated,
        unit_landing_cost = case
          when v_line.quantity = 0 then 0
          else round((v_line_merch + v_allocated) / v_line.quantity, 4)
        end
    where line.id = v_line.id;
  end loop;

  update public.shipments as shipment
  set merchandise_total = v_merch,
      charge_total = v_pool,
      landing_total = v_merch + v_pool
  where shipment.id = p_shipment_id;
end;
$fn$;

create or replace function private.assert_shipment_actuals(p_shipment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_packages integer;
  v_method text;
  v_group text;
  v_name text;
begin
  select shipment.package_count_actual, shipment.allocation_method
  into v_packages, v_method
  from public.shipments as shipment
  where shipment.id = p_shipment_id;

  if v_packages is null then
    raise exception 'Save the package count before confirming';
  end if;

  foreach v_group in array array['freight', 'shipping_company', 'clearance']
  loop
    if not exists (
      select 1
      from public.shipment_charges as charge
      where charge.shipment_id = p_shipment_id
        and charge.cost_group = v_group
        and charge.source = 'actual'
    ) then
      raise exception 'Save the % actual before confirming', replace(v_group, '_', ' ');
    end if;
  end loop;

  if v_method = 'weight' and exists (
    select 1
    from public.shipment_lines as line
    join public.products as product
      on product.id = line.product_id
     and product.business_id = line.business_id
    where line.shipment_id = p_shipment_id
      and not product.track_imei
      and line.unit_weight_grams <= 0
  ) then
    raise exception 'Add a unit weight before allocating by weight';
  end if;

  select product.name
  into v_name
  from public.shipment_lines as line
  join public.products as product
    on product.id = line.product_id
   and product.business_id = line.business_id
  where line.shipment_id = p_shipment_id
    and product.track_inventory
    and nullif(btrim(coalesce(line.batch_reference, '')), '') is null
  limit 1;

  if v_name is not null then
    raise exception 'Enter a batch reference for %', v_name;
  end if;
end;
$fn$;
