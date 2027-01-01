-- Dealing currencies for each business, plus supplier prices on purchase-order lines.

create table public.business_currencies (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  code text not null,
  units_per_usd numeric(16, 6) not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, code),
  unique (id, business_id),
  check (code ~ '^[A-Z]{3}$'),
  check (units_per_usd > 0)
);
create index business_currencies_business_id_idx on public.business_currencies (business_id);
create trigger business_currencies_set_updated_at
before update on public.business_currencies
for each row execute function private.set_updated_at();
alter table public.business_currencies enable row level security;
revoke all on table public.business_currencies from public, anon, authenticated;
grant select, insert, update, delete on table public.business_currencies to authenticated;
create policy select_business_currencies
on public.business_currencies
for select
to authenticated
using (private.is_business_member(business_id) or (select private.is_platform_operator()));
create policy insert_business_currencies
on public.business_currencies
for insert
to authenticated
with check (private.is_business_admin(business_id) or (select private.is_platform_operator()));
create policy update_business_currencies
on public.business_currencies
for update
to authenticated
using (private.is_business_admin(business_id) or (select private.is_platform_operator()))
with check (private.is_business_admin(business_id) or (select private.is_platform_operator()));
create policy delete_business_currencies
on public.business_currencies
for delete
to authenticated
using (private.is_business_admin(business_id) or (select private.is_platform_operator()));
create or replace function private.default_units_per_usd(p_code text)
returns numeric
language sql
immutable
set search_path = ''
as $fn$
  select case upper(btrim(coalesce(p_code, '')))
    when 'USD' then 1::numeric
    when 'AED' then 3.6725::numeric
    when 'MVR' then 15.42::numeric
    else 1::numeric
  end;
$fn$;
create or replace function private.ensure_business_currency(
  p_business_id uuid,
  p_code text
) returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_code text := upper(btrim(coalesce(p_code, '')));
begin
  if p_business_id is null or v_code !~ '^[A-Z]{3}$' then
    return;
  end if;

  insert into public.business_currencies (business_id, code, units_per_usd)
  values (p_business_id, v_code, private.default_units_per_usd(v_code))
  on conflict (business_id, code) do nothing;
end;
$fn$;
create or replace function private.seed_business_currencies()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  perform private.ensure_business_currency(new.id, new.currency);
  perform private.ensure_business_currency(new.id, 'USD');
  if upper(coalesce(new.currency, '')) = 'MVR' then
    perform private.ensure_business_currency(new.id, 'AED');
  end if;
  return new;
end;
$fn$;
create trigger businesses_seed_currencies
after insert or update of currency on public.businesses
for each row execute function private.seed_business_currencies();
insert into public.business_currencies (business_id, code, units_per_usd)
select business.id, upper(business.currency), private.default_units_per_usd(business.currency)
from public.businesses as business
where upper(coalesce(business.currency, '')) ~ '^[A-Z]{3}$'
on conflict (business_id, code) do nothing;
insert into public.business_currencies (business_id, code, units_per_usd)
select business.id, 'USD', 1
from public.businesses as business
on conflict (business_id, code) do nothing;
insert into public.business_currencies (business_id, code, units_per_usd)
select business.id, 'AED', 3.6725
from public.businesses as business
where upper(coalesce(business.currency, '')) = 'MVR'
on conflict (business_id, code) do nothing;
insert into public.business_currencies (business_id, code, units_per_usd)
select business.id, 'MVR', 15.42
from public.businesses as business
where upper(coalesce(business.currency, '')) = 'MVR'
on conflict (business_id, code) do nothing;
alter table public.shipment_lines
  add column supplier_unit_cost numeric(14, 2);
alter table public.shipment_lines
  add constraint shipment_lines_supplier_unit_cost_check
  check (supplier_unit_cost is null or supplier_unit_cost >= 0);
update public.shipment_lines as line
set supplier_unit_cost = round(
  line.unit_cost / nullif(
    (1 - coalesce(shipment.discount_percent, 0) / 100)
    * coalesce(shipment.origin_to_usd_rate, 1)
    * coalesce(shipment.usd_to_business_rate, 1),
    0
  ),
  2
)
from public.shipments as shipment
where shipment.id = line.shipment_id
  and line.supplier_unit_cost is null;
revoke all on function private.default_units_per_usd(text) from public, anon, authenticated;
revoke all on function private.ensure_business_currency(uuid, text) from public, anon, authenticated;
revoke all on function private.seed_business_currencies() from public, anon, authenticated;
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
  v_supplier_unit numeric(14, 2);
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

  v_origin := upper(coalesce(nullif(btrim(coalesce(p_origin_currency, '')), ''), v_currency, 'USD'));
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

    if v_line ? 'supplier_unit_cost' and nullif(v_line->>'supplier_unit_cost', '') is not null then
      v_supplier_unit := (v_line->>'supplier_unit_cost')::numeric;
    elsif v_rate > 0 then
      v_supplier_unit := round(coalesce(v_cost, 0) / v_rate, 2);
    else
      v_supplier_unit := coalesce(v_cost, 0);
    end if;

    if v_supplier_unit is null or v_supplier_unit < 0 then
      raise exception 'Supplier price cannot be negative';
    end if;

    v_unit := round(v_supplier_unit * (1 - p_discount_percent / 100) * v_rate, 2);
    v_declared := v_declared + round(v_qty * v_supplier_unit * (1 - p_discount_percent / 100) * p_origin_to_usd_rate, 2);
    v_kg := v_kg + (v_qty * coalesce(v_weight, 0) / 1000);
    v_position := v_position + 1;

    insert into public.shipment_lines (
      business_id, shipment_id, product_id, position, sku, name, description, sell_price,
      catalog_cost, quantity, unit_cost, supplier_unit_cost, unit_weight_grams, supplier_sku
    ) values (
      p_business_id, v_shipment, v_product_id, v_position, v_sku, v_name, v_description, v_price,
      v_cost, v_qty, v_unit, v_supplier_unit, coalesce(v_weight, 0), v_supplier_sku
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
      quantity, unit_cost, supplier_unit_cost, unit_weight_grams, supplier_sku
    ) values (
      v_line.business_id, v_shipment, v_line.product_id, v_line.position, v_line.sku, v_line.name,
      v_line.description, v_line.sell_price, v_line.catalog_cost, v_line.quantity, v_line.unit_cost,
      v_line.supplier_unit_cost, v_line.unit_weight_grams, v_line.supplier_sku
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
