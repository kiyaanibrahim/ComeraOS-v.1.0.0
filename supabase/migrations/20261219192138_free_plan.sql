insert into public.plans (code, name, price, interval, active)
values ('free', 'Free', 0, 'month', true)
on conflict (code) do nothing;

insert into public.plan_capabilities (plan_id, capability_key)
select plan.id, capability.key
from public.plans as plan
cross join public.capabilities as capability
where plan.code = 'free'
  and capability.key in ('pos', 'orders', 'products', 'catalog')
on conflict do nothing;
