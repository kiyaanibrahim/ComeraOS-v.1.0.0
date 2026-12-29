-- Numbered inventory documents for stock counts, adjustments, and transfers.

create table public.stock_counts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  location_id uuid not null,
  number text not null,
  status text not null default 'counting',
  counted_on date not null default current_date,
  variance_value numeric(14, 2) not null default 0,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, business_id),
  unique (business_id, number),
  check (status in ('counting', 'to_review', 'finished', 'cancelled')),
  foreign key (location_id, business_id) references public.locations (id, business_id) on delete restrict
);

create table public.stock_count_lines (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  count_id uuid not null,
  product_id uuid not null,
  expected_qty numeric(14, 3) not null default 0,
  counted_qty numeric(14, 3),
  imeis text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (count_id, product_id),
  foreign key (count_id, business_id) references public.stock_counts (id, business_id) on delete cascade,
  foreign key (product_id, business_id) references public.products (id, business_id) on delete restrict
);

create table public.stock_adjustments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  location_id uuid not null,
  number text not null,
  adj_type text not null default 'correction',
  reason text,
  status text not null default 'draft',
  item_count integer not null default 0,
  value numeric(14, 2) not null default 0,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, business_id),
  unique (business_id, number),
  check (adj_type in ('correction', 'wastage', 'damaged', 'count')),
  check (status in ('draft', 'posted', 'cancelled')),
  foreign key (location_id, business_id) references public.locations (id, business_id) on delete restrict
);

create table public.stock_adjustment_lines (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  adjustment_id uuid not null,
  product_id uuid not null,
  quantity numeric(14, 3) not null,
  imeis text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (adjustment_id, product_id),
  check (quantity <> 0),
  foreign key (adjustment_id, business_id) references public.stock_adjustments (id, business_id) on delete cascade,
  foreign key (product_id, business_id) references public.products (id, business_id) on delete restrict
);

create table public.stock_transfers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  from_location_id uuid not null,
  to_location_id uuid not null,
  number text not null,
  status text not null default 'requested',
  requested_cost numeric(14, 2) not null default 0,
  requested_at timestamptz not null default now(),
  received_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, business_id),
  unique (business_id, number),
  check (from_location_id <> to_location_id),
  check (status in ('requested', 'partly_received', 'closed', 'cancelled')),
  foreign key (from_location_id, business_id) references public.locations (id, business_id) on delete restrict,
  foreign key (to_location_id, business_id) references public.locations (id, business_id) on delete restrict
);

create table public.stock_transfer_lines (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  transfer_id uuid not null,
  product_id uuid not null,
  requested_qty numeric(14, 3) not null,
  received_qty numeric(14, 3) not null default 0,
  imeis text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (transfer_id, product_id),
  check (requested_qty > 0),
  check (received_qty >= 0),
  foreign key (transfer_id, business_id) references public.stock_transfers (id, business_id) on delete cascade,
  foreign key (product_id, business_id) references public.products (id, business_id) on delete restrict
);

create index stock_counts_business_id_idx on public.stock_counts (business_id);
create index stock_counts_location_id_idx on public.stock_counts (location_id);
create index stock_count_lines_business_id_idx on public.stock_count_lines (business_id);
create index stock_count_lines_count_id_idx on public.stock_count_lines (count_id);
create index stock_count_lines_product_id_idx on public.stock_count_lines (product_id);
create index stock_adjustments_business_id_idx on public.stock_adjustments (business_id);
create index stock_adjustments_location_id_idx on public.stock_adjustments (location_id);
create index stock_adjustment_lines_business_id_idx on public.stock_adjustment_lines (business_id);
create index stock_adjustment_lines_adjustment_id_idx on public.stock_adjustment_lines (adjustment_id);
create index stock_adjustment_lines_product_id_idx on public.stock_adjustment_lines (product_id);
create index stock_transfers_business_id_idx on public.stock_transfers (business_id);
create index stock_transfers_from_location_id_idx on public.stock_transfers (from_location_id);
create index stock_transfers_to_location_id_idx on public.stock_transfers (to_location_id);
create index stock_transfer_lines_business_id_idx on public.stock_transfer_lines (business_id);
create index stock_transfer_lines_transfer_id_idx on public.stock_transfer_lines (transfer_id);
create index stock_transfer_lines_product_id_idx on public.stock_transfer_lines (product_id);

create trigger stock_counts_set_updated_at
before update on public.stock_counts
for each row execute function private.set_updated_at();

create trigger stock_count_lines_set_updated_at
before update on public.stock_count_lines
for each row execute function private.set_updated_at();

create trigger stock_adjustments_set_updated_at
before update on public.stock_adjustments
for each row execute function private.set_updated_at();

create trigger stock_adjustment_lines_set_updated_at
before update on public.stock_adjustment_lines
for each row execute function private.set_updated_at();

create trigger stock_transfers_set_updated_at
before update on public.stock_transfers
for each row execute function private.set_updated_at();

create trigger stock_transfer_lines_set_updated_at
before update on public.stock_transfer_lines
for each row execute function private.set_updated_at();

alter table public.stock_counts enable row level security;
alter table public.stock_count_lines enable row level security;
alter table public.stock_adjustments enable row level security;
alter table public.stock_adjustment_lines enable row level security;
alter table public.stock_transfers enable row level security;
alter table public.stock_transfer_lines enable row level security;

revoke all on table public.stock_counts from public, anon, authenticated;
revoke all on table public.stock_count_lines from public, anon, authenticated;
revoke all on table public.stock_adjustments from public, anon, authenticated;
revoke all on table public.stock_adjustment_lines from public, anon, authenticated;
revoke all on table public.stock_transfers from public, anon, authenticated;
revoke all on table public.stock_transfer_lines from public, anon, authenticated;

grant select on table public.stock_counts to authenticated;
grant select on table public.stock_count_lines to authenticated;
grant select on table public.stock_adjustments to authenticated;
grant select on table public.stock_adjustment_lines to authenticated;
grant select on table public.stock_transfers to authenticated;
grant select on table public.stock_transfer_lines to authenticated;

create policy select_stock_count on public.stock_counts
for select to authenticated
using (private.is_business_member(business_id) or (select private.is_platform_operator()));

create policy select_stock_count_line on public.stock_count_lines
for select to authenticated
using (private.is_business_member(business_id) or (select private.is_platform_operator()));

create policy select_stock_adjustment on public.stock_adjustments
for select to authenticated
using (private.is_business_member(business_id) or (select private.is_platform_operator()));

create policy select_stock_adjustment_line on public.stock_adjustment_lines
for select to authenticated
using (private.is_business_member(business_id) or (select private.is_platform_operator()));

create policy select_stock_transfer on public.stock_transfers
for select to authenticated
using (private.is_business_member(business_id) or (select private.is_platform_operator()));

create policy select_stock_transfer_line on public.stock_transfer_lines
for select to authenticated
using (private.is_business_member(business_id) or (select private.is_platform_operator()));

create or replace function private.next_stock_number(p_business_id uuid, p_prefix text, p_table text)
returns text
language plpgsql
set search_path = ''
as $fn$
declare
  v_count integer;
begin
  if p_table = 'stock_counts' then
    select count(*) + 1 into v_count from public.stock_counts where business_id = p_business_id;
  elsif p_table = 'stock_adjustments' then
    select count(*) + 1 into v_count from public.stock_adjustments where business_id = p_business_id;
  elsif p_table = 'stock_transfers' then
    select count(*) + 1 into v_count from public.stock_transfers where business_id = p_business_id;
  else
    raise exception 'Unknown stock document';
  end if;
  return p_prefix || '-' || lpad(v_count::text, 4, '0');
end;
$fn$;

create or replace function private.require_stock_member(p_business_id uuid)
returns void
language plpgsql
set search_path = ''
as $fn$
begin
  if not (private.is_business_member(p_business_id) or private.is_platform_operator()) then
    raise exception 'You are not a member of this business';
  end if;
end;
$fn$;

create or replace function public.create_stock_count(p_business_id uuid, p_location_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_id uuid;
begin
  perform private.require_stock_member(p_business_id);
  if not exists (
    select 1 from public.locations as location
    where location.id = p_location_id and location.business_id = p_business_id
  ) then
    raise exception 'Choose a location';
  end if;

  insert into public.stock_counts (business_id, location_id, number, created_by)
  values (p_business_id, p_location_id, private.next_stock_number(p_business_id, 'SC', 'stock_counts'), auth.uid())
  returning id into v_id;

  insert into public.stock_count_lines (business_id, count_id, product_id, expected_qty)
  select p_business_id, v_id, product.id, coalesce(balance.quantity, 0)
  from public.products as product
  left join public.inventory_balances as balance
    on balance.product_id = product.id
   and balance.location_id = p_location_id
   and balance.business_id = p_business_id
  where product.business_id = p_business_id
    and product.product_type in ('standard', 'variant')
    and product.status = 'active';

  return v_id;
end;
$fn$;

create or replace function public.save_stock_count_lines(p_count_id uuid, p_lines jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_count public.stock_counts%rowtype;
  v_line jsonb;
begin
  select * into v_count from public.stock_counts where id = p_count_id for update;
  if not found then
    raise exception 'Count not found';
  end if;
  perform private.require_stock_member(v_count.business_id);
  if v_count.status not in ('counting', 'to_review') then
    raise exception 'This count can no longer be edited';
  end if;

  for v_line in select element.value from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) as element(value)
  loop
    update public.stock_count_lines as line
    set counted_qty = (v_line->>'counted_qty')::numeric,
        imeis = coalesce(array(select jsonb_array_elements_text(coalesce(v_line->'imeis', '[]'::jsonb))), '{}')
    where line.count_id = p_count_id
      and line.product_id = (v_line->>'product_id')::uuid
      and line.business_id = v_count.business_id;
  end loop;

  update public.stock_counts
  set status = 'to_review'
  where id = p_count_id;
end;
$fn$;

create or replace function public.finish_stock_count(p_count_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_count public.stock_counts%rowtype;
  v_line record;
  v_delta numeric(14, 3);
  v_variance numeric(14, 2) := 0;
  v_cost numeric(14, 2);
  v_track boolean;
  v_imeis text[];
  v_imei text;
begin
  select * into v_count from public.stock_counts where id = p_count_id for update;
  if not found then
    raise exception 'Count not found';
  end if;
  perform private.require_stock_member(v_count.business_id);
  if v_count.status not in ('counting', 'to_review') then
    raise exception 'This count is already closed';
  end if;

  for v_line in
    select line.*, product.cost, product.track_imei, product.name
    from public.stock_count_lines as line
    join public.products as product on product.id = line.product_id and product.business_id = line.business_id
    where line.count_id = p_count_id
  loop
    if v_line.counted_qty is null then
      raise exception 'Enter a counted quantity for every product';
    end if;
    v_delta := v_line.counted_qty - v_line.expected_qty;
    v_cost := coalesce(v_line.cost, 0);
    v_variance := v_variance + round(v_delta * v_cost, 2);
    if v_delta = 0 then
      continue;
    end if;

    if v_line.track_imei then
      v_imeis := private.imei_list(v_line.imeis);
      if v_delta > 0 then
        if coalesce(array_length(v_imeis, 1), 0) <> v_delta then
          raise exception 'Enter the new IMEI numbers for %', v_line.name;
        end if;
        perform public.adjust_inventory(
          v_count.business_id, v_line.product_id, v_count.location_id, v_delta, 'count', v_count.number, v_imeis
        );
      else
        if coalesce(array_length(v_imeis, 1), 0) <> abs(v_delta) then
          raise exception 'Enter the missing IMEI numbers for %', v_line.name;
        end if;
        perform public.adjust_inventory(
          v_count.business_id, v_line.product_id, v_count.location_id, v_delta, 'count', v_count.number, v_imeis
        );
      end if;
    else
      perform public.adjust_inventory(
        v_count.business_id, v_line.product_id, v_count.location_id, v_delta, 'count', v_count.number
      );
    end if;
  end loop;

  update public.stock_counts
  set status = 'finished', variance_value = v_variance, counted_on = current_date
  where id = p_count_id;
end;
$fn$;

create or replace function public.create_stock_adjustment(
  p_business_id uuid,
  p_location_id uuid,
  p_adj_type text,
  p_reason text,
  p_lines jsonb
) returns uuid
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_id uuid;
  v_line jsonb;
  v_items integer := 0;
  v_value numeric(14, 2) := 0;
  v_cost numeric(14, 2);
  v_qty numeric(14, 3);
begin
  perform private.require_stock_member(p_business_id);
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Add at least one product';
  end if;

  insert into public.stock_adjustments (
    business_id, location_id, number, adj_type, reason, created_by
  ) values (
    p_business_id, p_location_id, private.next_stock_number(p_business_id, 'ADJ', 'stock_adjustments'),
    case when p_adj_type in ('correction', 'wastage', 'damaged', 'count') then p_adj_type else 'correction' end,
    nullif(btrim(coalesce(p_reason, '')), ''),
    auth.uid()
  ) returning id into v_id;

  for v_line in select element.value from jsonb_array_elements(p_lines) as element(value)
  loop
    v_qty := (v_line->>'quantity')::numeric;
    if v_qty is null or v_qty = 0 then
      raise exception 'Quantity cannot be zero';
    end if;
    insert into public.stock_adjustment_lines (business_id, adjustment_id, product_id, quantity, imeis)
    values (
      p_business_id,
      v_id,
      (v_line->>'product_id')::uuid,
      v_qty,
      coalesce(array(select jsonb_array_elements_text(coalesce(v_line->'imeis', '[]'::jsonb))), '{}')
    );
    select product.cost into v_cost
    from public.products as product
    where product.id = (v_line->>'product_id')::uuid and product.business_id = p_business_id;
    v_items := v_items + 1;
    v_value := v_value + round(v_qty * coalesce(v_cost, 0), 2);
  end loop;

  update public.stock_adjustments
  set item_count = v_items, value = v_value
  where id = v_id;

  return v_id;
end;
$fn$;

create or replace function public.post_stock_adjustment(p_adjustment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_adj public.stock_adjustments%rowtype;
  v_line record;
  v_imeis text[];
begin
  select * into v_adj from public.stock_adjustments where id = p_adjustment_id for update;
  if not found then
    raise exception 'Adjustment not found';
  end if;
  perform private.require_stock_member(v_adj.business_id);
  if v_adj.status <> 'draft' then
    raise exception 'This adjustment is already posted';
  end if;

  for v_line in
    select line.*, product.track_imei
    from public.stock_adjustment_lines as line
    join public.products as product on product.id = line.product_id and product.business_id = line.business_id
    where line.adjustment_id = p_adjustment_id
  loop
    v_imeis := case when v_line.track_imei then private.imei_list(v_line.imeis) else null end;
    perform public.adjust_inventory(
      v_adj.business_id,
      v_line.product_id,
      v_adj.location_id,
      v_line.quantity,
      v_adj.adj_type,
      coalesce(v_adj.reason, v_adj.number),
      v_imeis
    );
  end loop;

  update public.stock_adjustments set status = 'posted' where id = p_adjustment_id;
end;
$fn$;

create or replace function public.create_stock_transfer(
  p_business_id uuid,
  p_from_location_id uuid,
  p_to_location_id uuid,
  p_lines jsonb
) returns uuid
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_id uuid;
  v_line jsonb;
  v_qty numeric(14, 3);
  v_cost numeric(14, 2);
  v_total numeric(14, 2) := 0;
  v_on_hand numeric(14, 3);
begin
  perform private.require_stock_member(p_business_id);
  if p_from_location_id = p_to_location_id then
    raise exception 'Choose two different locations';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Add at least one product';
  end if;

  insert into public.stock_transfers (
    business_id, from_location_id, to_location_id, number, created_by
  ) values (
    p_business_id, p_from_location_id, p_to_location_id,
    private.next_stock_number(p_business_id, 'TR', 'stock_transfers'),
    auth.uid()
  ) returning id into v_id;

  for v_line in select element.value from jsonb_array_elements(p_lines) as element(value)
  loop
    v_qty := (v_line->>'quantity')::numeric;
    if v_qty is null or v_qty <= 0 then
      raise exception 'Quantity must be greater than zero';
    end if;
    select coalesce(balance.quantity, 0) into v_on_hand
    from public.inventory_balances as balance
    where balance.business_id = p_business_id
      and balance.product_id = (v_line->>'product_id')::uuid
      and balance.location_id = p_from_location_id;
    if coalesce(v_on_hand, 0) < v_qty then
      raise exception 'Not enough stock to transfer';
    end if;
    insert into public.stock_transfer_lines (
      business_id, transfer_id, product_id, requested_qty, imeis
    ) values (
      p_business_id,
      v_id,
      (v_line->>'product_id')::uuid,
      v_qty,
      coalesce(array(select jsonb_array_elements_text(coalesce(v_line->'imeis', '[]'::jsonb))), '{}')
    );
    select product.cost into v_cost
    from public.products as product
    where product.id = (v_line->>'product_id')::uuid and product.business_id = p_business_id;
    v_total := v_total + round(v_qty * coalesce(v_cost, 0), 2);
  end loop;

  update public.stock_transfers set requested_cost = v_total where id = v_id;
  return v_id;
end;
$fn$;

create or replace function public.receive_stock_transfer(p_transfer_id uuid, p_lines jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_transfer public.stock_transfers%rowtype;
  v_line jsonb;
  v_row public.stock_transfer_lines%rowtype;
  v_qty numeric(14, 3);
  v_imeis text[];
  v_open integer;
  v_track boolean;
begin
  select * into v_transfer from public.stock_transfers where id = p_transfer_id for update;
  if not found then
    raise exception 'Transfer not found';
  end if;
  perform private.require_stock_member(v_transfer.business_id);
  if v_transfer.status not in ('requested', 'partly_received') then
    raise exception 'This transfer cannot be received';
  end if;

  for v_line in select element.value from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) as element(value)
  loop
    v_qty := (v_line->>'quantity')::numeric;
    if v_qty is null or v_qty <= 0 then
      continue;
    end if;
    select * into v_row
    from public.stock_transfer_lines
    where transfer_id = p_transfer_id
      and product_id = (v_line->>'product_id')::uuid
    for update;
    if not found then
      raise exception 'That product is not on this transfer';
    end if;
    if v_row.received_qty + v_qty > v_row.requested_qty then
      raise exception 'Receive quantity is higher than the requested quantity';
    end if;
    select product.track_imei into v_track
    from public.products as product
    where product.id = v_row.product_id and product.business_id = v_transfer.business_id;
    v_imeis := case
      when v_track then private.imei_list(array(select jsonb_array_elements_text(coalesce(v_line->'imeis', '[]'::jsonb))))
      else null
    end;
    perform public.transfer_inventory(
      v_transfer.business_id,
      v_row.product_id,
      v_transfer.from_location_id,
      v_transfer.to_location_id,
      v_qty,
      v_imeis
    );
    update public.stock_transfer_lines
    set received_qty = received_qty + v_qty
    where id = v_row.id;
  end loop;

  select count(*) into v_open
  from public.stock_transfer_lines
  where transfer_id = p_transfer_id and received_qty < requested_qty;

  update public.stock_transfers
  set status = case when v_open = 0 then 'closed' else 'partly_received' end,
      received_at = case when v_open = 0 then now() else received_at end
  where id = p_transfer_id;
end;
$fn$;

create or replace function public.cancel_stock_transfer(p_transfer_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_transfer public.stock_transfers%rowtype;
begin
  select * into v_transfer from public.stock_transfers where id = p_transfer_id for update;
  if not found then
    raise exception 'Transfer not found';
  end if;
  perform private.require_stock_member(v_transfer.business_id);
  if v_transfer.status <> 'requested' then
    raise exception 'Only a requested transfer can be cancelled';
  end if;
  update public.stock_transfers set status = 'cancelled' where id = p_transfer_id;
end;
$fn$;

revoke all on function private.next_stock_number(uuid, text, text) from public, anon, authenticated;
revoke all on function private.require_stock_member(uuid) from public, anon, authenticated;

revoke all on function public.create_stock_count(uuid, uuid) from public, anon;
revoke all on function public.save_stock_count_lines(uuid, jsonb) from public, anon;
revoke all on function public.finish_stock_count(uuid) from public, anon;
revoke all on function public.create_stock_adjustment(uuid, uuid, text, text, jsonb) from public, anon;
revoke all on function public.post_stock_adjustment(uuid) from public, anon;
revoke all on function public.create_stock_transfer(uuid, uuid, uuid, jsonb) from public, anon;
revoke all on function public.receive_stock_transfer(uuid, jsonb) from public, anon;
revoke all on function public.cancel_stock_transfer(uuid) from public, anon;

grant execute on function public.create_stock_count(uuid, uuid) to authenticated, service_role;
grant execute on function public.save_stock_count_lines(uuid, jsonb) to authenticated, service_role;
grant execute on function public.finish_stock_count(uuid) to authenticated, service_role;
grant execute on function public.create_stock_adjustment(uuid, uuid, text, text, jsonb) to authenticated, service_role;
grant execute on function public.post_stock_adjustment(uuid) to authenticated, service_role;
grant execute on function public.create_stock_transfer(uuid, uuid, uuid, jsonb) to authenticated, service_role;
grant execute on function public.receive_stock_transfer(uuid, jsonb) to authenticated, service_role;
grant execute on function public.cancel_stock_transfer(uuid) to authenticated, service_role;
