insert into public.plans (code, name, price, interval, active)
values
  ('core', 'Starter', 0, 'month', true),
  ('cosmos', 'Owner', 0, 'month', true)
on conflict (code) do nothing;

alter table public.organizations
  add column if not exists plan_id uuid references public.plans (id) on delete restrict;

create index if not exists organizations_plan_id_idx on public.organizations (plan_id);

update public.organizations as organization
set plan_id = coalesce(
  (
    select subscription.plan_id
    from public.businesses as business
    join public.subscriptions as subscription on subscription.business_id = business.id
    where business.organization_id = organization.id
    order by subscription.created_at desc
    limit 1
  ),
  (select plan.id from public.plans as plan where plan.code = 'colony')
)
where organization.plan_id is null;

alter table public.organizations
  alter column plan_id set not null;
