-- Move IMEI-tracked phones by unit through adjust, transfer, sale, return, and reconcile.

alter table public.product_imeis
  add column if not exists order_line_id uuid,
  add column if not exists movement_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'product_imeis_order_line_id_fkey'
      and conrelid = 'public.product_imeis'::regclass
  ) then
    alter table public.product_imeis
      add constraint product_imeis_order_line_id_fkey
      foreign key (order_line_id) references public.order_lines (id) on delete restrict;
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'product_imeis_movement_id_fkey'
      and conrelid = 'public.product_imeis'::regclass
  ) then
    alter table public.product_imeis
      add constraint product_imeis_movement_id_fkey
      foreign key (movement_id) references public.inventory_movements (id) on delete restrict;
  end if;
end $$;

create index if not exists product_imeis_order_line_id_idx on public.product_imeis (order_line_id);
create index if not exists product_imeis_movement_id_idx on public.product_imeis (movement_id);

create or replace function private.imei_list(p_imeis text[])
returns text[]
language plpgsql
immutable
set search_path = ''
as $fn$
declare
  v_out text[] := '{}';
  v_imei text;
begin
  if p_imeis is null then
    return v_out;
  end if;
  foreach v_imei in array p_imeis loop
    v_out := array_append(v_out, private.normalize_imei(v_imei));
  end loop;
  if exists (
    select 1 from unnest(v_out) as item(imei) group by item.imei having count(*) > 1
  ) then
    raise exception 'Each IMEI can only be used once';
  end if;
  return v_out;
end;
$fn$;

create or replace function private.product_tracks_imei(p_product_id uuid, p_business_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $fn$
  select coalesce((
    select product.track_imei
    from public.products as product
    where product.id = p_product_id
      and product.business_id = p_business_id
  ), false);
$fn$;

drop function if exists public.adjust_inventory(uuid, uuid, uuid, numeric, text, text);

create or replace function public.adjust_inventory(
  p_business_id uuid,
  p_product_id uuid,
  p_location_id uuid,
  p_quantity numeric,
  p_reason text default 'adjustment',
  p_reference text default null,
  p_imeis text[] default null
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
  v_imeis text[];
  v_imei text;
  v_needed integer;
begin
  if not (private.is_business_member(p_business_id) or private.is_platform_operator()) then
    raise exception 'You are not a member of this business';
  end if;
  if coalesce(p_quantity, 0) = 0 then
    raise exception 'Quantity cannot be zero';
  end if;
  select product.product_type, product.track_imei
  into v_type, v_track_imei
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

  insert into public.inventory_balances (business_id, product_id, location_id, quantity)
  values (p_business_id, p_product_id, p_location_id, p_quantity)
  on conflict (business_id, product_id, location_id)
  do update set quantity = public.inventory_balances.quantity + excluded.quantity,
                updated_at = now();

  insert into public.inventory_movements (
    business_id, product_id, location_id, quantity, reason, reference, created_by
  ) values (
    p_business_id, p_product_id, p_location_id, p_quantity, v_reason,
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

drop function if exists public.transfer_inventory(uuid, uuid, uuid, uuid, numeric);

create or replace function public.transfer_inventory(
  p_business_id uuid,
  p_product_id uuid,
  p_from_location_id uuid,
  p_to_location_id uuid,
  p_quantity numeric,
  p_imeis text[] default null
) returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_on_hand numeric;
  v_track_imei boolean;
  v_imeis text[];
  v_imei text;
begin
  if not (private.is_business_member(p_business_id) or private.is_platform_operator()) then
    raise exception 'You are not a member of this business';
  end if;
  if p_from_location_id = p_to_location_id then
    raise exception 'Choose two different locations';
  end if;
  if coalesce(p_quantity, 0) <= 0 then
    raise exception 'Quantity must be greater than zero';
  end if;

  select product.track_imei into v_track_imei
  from public.products as product
  where product.id = p_product_id and product.business_id = p_business_id;

  select balance.quantity into v_on_hand
  from public.inventory_balances as balance
  where balance.business_id = p_business_id
    and balance.product_id = p_product_id
    and balance.location_id = p_from_location_id
  for update;
  if coalesce(v_on_hand, 0) < p_quantity then
    raise exception 'Not enough stock to transfer';
  end if;

  if v_track_imei then
    v_imeis := private.imei_list(p_imeis);
    if coalesce(array_length(v_imeis, 1), 0) <> p_quantity then
      raise exception 'Enter one IMEI for each unit';
    end if;
    perform public.adjust_inventory(p_business_id, p_product_id, p_from_location_id, -p_quantity, 'transfer_out', null, v_imeis);
    foreach v_imei in array v_imeis loop
      update public.product_imeis as unit
      set status = 'in_stock', location_id = p_to_location_id
      where unit.business_id = p_business_id
        and unit.imei = v_imei
        and unit.status = 'written_off';
    end loop;
    insert into public.inventory_balances (business_id, product_id, location_id, quantity)
    values (p_business_id, p_product_id, p_to_location_id, p_quantity)
    on conflict (business_id, product_id, location_id)
    do update set quantity = public.inventory_balances.quantity + excluded.quantity,
                  updated_at = now();
    insert into public.inventory_movements (
      business_id, product_id, location_id, quantity, reason, created_by
    ) values (
      p_business_id, p_product_id, p_to_location_id, p_quantity, 'transfer_in', auth.uid()
    );
    return;
  end if;

  perform public.adjust_inventory(p_business_id, p_product_id, p_from_location_id, -p_quantity, 'transfer_out', null);
  perform public.adjust_inventory(p_business_id, p_product_id, p_to_location_id, p_quantity, 'transfer_in', null);
end;
$fn$;

create or replace function public.reconcile_imei_stock(
  p_business_id uuid,
  p_product_id uuid,
  p_location_id uuid,
  p_imeis text[] default null,
  p_trim boolean default false
) returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_on_hand numeric(14, 3);
  v_tracked integer;
  v_imeis text[];
  v_imei text;
  v_missing integer;
begin
  if not (private.is_business_member(p_business_id) or private.is_platform_operator()) then
    raise exception 'You are not a member of this business';
  end if;
  if not private.product_tracks_imei(p_product_id, p_business_id) then
    raise exception 'This product does not track IMEI';
  end if;

  select coalesce(balance.quantity, 0) into v_on_hand
  from public.inventory_balances as balance
  where balance.business_id = p_business_id
    and balance.product_id = p_product_id
    and balance.location_id = p_location_id;

  select count(*) into v_tracked
  from public.product_imeis as unit
  where unit.business_id = p_business_id
    and unit.product_id = p_product_id
    and unit.location_id = p_location_id
    and unit.status = 'in_stock';

  if p_trim then
    if v_on_hand > v_tracked then
      perform public.adjust_inventory(
        p_business_id, p_product_id, p_location_id, v_tracked - v_on_hand, 'correction', 'IMEI reconcile'
      );
    end if;
    return;
  end if;

  v_imeis := private.imei_list(p_imeis);
  v_missing := greatest(v_on_hand::integer - v_tracked, 0);
  if coalesce(array_length(v_imeis, 1), 0) = 0 then
    raise exception 'Enter the missing IMEI numbers';
  end if;
  if array_length(v_imeis, 1) > v_missing then
    raise exception 'This location only needs % more IMEI numbers', v_missing;
  end if;

  foreach v_imei in array v_imeis loop
    if exists (
      select 1 from public.product_imeis as unit
      where unit.business_id = p_business_id and unit.imei = v_imei
    ) then
      raise exception 'IMEI % is already assigned', v_imei;
    end if;
    insert into public.product_imeis (
      business_id, product_id, location_id, imei, status
    ) values (
      p_business_id, p_product_id, p_location_id, v_imei, 'in_stock'
    );
  end loop;
end;
$fn$;

create or replace function private.assert_sale_imeis(
  p_business_id uuid,
  p_register_id uuid,
  p_lines jsonb
) returns void
language plpgsql
set search_path = ''
as $fn$
declare
  v_warehouse uuid;
  v_line jsonb;
  v_product public.products%rowtype;
  v_qty integer;
  v_imeis text[];
  v_imei text;
begin
  select register.warehouse_id into v_warehouse
  from public.registers as register
  where register.id = p_register_id and register.business_id = p_business_id;

  for v_line in select element.value from jsonb_array_elements(p_lines) as element(value)
  loop
    select product.* into v_product
    from public.products as product
    where product.id = (v_line->>'product_id')::uuid
      and product.business_id = p_business_id;
    if not found or not v_product.track_imei then
      continue;
    end if;
    v_qty := (v_line->>'quantity')::integer;
    v_imeis := private.imei_list(array(select jsonb_array_elements_text(coalesce(v_line->'imeis', '[]'::jsonb))));
    if coalesce(array_length(v_imeis, 1), 0) <> v_qty then
      raise exception 'Scan or choose one IMEI for each %', v_product.name;
    end if;
    foreach v_imei in array v_imeis loop
      if not exists (
        select 1 from public.product_imeis as unit
        where unit.business_id = p_business_id
          and unit.product_id = v_product.id
          and unit.location_id = v_warehouse
          and unit.imei = v_imei
          and unit.status = 'in_stock'
      ) then
        raise exception 'IMEI % is not in stock at this register', v_imei;
      end if;
    end loop;
  end loop;
end;
$fn$;

create or replace function private.mark_sale_imeis(
  p_business_id uuid,
  p_order_id uuid,
  p_lines jsonb
) returns void
language plpgsql
set search_path = ''
as $fn$
declare
  v_line jsonb;
  v_product_id uuid;
  v_imei text;
  v_order_line uuid;
begin
  for v_line in select element.value from jsonb_array_elements(p_lines) as element(value)
  loop
    v_product_id := (v_line->>'product_id')::uuid;
    if not private.product_tracks_imei(v_product_id, p_business_id) then
      continue;
    end if;
    select line.id into v_order_line
    from public.order_lines as line
    where line.order_id = p_order_id
      and line.business_id = p_business_id
      and line.product_id = v_product_id
    order by line.id
    limit 1;
    for v_imei in
      select private.normalize_imei(value)
      from jsonb_array_elements_text(coalesce(v_line->'imeis', '[]'::jsonb)) as item(value)
    loop
      update public.product_imeis as unit
      set status = 'sold', order_line_id = v_order_line
      where unit.business_id = p_business_id
        and unit.imei = v_imei
        and unit.status = 'in_stock';
      if not found then
        raise exception 'IMEI % could not be sold', v_imei;
      end if;
    end loop;
  end loop;
end;
$fn$;

create or replace function public.complete_pos_sale(
  p_business_id uuid,
  p_register_id uuid,
  p_lines jsonb,
  p_method text,
  p_tendered numeric default null,
  p_notes text default null,
  p_customer_id uuid default null,
  p_discount numeric default 0,
  p_draft_id uuid default null,
  p_tenders jsonb default null,
  p_client_sale_id text default null
) returns jsonb
language plpgsql
set search_path = ''
as $fn$
declare
  v_result jsonb;
begin
  perform private.assert_sale_imeis(p_business_id, p_register_id, p_lines);
  v_result := private.complete_pos_sale(
    p_business_id, p_register_id, p_lines, p_method, p_tendered, p_notes,
    p_customer_id, p_discount, p_draft_id, p_tenders, p_client_sale_id
  );
  if coalesce((v_result->>'replayed')::boolean, false) then
    return v_result;
  end if;
  perform private.mark_sale_imeis(p_business_id, (v_result->>'id')::uuid, p_lines);
  return v_result;
end;
$fn$;

create or replace function public.return_pos_sale(
  p_business_id uuid,
  p_bill_id uuid,
  p_lines jsonb
) returns jsonb
language plpgsql
set search_path = ''
as $fn$
declare
  v_result jsonb;
  v_line jsonb;
  v_order_line public.order_lines%rowtype;
  v_imeis text[];
  v_imei text;
  v_warehouse uuid;
begin
  for v_line in select element.value from jsonb_array_elements(p_lines) as element(value)
  loop
    select line.* into v_order_line
    from public.order_lines as line
    where line.id = (v_line->>'order_line_id')::uuid
      and line.business_id = p_business_id;
    if not found or not private.product_tracks_imei(v_order_line.product_id, p_business_id) then
      continue;
    end if;
    v_imeis := private.imei_list(array(select jsonb_array_elements_text(coalesce(v_line->'imeis', '[]'::jsonb))));
    if coalesce(array_length(v_imeis, 1), 0) <> (v_line->>'quantity')::integer then
      raise exception 'Choose the IMEI for each returned unit';
    end if;
    foreach v_imei in array v_imeis loop
      if not exists (
        select 1 from public.product_imeis as unit
        where unit.business_id = p_business_id
          and unit.order_line_id = v_order_line.id
          and unit.imei = v_imei
          and unit.status = 'sold'
      ) then
        raise exception 'IMEI % was not sold on this line', v_imei;
      end if;
    end loop;
  end loop;

  v_result := private.return_pos_sale(p_business_id, p_bill_id, p_lines);

  select register.warehouse_id into v_warehouse
  from public.bills as bill
  join public.orders as sale on sale.id = bill.order_id and sale.business_id = bill.business_id
  join public.registers as register on register.id = sale.register_id and register.business_id = sale.business_id
  where bill.id = p_bill_id and bill.business_id = p_business_id;

  for v_line in select element.value from jsonb_array_elements(p_lines) as element(value)
  loop
    for v_imei in
      select private.normalize_imei(value)
      from jsonb_array_elements_text(coalesce(v_line->'imeis', '[]'::jsonb)) as item(value)
    loop
      update public.product_imeis as unit
      set status = 'in_stock', location_id = v_warehouse, order_line_id = null
      where unit.business_id = p_business_id
        and unit.imei = v_imei
        and unit.status = 'sold';
    end loop;
  end loop;

  return v_result;
end;
$fn$;

revoke all on function private.imei_list(text[]) from public, anon, authenticated;
revoke all on function private.product_tracks_imei(uuid, uuid) from public, anon, authenticated;
revoke all on function private.assert_sale_imeis(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function private.mark_sale_imeis(uuid, uuid, jsonb) from public, anon, authenticated;

revoke all on function public.adjust_inventory(uuid, uuid, uuid, numeric, text, text, text[]) from public, anon;
revoke all on function public.transfer_inventory(uuid, uuid, uuid, uuid, numeric, text[]) from public, anon;
revoke all on function public.reconcile_imei_stock(uuid, uuid, uuid, text[], boolean) from public, anon;
grant execute on function public.adjust_inventory(uuid, uuid, uuid, numeric, text, text, text[]) to authenticated, service_role;
grant execute on function public.transfer_inventory(uuid, uuid, uuid, uuid, numeric, text[]) to authenticated, service_role;
grant execute on function public.reconcile_imei_stock(uuid, uuid, uuid, text[], boolean) to authenticated, service_role;
