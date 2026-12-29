-- Staff directory people can carry a username login.
-- The organization owner, and anyone above the person on the reporting line, can set it.

alter table public.organization_employees
  add column user_id uuid references auth.users (id) on delete set null,
  add column username text;

alter table public.organization_employees
  drop constraint if exists organization_employees_username_shape;

alter table public.organization_employees
  add constraint organization_employees_username_shape
  check (username is null or username ~ '^[a-z0-9][a-z0-9._-]{1,31}$');

create unique index organization_employees_user_id_key
  on public.organization_employees (user_id)
  where user_id is not null;

create unique index organization_employees_username_key
  on public.organization_employees (lower(username))
  where username is not null;

create or replace function private.employees_lock_login()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('service_role', 'postgres', 'supabase_admin') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.user_id := null;
    new.username := null;
    return new;
  end if;
  new.user_id := old.user_id;
  new.username := old.username;
  return new;
end;
$$;

revoke all on function private.employees_lock_login() from public, anon;

create trigger employees_lock_login
  before insert or update of user_id, username
  on public.organization_employees
  for each row
  execute function private.employees_lock_login();

create or replace function public.can_manage_staff_credentials(p_employee_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_org uuid;
  v_manager uuid;
  v_depth int := 0;
begin
  if v_user is null then
    return false;
  end if;

  select employee.organization_id, employee.reports_to_id
  into v_org, v_manager
  from public.organization_employees as employee
  where employee.id = p_employee_id;

  if v_org is null then
    return false;
  end if;
  if private.owns_organization(v_org) or (select private.is_platform_operator()) then
    return true;
  end if;

  while v_manager is not null loop
    if exists (
      select 1
      from public.organization_employees as manager
      where manager.id = v_manager
        and manager.user_id = v_user
    ) then
      return true;
    end if;
    v_depth := v_depth + 1;
    if v_depth > 50 then
      return false;
    end if;
    select employee.reports_to_id
    into v_manager
    from public.organization_employees as employee
    where employee.id = v_manager;
  end loop;

  return false;
end;
$$;

revoke all on function public.can_manage_staff_credentials(uuid) from public, anon;
grant execute on function public.can_manage_staff_credentials(uuid) to authenticated;

create or replace function public.manageable_staff(p_organization_id uuid)
returns table (
  id uuid,
  display_name text,
  job_title text,
  username text,
  user_id uuid
)
language sql
stable
security definer
set search_path = ''
as $$
  select employee.id, employee.display_name, employee.job_title, employee.username, employee.user_id
  from public.organization_employees as employee
  where employee.organization_id = p_organization_id
    and public.can_manage_staff_credentials(employee.id)
    and lower(btrim(coalesce(employee.job_title, ''))) in ('cashier', 'manager');
$$;

revoke all on function public.manageable_staff(uuid) from public, anon;
grant execute on function public.manageable_staff(uuid) to authenticated;

create or replace function public.sync_organization_directory(p_organization_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
begin
  if not (private.owns_organization(p_organization_id) or (select private.is_platform_operator())) then
    raise exception 'Only the organization owner can update the staff directory';
  end if;

  select organization.owner_id
  into v_owner
  from public.organizations as organization
  where organization.id = p_organization_id;

  insert into public.organization_employees (organization_id, display_name, email, job_title, user_id)
  select
    p_organization_id,
    coalesce(nullif(btrim(profile.display_name), ''), 'Staff'),
    nullif(btrim(profile.email), ''),
    case ranked.role_key
      when 'admin' then 'Admin'
      when 'manager' then 'Manager'
      else 'Staff'
    end,
    ranked.user_id
  from (
    select distinct on (member.user_id)
      member.user_id,
      member.role_key
    from public.business_members as member
    join public.businesses as business on business.id = member.business_id
    where business.organization_id = p_organization_id
      and member.status = 'active'
      and member.user_id is distinct from v_owner
    order by member.user_id, case member.role_key
      when 'admin' then 1
      when 'manager' then 2
      else 3
    end
  ) as ranked
  join public.profiles as profile on profile.id = ranked.user_id
  where not exists (
    select 1
    from public.organization_employees as employee
    where employee.organization_id = p_organization_id
      and employee.user_id = ranked.user_id
  );
end;
$$;

revoke all on function public.sync_organization_directory(uuid) from public, anon;
grant execute on function public.sync_organization_directory(uuid) to authenticated;

create or replace function public.ensure_staff_membership(p_employee_id uuid, p_business_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_org uuid;
  v_business_org uuid;
  v_role uuid;
begin
  select employee.user_id, employee.organization_id
  into v_user, v_org
  from public.organization_employees as employee
  where employee.id = p_employee_id;

  select business.organization_id
  into v_business_org
  from public.businesses as business
  where business.id = p_business_id;

  if v_org is null or v_business_org is null or v_org is distinct from v_business_org then
    raise exception 'That business is outside this organization';
  end if;
  if not (private.owns_organization(v_org) or (select private.is_platform_operator())) then
    raise exception 'Only the organization owner can grant business access';
  end if;
  if v_user is null then
    return;
  end if;
  if exists (
    select 1
    from public.business_members as member
    where member.business_id = p_business_id
      and member.user_id = v_user
  ) then
    return;
  end if;

  select role.id
  into v_role
  from public.roles as role
  where role.business_id = p_business_id
    and role.key = 'staff';

  insert into public.business_members (business_id, user_id, role_id, role_key, status)
  values (p_business_id, v_user, v_role, 'staff', 'active');
end;
$$;

revoke all on function public.ensure_staff_membership(uuid, uuid) from public, anon;
grant execute on function public.ensure_staff_membership(uuid, uuid) to authenticated;
