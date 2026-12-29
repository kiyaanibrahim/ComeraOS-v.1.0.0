-- Add-on capabilities stay off until a business connects them.

insert into public.capabilities (key, name, description, module)
values ('online', 'Online orders', 'Orders placed outside the register', 'sell')
on conflict (key) do update
set name = excluded.name, description = excluded.description, module = excluded.module;

insert into public.plan_capabilities (plan_id, capability_key)
select plan.id, 'online'
from public.plans as plan
on conflict do nothing;

insert into public.business_capabilities (business_id, capability_key, enabled)
select business.id, 'online', false
from public.businesses as business
on conflict (business_id, capability_key) do nothing;

update public.business_capabilities
set enabled = false
where capability_key in (
  'online',
  'orders',
  'quotations',
  'payments',
  'procurement',
  'shipments',
  'purchasing',
  'expenses',
  'capital',
  'accounting'
);

create or replace function private.bootstrap_business()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_role uuid;
begin
  insert into public.business_settings (business_id) values (new.id);

  insert into public.roles (business_id, key, name, is_system) values
    (new.id, 'owner', 'Owner', true),
    (new.id, 'admin', 'Admin', true),
    (new.id, 'manager', 'Manager', true),
    (new.id, 'staff', 'Staff', true);

  select id into owner_role
  from public.roles
  where business_id = new.id and key = 'owner';

  insert into public.role_permissions (role_id, permission_key)
  select role.id, permission.key
  from public.roles as role
  join public.permissions as permission on true
  where role.business_id = new.id
    and (
      (role.key in ('owner', 'admin') and permission.key not like 'platform.%')
      or (
        role.key = 'manager'
        and permission.key not like 'platform.%'
        and permission.key <> 'business.staff'
      )
      or (role.key = 'staff' and permission.module in ('sell', 'inventory'))
    );

  insert into public.business_members (business_id, user_id, role_id, role_key, status)
  values (new.id, new.owner_id, owner_role, 'owner', 'active');

  perform private.seed_finance_accounts(new.id);

  insert into public.business_capabilities (business_id, capability_key, enabled)
  select new.id, capability.key, capability.key <> all (array[
    'online',
    'orders',
    'quotations',
    'payments',
    'procurement',
    'shipments',
    'purchasing',
    'expenses',
    'capital',
    'accounting'
  ]::text[])
  from public.capabilities as capability;

  return new;
end;
$$;
