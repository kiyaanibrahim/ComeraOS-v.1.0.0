-- Analytics query helpers. Read-only aggregates for the analytics pages.
-- SECURITY INVOKER so row level security still applies.

create index if not exists orders_business_created_idx
  on public.orders (business_id, created_at);

create index if not exists sale_returns_business_created_idx
  on public.sale_returns (business_id, created_at);

create index if not exists payments_business_created_idx
  on public.payments (business_id, created_at);

create index if not exists register_sessions_business_opened_idx
  on public.register_sessions (business_id, opened_at);

create or replace function private.analytics_zone(p_business_id uuid)
returns text
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_zone text;
begin
  if p_business_id is null then
    raise exception 'Business is required';
  end if;
  if not (private.is_business_member(p_business_id) or private.is_platform_operator()) then
    raise exception 'You are not a member of this business';
  end if;
  select coalesce(nullif(business.timezone, ''), 'UTC')
    into v_zone
  from public.businesses as business
  where business.id = p_business_id;
  if v_zone is null then
    raise exception 'This business is not available';
  end if;
  return v_zone;
end;
$$;

create or replace function private.analytics_bounds(
  p_zone text,
  p_from date,
  p_to date,
  out start_at timestamptz,
  out end_at timestamptz
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'Choose a valid date range';
  end if;
  start_at := (p_from::timestamp at time zone p_zone);
  end_at := ((p_to + 1)::timestamp at time zone p_zone);
end;
$$;

revoke all on function private.analytics_zone(uuid) from public, anon;
revoke all on function private.analytics_bounds(text, date, date) from public, anon;
grant execute on function private.analytics_zone(uuid) to authenticated;
grant execute on function private.analytics_bounds(text, date, date) to authenticated;

create or replace function public.analytics_summary(
  p_business_id uuid,
  p_from date,
  p_to date,
  p_location_id uuid default null
)
returns table (
  revenue numeric,
  prior_revenue numeric,
  cost numeric,
  prior_cost numeric,
  profit numeric,
  prior_profit numeric,
  discount numeric,
  prior_discount numeric,
  tax numeric,
  prior_tax numeric,
  sales numeric,
  prior_sales numeric,
  tickets bigint,
  prior_tickets bigint,
  refund_bills bigint,
  prior_refund_bills bigint,
  refund_amount numeric,
  prior_refund_amount numeric,
  void_bills bigint,
  prior_void_bills bigint,
  avg_ticket numeric,
  prior_avg_ticket numeric,
  avg_daily_sales numeric,
  prior_avg_daily_sales numeric
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_zone text;
  v_start timestamptz;
  v_end timestamptz;
  v_days integer;
  v_prior_from date;
  v_prior_to date;
  v_prior_start timestamptz;
  v_prior_end timestamptz;
begin
  v_zone := private.analytics_zone(p_business_id);
  select bounds.start_at, bounds.end_at into v_start, v_end
  from private.analytics_bounds(v_zone, p_from, p_to) as bounds;
  v_days := (p_to - p_from) + 1;
  v_prior_to := p_from - 1;
  v_prior_from := v_prior_to - (v_days - 1);
  select bounds.start_at, bounds.end_at into v_prior_start, v_prior_end
  from private.analytics_bounds(v_zone, v_prior_from, v_prior_to) as bounds;

  return query
  with current_orders as (
    select sale.*
    from public.orders as sale
    where sale.business_id = p_business_id
      and sale.status = 'completed'
      and sale.created_at >= v_start
      and sale.created_at < v_end
      and (p_location_id is null or sale.location_id = p_location_id)
  ),
  prior_orders as (
    select sale.*
    from public.orders as sale
    where sale.business_id = p_business_id
      and sale.status = 'completed'
      and sale.created_at >= v_prior_start
      and sale.created_at < v_prior_end
      and (p_location_id is null or sale.location_id = p_location_id)
  ),
  current_returns as (
    select ret.id, ret.amount
    from public.sale_returns as ret
    join public.orders as sale on sale.id = ret.order_id and sale.business_id = ret.business_id
    where ret.business_id = p_business_id
      and ret.created_at >= v_start
      and ret.created_at < v_end
      and (p_location_id is null or sale.location_id = p_location_id)
  ),
  prior_returns as (
    select ret.id, ret.amount
    from public.sale_returns as ret
    join public.orders as sale on sale.id = ret.order_id and sale.business_id = ret.business_id
    where ret.business_id = p_business_id
      and ret.created_at >= v_prior_start
      and ret.created_at < v_prior_end
      and (p_location_id is null or sale.location_id = p_location_id)
  ),
  current_return_lines as (
    select
      coalesce(sum(line.line_total), 0) as line_total,
      coalesce(sum(line.quantity * line.unit_cost), 0) as cost
    from public.sale_return_lines as line
    join current_returns as ret on ret.id = line.return_id
    where line.business_id = p_business_id
  ),
  prior_return_lines as (
    select
      coalesce(sum(line.line_total), 0) as line_total,
      coalesce(sum(line.quantity * line.unit_cost), 0) as cost
    from public.sale_return_lines as line
    join prior_returns as ret on ret.id = line.return_id
    where line.business_id = p_business_id
  ),
  current_cost as (
    select coalesce(sum(line.quantity * line.unit_cost), 0) as cost
    from public.order_lines as line
    join current_orders as sale on sale.id = line.order_id
    where line.business_id = p_business_id
  ),
  prior_cost as (
    select coalesce(sum(line.quantity * line.unit_cost), 0) as cost
    from public.order_lines as line
    join prior_orders as sale on sale.id = line.order_id
    where line.business_id = p_business_id
  ),
  current_voids as (
    select count(*)::bigint as voids
    from public.orders as sale
    where sale.business_id = p_business_id
      and sale.status = 'void'
      and sale.created_at >= v_start
      and sale.created_at < v_end
      and (p_location_id is null or sale.location_id = p_location_id)
  ),
  prior_voids as (
    select count(*)::bigint as voids
    from public.orders as sale
    where sale.business_id = p_business_id
      and sale.status = 'void'
      and sale.created_at >= v_prior_start
      and sale.created_at < v_prior_end
      and (p_location_id is null or sale.location_id = p_location_id)
  ),
  figures as (
    select
      round(coalesce((select sum(sale.subtotal - sale.discount) from current_orders as sale), 0) - (select line_total from current_return_lines), 2) as revenue,
      round(coalesce((select sum(sale.subtotal - sale.discount) from prior_orders as sale), 0) - (select line_total from prior_return_lines), 2) as prior_revenue,
      round((select cost from current_cost) - (select cost from current_return_lines), 2) as cost,
      round((select cost from prior_cost) - (select cost from prior_return_lines), 2) as prior_cost,
      round(coalesce((select sum(sale.discount) from current_orders as sale), 0), 2) as discount,
      round(coalesce((select sum(sale.discount) from prior_orders as sale), 0), 2) as prior_discount,
      round(
        coalesce((select sum(sale.tax) from current_orders as sale), 0)
        - greatest(coalesce((select sum(ret.amount) from current_returns as ret), 0) - (select line_total from current_return_lines), 0),
        2
      ) as tax,
      round(
        coalesce((select sum(sale.tax) from prior_orders as sale), 0)
        - greatest(coalesce((select sum(ret.amount) from prior_returns as ret), 0) - (select line_total from prior_return_lines), 0),
        2
      ) as prior_tax,
      round(coalesce((select sum(sale.total) from current_orders as sale), 0) - coalesce((select sum(ret.amount) from current_returns as ret), 0), 2) as sales,
      round(coalesce((select sum(sale.total) from prior_orders as sale), 0) - coalesce((select sum(ret.amount) from prior_returns as ret), 0), 2) as prior_sales,
      (select count(*)::bigint from current_orders) as tickets,
      (select count(*)::bigint from prior_orders) as prior_tickets,
      (select count(*)::bigint from current_returns) as refund_bills,
      (select count(*)::bigint from prior_returns) as prior_refund_bills,
      round(coalesce((select sum(ret.amount) from current_returns as ret), 0), 2) as refund_amount,
      round(coalesce((select sum(ret.amount) from prior_returns as ret), 0), 2) as prior_refund_amount,
      (select voids from current_voids) as void_bills,
      (select voids from prior_voids) as prior_void_bills
  )
  select
    figures.revenue,
    figures.prior_revenue,
    figures.cost,
    figures.prior_cost,
    round(figures.revenue - figures.cost, 2),
    round(figures.prior_revenue - figures.prior_cost, 2),
    figures.discount,
    figures.prior_discount,
    figures.tax,
    figures.prior_tax,
    figures.sales,
    figures.prior_sales,
    figures.tickets,
    figures.prior_tickets,
    figures.refund_bills,
    figures.prior_refund_bills,
    figures.refund_amount,
    figures.prior_refund_amount,
    figures.void_bills,
    figures.prior_void_bills,
    case when figures.tickets = 0 then 0 else round(figures.sales / figures.tickets, 2) end,
    case when figures.prior_tickets = 0 then 0 else round(figures.prior_sales / figures.prior_tickets, 2) end,
    round(figures.sales / v_days, 2),
    round(figures.prior_sales / v_days, 2)
  from figures;
end;
$$;

create or replace function public.analytics_daily(
  p_business_id uuid,
  p_from date,
  p_to date,
  p_location_id uuid default null
)
returns table (
  day date,
  revenue numeric,
  sales numeric,
  cost numeric,
  profit numeric,
  tax numeric,
  discount numeric,
  tickets bigint
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_zone text;
  v_start timestamptz;
  v_end timestamptz;
begin
  v_zone := private.analytics_zone(p_business_id);
  select bounds.start_at, bounds.end_at into v_start, v_end
  from private.analytics_bounds(v_zone, p_from, p_to) as bounds;

  return query
  with days as (
    select generate_series(p_from, p_to, interval '1 day')::date as day
  ),
  sales as (
    select
      (sale.created_at at time zone v_zone)::date as day,
      sum(sale.subtotal - sale.discount) as revenue,
      sum(sale.total) as sales,
      sum(sale.tax) as tax,
      sum(sale.discount) as discount,
      count(*)::bigint as tickets
    from public.orders as sale
    where sale.business_id = p_business_id
      and sale.status = 'completed'
      and sale.created_at >= v_start
      and sale.created_at < v_end
      and (p_location_id is null or sale.location_id = p_location_id)
    group by 1
  ),
  costs as (
    select
      (sale.created_at at time zone v_zone)::date as day,
      sum(line.quantity * line.unit_cost) as cost
    from public.order_lines as line
    join public.orders as sale on sale.id = line.order_id and sale.business_id = line.business_id
    where sale.business_id = p_business_id
      and sale.status = 'completed'
      and sale.created_at >= v_start
      and sale.created_at < v_end
      and (p_location_id is null or sale.location_id = p_location_id)
    group by 1
  ),
  returns as (
    select
      (ret.created_at at time zone v_zone)::date as day,
      sum(ret.amount) as refund_amount,
      coalesce(sum(line.line_total), 0) as line_total,
      coalesce(sum(line.quantity * line.unit_cost), 0) as cost
    from public.sale_returns as ret
    join public.orders as sale on sale.id = ret.order_id and sale.business_id = ret.business_id
    left join public.sale_return_lines as line on line.return_id = ret.id and line.business_id = ret.business_id
    where ret.business_id = p_business_id
      and ret.created_at >= v_start
      and ret.created_at < v_end
      and (p_location_id is null or sale.location_id = p_location_id)
    group by 1
  )
  select
    days.day,
    round(coalesce(sales.revenue, 0) - coalesce(returns.line_total, 0), 2),
    round(coalesce(sales.sales, 0) - coalesce(returns.refund_amount, 0), 2),
    round(coalesce(costs.cost, 0) - coalesce(returns.cost, 0), 2),
    round((coalesce(sales.revenue, 0) - coalesce(returns.line_total, 0)) - (coalesce(costs.cost, 0) - coalesce(returns.cost, 0)), 2),
    round(coalesce(sales.tax, 0) - greatest(coalesce(returns.refund_amount, 0) - coalesce(returns.line_total, 0), 0), 2),
    round(coalesce(sales.discount, 0), 2),
    coalesce(sales.tickets, 0)
  from days
  left join sales on sales.day = days.day
  left join costs on costs.day = days.day
  left join returns on returns.day = days.day
  order by days.day;
end;
$$;

create or replace function public.analytics_ranked(
  p_business_id uuid,
  p_from date,
  p_to date,
  p_dimension text,
  p_location_id uuid default null
)
returns table (
  id text,
  name text,
  quantity numeric,
  sales numeric,
  cost numeric,
  profit numeric,
  margin numeric,
  tickets bigint
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_zone text;
  v_start timestamptz;
  v_end timestamptz;
begin
  if p_dimension not in ('product', 'brand', 'category', 'supplier', 'customer', 'location', 'staff', 'payment') then
    raise exception 'Unknown analytics dimension';
  end if;
  v_zone := private.analytics_zone(p_business_id);
  select bounds.start_at, bounds.end_at into v_start, v_end
  from private.analytics_bounds(v_zone, p_from, p_to) as bounds;

  if p_dimension = 'payment' then
    return query
    with collected as (
      select
        pay.method as id,
        pay.method as name,
        sum(case when pay.status = 'succeeded' then pay.amount else 0 end) as sales,
        sum(case when pay.status = 'refunded' then pay.amount else 0 end) as refunds,
        count(*) filter (where pay.status = 'succeeded')::bigint as tickets
      from public.payments as pay
      left join public.orders as sale on sale.id = pay.order_id and sale.business_id = pay.business_id
      where pay.business_id = p_business_id
        and pay.status in ('succeeded', 'refunded')
        and pay.created_at >= v_start
        and pay.created_at < v_end
        and (p_location_id is null or sale.location_id = p_location_id)
      group by pay.method
    )
    select
      collected.id,
      collected.name,
      0::numeric,
      round(collected.sales - collected.refunds, 2),
      round(collected.refunds, 2),
      round(collected.sales, 2),
      0::numeric,
      collected.tickets
    from collected
    order by 4 desc, 2;
    return;
  end if;

  return query
  with sold as (
    select
      sale.id as order_id,
      sale.customer_id,
      sale.location_id,
      sale.created_by,
      line.product_id,
      line.description,
      line.quantity,
      line.line_total,
      line.quantity * line.unit_cost as cost
    from public.orders as sale
    join public.order_lines as line on line.order_id = sale.id and line.business_id = sale.business_id
    where sale.business_id = p_business_id
      and sale.status = 'completed'
      and sale.created_at >= v_start
      and sale.created_at < v_end
      and (p_location_id is null or sale.location_id = p_location_id)
  ),
  returned as (
    select
      sale.id as order_id,
      sale.customer_id,
      sale.location_id,
      sale.created_by,
      line.product_id,
      line.description,
      line.quantity,
      line.line_total,
      line.quantity * line.unit_cost as cost
    from public.sale_returns as ret
    join public.orders as sale on sale.id = ret.order_id and sale.business_id = ret.business_id
    join public.sale_return_lines as line on line.return_id = ret.id and line.business_id = ret.business_id
    where ret.business_id = p_business_id
      and ret.created_at >= v_start
      and ret.created_at < v_end
      and (p_location_id is null or sale.location_id = p_location_id)
  ),
  moved as (
    select * from sold
    union all
    select
      returned.order_id,
      returned.customer_id,
      returned.location_id,
      returned.created_by,
      returned.product_id,
      returned.description,
      -returned.quantity,
      -returned.line_total,
      -returned.cost
    from returned
  ),
  catalog as (
    select
      product.id,
      product.parent_id,
      product.brand_id,
      product.category_id,
      product.supplier_id,
      product.name
    from public.products as product
    where product.business_id = p_business_id
  ),
  labeled as (
    select
      moved.order_id,
      moved.quantity,
      moved.line_total,
      moved.cost,
      case p_dimension
        when 'product' then coalesce(catalog.parent_id, catalog.id)::text
        when 'brand' then coalesce(catalog.brand_id::text, 'unassigned')
        when 'category' then coalesce(catalog.category_id::text, 'unassigned')
        when 'supplier' then coalesce(catalog.supplier_id::text, 'unassigned')
        when 'customer' then coalesce(moved.customer_id::text, 'walk-in')
        when 'location' then coalesce(moved.location_id::text, 'unassigned')
        when 'staff' then coalesce(moved.created_by::text, 'unassigned')
      end as group_id,
      case p_dimension
        when 'product' then coalesce(parent.name, catalog.name, moved.description, 'Product')
        when 'brand' then coalesce(brand.name, 'Unassigned')
        when 'category' then coalesce(category.name, 'Unassigned')
        when 'supplier' then coalesce(supplier.name, 'Unassigned')
        when 'customer' then coalesce(customer.name, 'Walk-in')
        when 'location' then coalesce(place.name, 'Unassigned')
        when 'staff' then coalesce(nullif(profile.display_name, ''), 'Staff')
      end as group_name
    from moved
    left join catalog on catalog.id = moved.product_id
    left join public.products as parent
      on parent.id = catalog.parent_id and parent.business_id = p_business_id
    left join public.brands as brand
      on brand.id = catalog.brand_id and brand.business_id = p_business_id
    left join public.categories as category
      on category.id = catalog.category_id and category.business_id = p_business_id
    left join public.suppliers as supplier
      on supplier.id = catalog.supplier_id and supplier.business_id = p_business_id
    left join public.customers as customer
      on customer.id = moved.customer_id and customer.business_id = p_business_id
    left join public.locations as place
      on place.id = moved.location_id and place.business_id = p_business_id
    left join public.profiles as profile
      on profile.id = moved.created_by
  ),
  leaf as (
    select
      labeled.group_id as id,
      labeled.group_name as name,
      sum(labeled.quantity) as quantity,
      sum(labeled.line_total) as sales,
      sum(labeled.cost) as cost,
      count(distinct labeled.order_id)::bigint as tickets
    from labeled
    group by labeled.group_id, labeled.group_name
  ),
  rolled as (
    select leaf.id, leaf.name, leaf.quantity, leaf.sales, leaf.cost, leaf.tickets
    from leaf
    union all
    select
      parent.id::text,
      parent.name,
      leaf.quantity,
      leaf.sales,
      leaf.cost,
      leaf.tickets
    from leaf
    join public.categories as child
      on p_dimension = 'category'
     and child.business_id = p_business_id
     and child.id::text = leaf.id
    join public.categories as parent
      on parent.id = child.parent_id
     and parent.business_id = p_business_id
  )
  select
    rolled.id,
    rolled.name,
    round(sum(rolled.quantity), 3),
    round(sum(rolled.sales), 2),
    round(sum(rolled.cost), 2),
    round(sum(rolled.sales) - sum(rolled.cost), 2),
    case when sum(rolled.sales) = 0 then 0 else round(((sum(rolled.sales) - sum(rolled.cost)) / sum(rolled.sales)) * 100, 1) end,
    case
      when p_dimension = 'category' then max(rolled.tickets)
      else sum(rolled.tickets)::bigint
    end
  from rolled
  group by rolled.id, rolled.name
  order by 4 desc, 2;
end;
$$;

create or replace function public.analytics_hourly(
  p_business_id uuid,
  p_from date,
  p_to date,
  p_location_id uuid default null
)
returns table (
  hour integer,
  sales numeric,
  tickets bigint
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_zone text;
  v_start timestamptz;
  v_end timestamptz;
begin
  v_zone := private.analytics_zone(p_business_id);
  select bounds.start_at, bounds.end_at into v_start, v_end
  from private.analytics_bounds(v_zone, p_from, p_to) as bounds;

  return query
  with hours as (
    select generate_series(0, 23) as hour
  ),
  sales as (
    select
      extract(hour from sale.created_at at time zone v_zone)::integer as hour,
      sum(sale.total) as sales,
      count(*)::bigint as tickets
    from public.orders as sale
    where sale.business_id = p_business_id
      and sale.status = 'completed'
      and sale.created_at >= v_start
      and sale.created_at < v_end
      and (p_location_id is null or sale.location_id = p_location_id)
    group by 1
  )
  select
    hours.hour,
    round(coalesce(sales.sales, 0), 2),
    coalesce(sales.tickets, 0)
  from hours
  left join sales on sales.hour = hours.hour
  order by hours.hour;
end;
$$;

create or replace function public.analytics_heatmap(
  p_business_id uuid,
  p_from date,
  p_to date,
  p_location_id uuid default null
)
returns table (
  weekday integer,
  hour integer,
  sales numeric,
  tickets bigint
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_zone text;
  v_start timestamptz;
  v_end timestamptz;
begin
  v_zone := private.analytics_zone(p_business_id);
  select bounds.start_at, bounds.end_at into v_start, v_end
  from private.analytics_bounds(v_zone, p_from, p_to) as bounds;

  return query
  with grid as (
    select day.weekday, hour.hour
    from generate_series(1, 7) as day(weekday)
    cross join generate_series(0, 23) as hour(hour)
  ),
  sales as (
    select
      extract(isodow from sale.created_at at time zone v_zone)::integer as weekday,
      extract(hour from sale.created_at at time zone v_zone)::integer as hour,
      sum(sale.total) as sales,
      count(*)::bigint as tickets
    from public.orders as sale
    where sale.business_id = p_business_id
      and sale.status = 'completed'
      and sale.created_at >= v_start
      and sale.created_at < v_end
      and (p_location_id is null or sale.location_id = p_location_id)
    group by 1, 2
  )
  select
    grid.weekday,
    grid.hour,
    round(coalesce(sales.sales, 0), 2),
    coalesce(sales.tickets, 0)
  from grid
  left join sales on sales.weekday = grid.weekday and sales.hour = grid.hour
  order by grid.weekday, grid.hour;
end;
$$;

create or replace function public.analytics_inventory(
  p_business_id uuid,
  p_from date,
  p_to date,
  p_location_id uuid default null
)
returns table (
  id text,
  name text,
  sku text,
  quantity numeric,
  value numeric,
  reorder_level numeric,
  sold numeric,
  sell_through numeric,
  low_stock boolean,
  sitting boolean
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_zone text;
  v_start timestamptz;
  v_end timestamptz;
begin
  v_zone := private.analytics_zone(p_business_id);
  select bounds.start_at, bounds.end_at into v_start, v_end
  from private.analytics_bounds(v_zone, p_from, p_to) as bounds;

  return query
  with places as (
    select place.id
    from public.locations as place
    where place.business_id = p_business_id
      and (
        p_location_id is null
        or place.id = p_location_id
        or place.parent_store_id = p_location_id
        or place.id = (
          select store.stock_warehouse_id
          from public.locations as store
          where store.id = p_location_id and store.business_id = p_business_id
        )
      )
  ),
  stock as (
    select
      coalesce(product.parent_id, product.id) as product_id,
      sum(balance.quantity) as quantity
    from public.inventory_balances as balance
    join public.products as product
      on product.id = balance.product_id
     and product.business_id = balance.business_id
    where balance.business_id = p_business_id
      and balance.location_id in (select places.id from places)
    group by 1
  ),
  sold as (
    select
      coalesce(product.parent_id, product.id) as product_id,
      sum(line.quantity) as sold
    from public.orders as sale
    join public.order_lines as line on line.order_id = sale.id and line.business_id = sale.business_id
    join public.products as product on product.id = line.product_id and product.business_id = sale.business_id
    where sale.business_id = p_business_id
      and sale.status = 'completed'
      and sale.created_at >= v_start
      and sale.created_at < v_end
      and (p_location_id is null or sale.location_id = p_location_id)
    group by 1
  )
  select
    product.id::text,
    product.name,
    product.sku,
    round(coalesce(stock.quantity, 0), 3),
    round(coalesce(stock.quantity, 0) * product.cost, 2),
    product.reorder_level,
    round(coalesce(sold.sold, 0), 3),
    case
      when coalesce(sold.sold, 0) + greatest(coalesce(stock.quantity, 0), 0) = 0 then 0
      else round((coalesce(sold.sold, 0) / (coalesce(sold.sold, 0) + greatest(coalesce(stock.quantity, 0), 0))) * 100, 1)
    end,
    product.track_inventory and coalesce(stock.quantity, 0) <= product.reorder_level,
    coalesce(stock.quantity, 0) > 0 and coalesce(sold.sold, 0) = 0
  from public.products as product
  left join stock on stock.product_id = product.id
  left join sold on sold.product_id = coalesce(product.parent_id, product.id)
  where product.business_id = p_business_id
    and product.parent_id is null
    and product.status <> 'archived'
  order by 5 desc, 2;
end;
$$;

create or replace function public.analytics_staff(
  p_business_id uuid,
  p_from date,
  p_to date,
  p_location_id uuid default null
)
returns table (
  id text,
  name text,
  sales numeric,
  tickets bigint,
  voids bigint,
  avg_ticket numeric,
  sessions bigint,
  cash_variance numeric
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_zone text;
  v_start timestamptz;
  v_end timestamptz;
begin
  v_zone := private.analytics_zone(p_business_id);
  select bounds.start_at, bounds.end_at into v_start, v_end
  from private.analytics_bounds(v_zone, p_from, p_to) as bounds;

  return query
  with sales as (
    select
      sale.created_by as staff_id,
      sum(sale.total) as sales,
      count(*)::bigint as tickets
    from public.orders as sale
    where sale.business_id = p_business_id
      and sale.status = 'completed'
      and sale.created_at >= v_start
      and sale.created_at < v_end
      and (p_location_id is null or sale.location_id = p_location_id)
    group by sale.created_by
  ),
  voids as (
    select
      sale.created_by as staff_id,
      count(*)::bigint as voids
    from public.orders as sale
    where sale.business_id = p_business_id
      and sale.status = 'void'
      and sale.created_at >= v_start
      and sale.created_at < v_end
      and (p_location_id is null or sale.location_id = p_location_id)
    group by sale.created_by
  ),
  sessions as (
    select
      session.opened_by as staff_id,
      count(*)::bigint as sessions,
      coalesce(sum(session.cash_difference), 0) as cash_variance
    from public.register_sessions as session
    join public.registers as register on register.id = session.register_id and register.business_id = session.business_id
    where session.business_id = p_business_id
      and session.opened_at >= v_start
      and session.opened_at < v_end
      and (p_location_id is null or register.location_id = p_location_id)
    group by session.opened_by
  ),
  people as (
    select sales.staff_id from sales
    union
    select voids.staff_id from voids
    union
    select sessions.staff_id from sessions
  )
  select
    coalesce(people.staff_id::text, 'unassigned'),
    coalesce(nullif(profile.display_name, ''), 'Staff'),
    round(coalesce(sales.sales, 0), 2),
    coalesce(sales.tickets, 0),
    coalesce(voids.voids, 0),
    case when coalesce(sales.tickets, 0) = 0 then 0 else round(sales.sales / sales.tickets, 2) end,
    coalesce(sessions.sessions, 0),
    round(coalesce(sessions.cash_variance, 0), 2)
  from people
  left join sales on sales.staff_id is not distinct from people.staff_id
  left join voids on voids.staff_id is not distinct from people.staff_id
  left join sessions on sessions.staff_id is not distinct from people.staff_id
  left join public.profiles as profile on profile.id = people.staff_id
  order by 3 desc, 2;
end;
$$;

create or replace function public.analytics_customers(
  p_business_id uuid,
  p_from date,
  p_to date,
  p_location_id uuid default null
)
returns table (
  named_customers bigint,
  walk_in_tickets bigint,
  new_customers bigint,
  returning_customers bigint,
  avg_ticket numeric
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_zone text;
  v_start timestamptz;
  v_end timestamptz;
begin
  v_zone := private.analytics_zone(p_business_id);
  select bounds.start_at, bounds.end_at into v_start, v_end
  from private.analytics_bounds(v_zone, p_from, p_to) as bounds;

  return query
  with sales as (
    select sale.customer_id, sale.total, sale.created_at
    from public.orders as sale
    where sale.business_id = p_business_id
      and sale.status = 'completed'
      and sale.created_at >= v_start
      and sale.created_at < v_end
      and (p_location_id is null or sale.location_id = p_location_id)
  ),
  named as (
    select distinct sales.customer_id
    from sales
    where sales.customer_id is not null
  ),
  first_sale as (
    select sale.customer_id, min(sale.created_at) as first_at
    from public.orders as sale
    where sale.business_id = p_business_id
      and sale.status = 'completed'
      and sale.customer_id in (select named.customer_id from named)
    group by sale.customer_id
  )
  select
    (select count(*)::bigint from named),
    (select count(*)::bigint from sales where sales.customer_id is null),
    (select count(*)::bigint from first_sale where first_sale.first_at >= v_start),
    (select count(*)::bigint from first_sale where first_sale.first_at < v_start),
    case when (select count(*) from sales) = 0 then 0 else round((select sum(sales.total) from sales) / (select count(*) from sales), 2) end;
end;
$$;

revoke all on function public.analytics_summary(uuid, date, date, uuid) from public, anon;
revoke all on function public.analytics_daily(uuid, date, date, uuid) from public, anon;
revoke all on function public.analytics_ranked(uuid, date, date, text, uuid) from public, anon;
revoke all on function public.analytics_hourly(uuid, date, date, uuid) from public, anon;
revoke all on function public.analytics_heatmap(uuid, date, date, uuid) from public, anon;
revoke all on function public.analytics_inventory(uuid, date, date, uuid) from public, anon;
revoke all on function public.analytics_staff(uuid, date, date, uuid) from public, anon;
revoke all on function public.analytics_customers(uuid, date, date, uuid) from public, anon;

grant execute on function public.analytics_summary(uuid, date, date, uuid) to authenticated;
grant execute on function public.analytics_daily(uuid, date, date, uuid) to authenticated;
grant execute on function public.analytics_ranked(uuid, date, date, text, uuid) to authenticated;
grant execute on function public.analytics_hourly(uuid, date, date, uuid) to authenticated;
grant execute on function public.analytics_heatmap(uuid, date, date, uuid) to authenticated;
grant execute on function public.analytics_inventory(uuid, date, date, uuid) to authenticated;
grant execute on function public.analytics_staff(uuid, date, date, uuid) to authenticated;
grant execute on function public.analytics_customers(uuid, date, date, uuid) to authenticated;
