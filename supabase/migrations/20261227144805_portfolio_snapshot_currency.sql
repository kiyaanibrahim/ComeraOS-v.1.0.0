-- Portfolio totals need each business currency so the desk can format MVR instead of assuming USD.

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
        'timezone', coalesce(nullif(business.timezone, ''), 'Indian/Maldives'),
        'currency', coalesce(nullif(business.currency, ''), 'MVR')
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

revoke all on function public.portfolio_snapshot() from public, anon;
grant execute on function public.portfolio_snapshot() to authenticated;
