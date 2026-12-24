-- Daily payment collections for the analytics Payments page.

create or replace function public.analytics_payment_daily(
  p_business_id uuid,
  p_from date,
  p_to date,
  p_location_id uuid default null
)
returns table (
  day date,
  collected numeric,
  refunded numeric,
  net numeric,
  payments bigint
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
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
  tenders as (
    select
      (pay.created_at at time zone v_zone)::date as day,
      sum(case when pay.status = 'succeeded' then pay.amount else 0 end) as collected,
      sum(case when pay.status = 'refunded' then pay.amount else 0 end) as refunded,
      count(*) filter (where pay.status = 'succeeded')::bigint as payments
    from public.payments as pay
    left join public.orders as sale on sale.id = pay.order_id and sale.business_id = pay.business_id
    where pay.business_id = p_business_id
      and pay.status in ('succeeded', 'refunded')
      and pay.created_at >= v_start
      and pay.created_at < v_end
      and (p_location_id is null or sale.location_id = p_location_id)
    group by 1
  )
  select
    days.day,
    round(coalesce(tenders.collected, 0), 2),
    round(coalesce(tenders.refunded, 0), 2),
    round(coalesce(tenders.collected, 0) - coalesce(tenders.refunded, 0), 2),
    coalesce(tenders.payments, 0)
  from days
  left join tenders on tenders.day = days.day
  order by days.day;
end;
$$;

revoke all on function public.analytics_payment_daily(uuid, date, date, uuid) from public, anon;
grant execute on function public.analytics_payment_daily(uuid, date, date, uuid) to authenticated;
