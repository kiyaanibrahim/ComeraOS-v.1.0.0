-- Import duty: configurable tariffs and a per-shipment customs calculation.

create table public.duty_settings (
  business_id uuid primary key references public.businesses (id) on delete cascade,
  revenue_fee_rate numeric(7, 3) not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (revenue_fee_rate >= 0 and revenue_fee_rate <= 100)
);

create table public.duty_tariffs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  hs_code text not null,
  description text not null default '',
  duty_rate numeric(7, 3) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, business_id),
  unique (business_id, hs_code),
  check (length(btrim(hs_code)) > 0),
  check (duty_rate >= 0 and duty_rate <= 1000)
);

create table public.duty_preferential_rates (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  tariff_id uuid not null,
  agreement text not null,
  country_of_origin text not null,
  duty_rate numeric(7, 3) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (tariff_id, business_id) references public.duty_tariffs (id, business_id) on delete cascade,
  check (length(btrim(agreement)) > 0),
  check (length(btrim(country_of_origin)) > 0),
  check (duty_rate >= 0 and duty_rate <= 1000)
);

create table public.shipment_duties (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  shipment_id uuid not null,
  status text not null default 'draft',
  invoice_currency text not null,
  exchange_rate numeric(18, 6) not null,
  invoice_value numeric(16, 2) not null default 0,
  freight numeric(16, 2) not null default 0,
  insurance numeric(16, 2) not null default 0,
  customs_reference text,
  clearance_date date,
  country_of_origin text,
  revenue_fee_rate numeric(7, 3) not null default 1,
  cif_value numeric(16, 2) not null default 0,
  customs_value numeric(16, 2) not null default 0,
  duty_total numeric(16, 2) not null default 0,
  revenue_fee_total numeric(16, 2) not null default 0,
  charges_total numeric(16, 2) not null default 0,
  landed_total numeric(16, 2) not null default 0,
  confirmed_at timestamptz,
  confirmed_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, business_id),
  unique (shipment_id),
  foreign key (shipment_id, business_id) references public.shipments (id, business_id) on delete cascade,
  check (status in ('draft', 'confirmed')),
  check (exchange_rate > 0),
  check (invoice_value >= 0 and freight >= 0 and insurance >= 0),
  check (revenue_fee_rate >= 0 and revenue_fee_rate <= 100)
);

create table public.shipment_duty_lines (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  duty_id uuid not null,
  shipment_line_id uuid not null,
  hs_code text,
  quantity numeric(14, 3) not null,
  unit_cost numeric(16, 4) not null,
  invoice_value numeric(16, 2) not null default 0,
  allocated_freight numeric(16, 2) not null default 0,
  allocated_insurance numeric(16, 2) not null default 0,
  cif_value numeric(16, 2) not null default 0,
  customs_override numeric(16, 2),
  customs_value numeric(16, 2) not null default 0,
  duty_rate numeric(7, 3) not null default 0,
  preferential_agreement text,
  duty_amount numeric(16, 2) not null default 0,
  revenue_fee numeric(16, 2) not null default 0,
  total_charges numeric(16, 2) not null default 0,
  landed_unit_cost numeric(16, 4) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (duty_id, shipment_line_id),
  foreign key (duty_id, business_id) references public.shipment_duties (id, business_id) on delete cascade,
  foreign key (shipment_line_id, business_id) references public.shipment_lines (id, business_id) on delete cascade,
  check (quantity > 0),
  check (unit_cost >= 0),
  check (customs_override is null or customs_override >= 0),
  check (duty_rate >= 0 and duty_rate <= 1000)
);

create index duty_preferential_rates_business_id_idx on public.duty_preferential_rates (business_id);
create index duty_preferential_rates_tariff_id_idx on public.duty_preferential_rates (tariff_id);
create index shipment_duties_business_id_idx on public.shipment_duties (business_id);
create index shipment_duties_confirmed_by_idx on public.shipment_duties (confirmed_by);
create index shipment_duty_lines_business_id_idx on public.shipment_duty_lines (business_id);
create index shipment_duty_lines_shipment_line_id_idx on public.shipment_duty_lines (shipment_line_id);

create trigger duty_settings_set_updated_at before update on public.duty_settings
for each row execute function private.set_updated_at();
create trigger duty_tariffs_set_updated_at before update on public.duty_tariffs
for each row execute function private.set_updated_at();
create trigger duty_preferential_rates_set_updated_at before update on public.duty_preferential_rates
for each row execute function private.set_updated_at();
create trigger shipment_duties_set_updated_at before update on public.shipment_duties
for each row execute function private.set_updated_at();
create trigger shipment_duty_lines_set_updated_at before update on public.shipment_duty_lines
for each row execute function private.set_updated_at();

do $do$
declare
  v_table text;
begin
  foreach v_table in array array['duty_settings', 'duty_tariffs', 'duty_preferential_rates', 'shipment_duties', 'shipment_duty_lines']
  loop
    execute format('alter table public.%I enable row level security', v_table);
    execute format('revoke all on table public.%I from public, anon, authenticated', v_table);
    execute format('grant select on table public.%I to authenticated', v_table);
    execute format(
      'create policy %I on public.%I for select to authenticated using (private.is_business_member(business_id) or (select private.is_platform_operator()))',
      'select_' || v_table, v_table
    );
  end loop;

  foreach v_table in array array['duty_settings', 'duty_tariffs', 'duty_preferential_rates']
  loop
    execute format('grant insert, update, delete on table public.%I to authenticated', v_table);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (private.is_business_admin(business_id) or (select private.is_platform_operator()))',
      'insert_' || v_table, v_table
    );
    execute format(
      'create policy %I on public.%I for update to authenticated using (private.is_business_admin(business_id) or (select private.is_platform_operator())) with check (private.is_business_admin(business_id) or (select private.is_platform_operator()))',
      'update_' || v_table, v_table
    );
    execute format(
      'create policy %I on public.%I for delete to authenticated using (private.is_business_admin(business_id) or (select private.is_platform_operator()))',
      'delete_' || v_table, v_table
    );
  end loop;
end;
$do$;

create or replace function private.can_manage_duty(p_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $fn$
  select private.is_platform_operator() or exists (
    select 1
    from public.business_members as member
    where member.business_id = p_business_id
      and member.user_id = (select auth.uid())
      and member.status = 'active'
      and member.role_key in ('owner', 'admin', 'manager')
  );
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
    or v_shipment.stage = 'draft_order'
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

create or replace function private.reopen_shipment_duty(p_shipment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_shipment public.shipments%rowtype;
begin
  select * into v_shipment from public.shipments where id = p_shipment_id for update;
  if not found then
    raise exception 'Shipment not found';
  end if;
  if not private.can_manage_duty(v_shipment.business_id) then
    raise exception 'Only a manager or admin can reopen a duty calculation';
  end if;
  if v_shipment.actuals_locked
    or v_shipment.status in ('delivered', 'cancelled')
    or exists (select 1 from public.shipment_lines as line where line.shipment_id = p_shipment_id and line.quantity_received > 0) then
    raise exception 'Duty can only be reopened while the shipment costs are editable';
  end if;
  update public.shipment_duties
  set status = 'draft', confirmed_at = null, confirmed_by = null
  where shipment_id = p_shipment_id;
end;
$fn$;

create or replace function public.save_shipment_duty(p_shipment_id uuid, p_duty jsonb, p_confirm boolean default false)
returns numeric
language plpgsql
set search_path = ''
as $fn$
begin
  return private.save_shipment_duty(p_shipment_id, p_duty, p_confirm);
end;
$fn$;

create or replace function public.reopen_shipment_duty(p_shipment_id uuid)
returns void
language plpgsql
set search_path = ''
as $fn$
begin
  perform private.reopen_shipment_duty(p_shipment_id);
end;
$fn$;

revoke all on function private.can_manage_duty(uuid) from public, anon, authenticated;
revoke all on function private.save_shipment_duty(uuid, jsonb, boolean) from public, anon, authenticated;
revoke all on function private.reopen_shipment_duty(uuid) from public, anon, authenticated;
grant execute on function private.save_shipment_duty(uuid, jsonb, boolean) to authenticated;
grant execute on function private.reopen_shipment_duty(uuid) to authenticated;

revoke all on function public.save_shipment_duty(uuid, jsonb, boolean) from public, anon;
revoke all on function public.reopen_shipment_duty(uuid) from public, anon;
grant execute on function public.save_shipment_duty(uuid, jsonb, boolean) to authenticated, service_role;
grant execute on function public.reopen_shipment_duty(uuid) to authenticated, service_role;
