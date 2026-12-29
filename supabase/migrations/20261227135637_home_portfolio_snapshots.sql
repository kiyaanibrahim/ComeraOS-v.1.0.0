-- Read-only dashboard aggregates. SECURITY INVOKER so row level security still applies.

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
  v_drafts bigint;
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
        where hours.day = v_today and hours.hour = hour
      ), 0)
      from generate_series(0, 23) as hour
    ),
    array(
      select coalesce((
        select hours.revenue from hours
        where hours.day = v_yesterday and hours.hour = hour
      ), 0)
      from generate_series(0, 23) as hour
    ),
    array(
      select coalesce((
        select hours.revenue from hours
        where hours.day = v_weekday and hours.hour = hour
      ), 0)
      from generate_series(0, 23) as hour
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
        and shipment.stage is distinct from 'draft_order'
        and shipment.stage not in ('arrived', 'customs', 'cleared', 'received')
    ),
    count(*) filter (where shipment.stage in ('arrived', 'customs', 'cleared', 'received')),
    count(*) filter (where shipment.stage = 'draft_order')
    into v_in_transit, v_ready, v_drafts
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
      'drafts', coalesce(v_drafts, 0)
    ),
    'floor', jsonb_build_object(
      'open', coalesce(v_open, 0),
      'closed', coalesce(v_closed, 0),
      'locations', coalesce(v_floor, '[]'::jsonb)
    )
  );
end;
$$;

create or replace function public.portfolio_snapshot()
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_since timestamptz := now() - interval '70 days';
  v_display_name text;
  v_companies jsonb;
  v_places jsonb;
  v_members jsonb;
  v_register_ids jsonb;
  v_register_opened jsonb;
  v_sales jsonb;
  v_returns jsonb;
begin
  select profile.display_name
    into v_display_name
  from public.profiles as profile
  where profile.id = (select auth.uid());

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', company.id,
    'name', company.name,
    'kind', company.kind,
    'owner_id', company.owner_id,
    'plan', coalesce(plan.name, ''),
    'businesses', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', business.id,
        'name', business.name,
        'slug', business.slug,
        'industry_id', business.industry_id,
        'timezone', coalesce(nullif(business.timezone, ''), 'UTC')
      ) order by business.name)
      from public.businesses as business
      where business.company_id = company.id
    ), '[]'::jsonb)
  ) order by company.name), '[]'::jsonb)
    into v_companies
  from public.companies as company
  left join public.plans as plan on plan.id = company.plan_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', location.id,
    'business_id', location.business_id,
    'name', location.name,
    'kind', location.kind,
    'is_active', location.is_active
  ) order by location.name), '[]'::jsonb)
    into v_places
  from public.locations as location
  where location.business_id in (select business.id from public.businesses as business);

  select coalesce(jsonb_agg(jsonb_build_object(
    'user_id', member.user_id,
    'business_id', member.business_id
  )), '[]'::jsonb)
    into v_members
  from public.business_members as member
  where member.business_id in (select business.id from public.businesses as business);

  select coalesce(jsonb_agg(distinct register.business_id), '[]'::jsonb)
    into v_register_ids
  from public.registers as register
  where register.business_id in (select business.id from public.businesses as business);

  select coalesce(jsonb_object_agg(opened.location_id, opened.opened_at), '{}'::jsonb)
    into v_register_opened
  from (
    select register.location_id, min(session.opened_at) as opened_at
    from public.registers as register
    join public.register_sessions as session
      on session.register_id = register.id
     and session.business_id = register.business_id
     and session.status = 'open'
    where register.business_id in (select business.id from public.businesses as business)
    group by register.location_id
  ) as opened;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', sale.id,
    'business_id', sale.business_id,
    'location_id', sale.location_id,
    'register_id', sale.register_id,
    'total', sale.total,
    'created_at', sale.created_at,
    'customer_id', sale.customer_id
  ) order by sale.created_at, sale.id), '[]'::jsonb)
    into v_sales
  from public.orders as sale
  where sale.status = 'completed'
    and sale.created_at >= v_since
    and sale.business_id in (select business.id from public.businesses as business);

  select coalesce(jsonb_agg(jsonb_build_object(
    'business_id', ret.business_id,
    'order_id', ret.order_id,
    'amount', ret.amount,
    'created_at', ret.created_at
  ) order by ret.created_at, ret.id), '[]'::jsonb)
    into v_returns
  from public.sale_returns as ret
  where ret.created_at >= v_since
    and ret.business_id in (select business.id from public.businesses as business);

  return jsonb_build_object(
    'display_name', coalesce(v_display_name, ''),
    'companies', coalesce(v_companies, '[]'::jsonb),
    'places', coalesce(v_places, '[]'::jsonb),
    'members', coalesce(v_members, '[]'::jsonb),
    'register_ids', coalesce(v_register_ids, '[]'::jsonb),
    'register_opened', coalesce(v_register_opened, '{}'::jsonb),
    'sales', coalesce(v_sales, '[]'::jsonb),
    'returns', coalesce(v_returns, '[]'::jsonb)
  );
end;
$$;

revoke all on function public.home_snapshot(uuid, uuid) from public, anon;
revoke all on function public.portfolio_snapshot() from public, anon;
grant execute on function public.home_snapshot(uuid, uuid) to authenticated;
grant execute on function public.portfolio_snapshot() to authenticated;
