-- Rename the tenant record from organization to company.
-- Independent businesses stay personal rows in companies.

alter table public.organizations rename to companies;
alter table public.organization_industries rename to company_industries;
alter table public.organization_employees rename to company_employees;
alter table public.employee_organization_assignments rename to employee_company_assignments;

alter table public.businesses rename column organization_id to company_id;
alter table public.departments rename column organization_id to company_id;
alter table public.company_industries rename column organization_id to company_id;
alter table public.company_employees rename column organization_id to company_id;
alter table public.employee_company_assignments rename column organization_id to company_id;

alter table public.companies rename constraint organizations_pkey to companies_pkey;
alter table public.companies rename constraint organizations_owner_id_fkey to companies_owner_id_fkey;
alter table public.companies rename constraint organizations_plan_id_fkey to companies_plan_id_fkey;
alter table public.companies rename constraint organizations_entity_type_known to companies_entity_type_known;
alter table public.companies rename constraint organizations_kind_known to companies_kind_known;
alter table public.companies rename constraint organizations_name_not_blank to companies_name_not_blank;
alter table public.companies rename constraint organizations_registration_number_length to companies_registration_number_length;
alter table public.companies rename constraint organizations_registry_status_length to companies_registry_status_length;

alter table public.company_industries rename constraint organization_industries_pkey to company_industries_pkey;
alter table public.company_industries rename constraint organization_industries_organization_id_fkey to company_industries_company_id_fkey;
alter table public.company_industries rename constraint organization_industries_id_organization_id_key to company_industries_id_company_id_key;
alter table public.company_industries rename constraint organization_industries_name_not_blank to company_industries_name_not_blank;

alter table public.company_employees rename constraint organization_employees_pkey to company_employees_pkey;
alter table public.company_employees rename constraint organization_employees_organization_id_fkey to company_employees_company_id_fkey;
alter table public.company_employees rename constraint organization_employees_department_id_fkey to company_employees_department_id_fkey;
alter table public.company_employees rename constraint organization_employees_user_id_fkey to company_employees_user_id_fkey;
alter table public.company_employees rename constraint organization_employees_id_organization_id_key to company_employees_id_company_id_key;
alter table public.company_employees rename constraint organization_employees_reports_to_id_organization_id_fkey to company_employees_reports_to_id_company_id_fkey;
alter table public.company_employees rename constraint organization_employees_name_not_blank to company_employees_name_not_blank;
alter table public.company_employees rename constraint organization_employees_not_self to company_employees_not_self;
alter table public.company_employees rename constraint organization_employees_username_shape to company_employees_username_shape;

alter table public.employee_company_assignments rename constraint employee_organization_assignments_pkey to employee_company_assignments_pkey;
alter table public.employee_company_assignments rename constraint employee_organization_assignments_employee_id_fkey to employee_company_assignments_employee_id_fkey;
alter table public.employee_company_assignments rename constraint employee_organization_assignments_organization_id_fkey to employee_company_assignments_company_id_fkey;

alter table public.businesses rename constraint businesses_organization_id_fkey to businesses_company_id_fkey;
alter table public.businesses rename constraint businesses_industry_id_organization_id_fkey to businesses_industry_id_company_id_fkey;
alter table public.businesses rename constraint businesses_id_organization_id_key to businesses_id_company_id_key;
alter table public.departments rename constraint departments_organization_id_fkey to departments_company_id_fkey;

alter index public.organizations_owner_id_idx rename to companies_owner_id_idx;
alter index public.organizations_plan_id_idx rename to companies_plan_id_idx;
alter index public.organization_industries_organization_id_idx rename to company_industries_company_id_idx;
alter index public.organization_industries_name_key rename to company_industries_name_key;
alter index public.organization_employees_organization_id_idx rename to company_employees_company_id_idx;
alter index public.organization_employees_department_id_idx rename to company_employees_department_id_idx;
alter index public.organization_employees_reports_to_id_idx rename to company_employees_reports_to_id_idx;
alter index public.organization_employees_user_id_key rename to company_employees_user_id_key;
alter index public.organization_employees_username_key rename to company_employees_username_key;
alter index public.employee_organization_assignments_organization_id_idx rename to employee_company_assignments_company_id_idx;
alter index public.businesses_organization_id_idx rename to businesses_company_id_idx;
alter index public.departments_organization_id_idx rename to departments_company_id_idx;
alter index public.departments_organization_name_key rename to departments_company_name_key;

alter trigger organizations_set_updated_at on public.companies rename to companies_set_updated_at;
alter trigger organizations_seed_departments on public.companies rename to companies_seed_departments;
alter trigger rename_organization_legal_names on public.companies rename to rename_company_legal_names;
alter trigger organization_industries_set_updated_at on public.company_industries rename to company_industries_set_updated_at;
alter trigger organization_employees_set_updated_at on public.company_employees rename to company_employees_set_updated_at;
alter trigger employee_organization_assignments_check on public.employee_company_assignments rename to employee_company_assignments_check;
alter trigger sync_organization_legal_name on public.businesses rename to sync_company_legal_name;

create or replace function private.owns_company(target_company uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.companies as company
    where company.id = target_company
      and company.owner_id = (select auth.uid())
  );
$$;

create or replace function private.can_read_company(target_company uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.owns_company(target_company)
    or (select private.is_platform_operator())
    or exists (
      select 1
      from public.businesses as business
      where business.company_id = target_company
        and private.is_business_member(business.id)
    );
$$;

revoke all on function private.owns_company(uuid) from public, anon;
revoke all on function private.can_read_company(uuid) from public, anon;
grant execute on function private.owns_company(uuid) to authenticated;
grant execute on function private.can_read_company(uuid) to authenticated;

create or replace function private.seed_departments()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  insert into public.departments (company_id, name, sort_order)
  values
    (new.id, 'Admin', 1),
    (new.id, 'HR', 2),
    (new.id, 'Accounting', 3),
    (new.id, 'Sales', 4),
    (new.id, 'Cashiers', 5);
  return new;
end;
$$;

create or replace function private.sync_company_legal_name()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.business_settings as settings
  set legal_name = company.name
  from public.companies as company
  where settings.business_id = new.id
    and company.id = new.company_id;
  return new;
end;
$$;

create or replace function private.rename_company_legal_names()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.name is distinct from old.name then
    update public.business_settings as settings
    set legal_name = new.name
    from public.businesses as business
    where business.company_id = new.id
      and settings.business_id = business.id;
  end if;
  return new;
end;
$$;

create or replace function private.employee_company_assignments_check()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_company uuid;
begin
  select employee.company_id
  into v_company
  from public.company_employees as employee
  where employee.id = new.employee_id;

  if v_company is null then
    raise exception 'Choose a person in this company';
  end if;
  if v_company is distinct from new.company_id then
    raise exception 'That person is outside this company';
  end if;

  return new;
end;
$$;

create or replace function private.employee_business_assignments_check()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_company uuid;
  v_business_company uuid;
begin
  select employee.company_id
  into v_company
  from public.company_employees as employee
  where employee.id = new.employee_id;

  select business.company_id
  into v_business_company
  from public.businesses as business
  where business.id = new.business_id;

  if v_company is null or v_business_company is null then
    raise exception 'Choose a person and a business';
  end if;
  if v_business_company is distinct from v_company then
    raise exception 'That business is outside this company';
  end if;

  return new;
end;
$$;

create or replace function private.employee_register_assignments_check()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_company uuid;
  v_business_company uuid;
begin
  select employee.company_id
  into v_company
  from public.company_employees as employee
  where employee.id = new.employee_id;

  select business.company_id
  into v_business_company
  from public.registers as register
  join public.businesses as business on business.id = register.business_id
  where register.id = new.register_id;

  if v_company is null or v_business_company is null then
    raise exception 'Choose a person and a register';
  end if;
  if v_business_company is distinct from v_company then
    raise exception 'That register is outside this company';
  end if;

  return new;
end;
$$;

create or replace function private.employee_store_assignments_check()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_company uuid;
  v_kind text;
  v_business_company uuid;
begin
  select employee.company_id
  into v_company
  from public.company_employees as employee
  where employee.id = new.employee_id;

  select location.kind, business.company_id
  into v_kind, v_business_company
  from public.locations as location
  join public.businesses as business on business.id = location.business_id
  where location.id = new.location_id;

  if v_company is null or v_kind is null then
    raise exception 'Choose an employee and a store';
  end if;
  if v_kind not in ('store', 'site') then
    raise exception 'Staff are assigned to a store';
  end if;
  if v_business_company is distinct from v_company then
    raise exception 'That store is outside this company';
  end if;

  return new;
end;
$$;

create or replace function private.employees_check_department()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_company uuid;
begin
  if new.department_id is null then
    return new;
  end if;

  select department.company_id
  into v_company
  from public.departments as department
  where department.id = new.department_id;

  if v_company is null or v_company is distinct from new.company_id then
    raise exception 'Department is not in this company';
  end if;

  return new;
end;
$$;

create or replace function private.employees_check_reports_to()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  current_id uuid;
  depth int := 0;
begin
  if new.reports_to_id is null then
    return new;
  end if;

  current_id := new.reports_to_id;
  while current_id is not null loop
    if current_id = new.id then
      raise exception 'Reporting line cannot loop';
    end if;
    depth := depth + 1;
    if depth > 50 then
      raise exception 'Reporting line is too deep';
    end if;
    select employee.reports_to_id
    into current_id
    from public.company_employees as employee
    where employee.id = current_id
      and employee.company_id = new.company_id;
  end loop;

  return new;
end;
$$;

create or replace function private.wipe_company(p_company_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_ids uuid[];
  v_record record;
begin
  select coalesce(array_agg(id), '{}'::uuid[])
  into v_business_ids
  from public.businesses
  where company_id = p_company_id;

  for v_record in
    select child.relname as table_name,
           column_name.attname as column_name
    from pg_catalog.pg_constraint as constraint_row
    join pg_catalog.pg_class as child on child.oid = constraint_row.conrelid
    join pg_catalog.pg_namespace as namespace on namespace.oid = child.relnamespace
    join lateral pg_catalog.unnest(constraint_row.conkey) as key(attnum) on true
    join pg_catalog.pg_attribute as column_name
      on column_name.attrelid = child.oid
     and column_name.attnum = key.attnum
    where constraint_row.contype = 'f'
      and namespace.nspname = 'public'
      and constraint_row.conrelid = constraint_row.confrelid
      and constraint_row.confdeltype in ('a', 'r')
      and not column_name.attnotnull
      and column_name.attname <> 'company_id'
      and exists (
        select 1
        from pg_catalog.pg_attribute as company_column
        where company_column.attrelid = child.oid
          and company_column.attname = 'company_id'
          and not company_column.attisdropped
      )
      and not exists (
        select 1
        from pg_catalog.pg_attribute as business_column
        where business_column.attrelid = child.oid
          and business_column.attname = 'business_id'
          and not business_column.attisdropped
      )
  loop
    execute format(
      'update public.%I set %I = null where company_id = $1',
      v_record.table_name,
      v_record.column_name
    ) using p_company_id;
  end loop;

  perform private.wipe_businesses(v_business_ids);

  delete from public.companies
  where id = p_company_id;
end;
$$;

create or replace function public.delete_company(p_company_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in before deleting';
  end if;

  select owner_id
  into v_owner
  from public.companies
  where id = p_company_id;

  if v_owner is null then
    raise exception 'Not found';
  end if;

  if v_owner is distinct from (select auth.uid())
     and not private.is_platform_operator() then
    raise exception 'Only the owner can delete this';
  end if;

  perform private.wipe_company(p_company_id);
end;
$$;

create or replace function public.sync_company_directory(p_company_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
begin
  if not (private.owns_company(p_company_id) or (select private.is_platform_operator())) then
    raise exception 'Only the owner can update the staff directory';
  end if;

  select company.owner_id
  into v_owner
  from public.companies as company
  where company.id = p_company_id;

  insert into public.company_employees (company_id, display_name, email, job_title, user_id)
  select
    p_company_id,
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
    where business.company_id = p_company_id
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
    from public.company_employees as employee
    where employee.company_id = p_company_id
      and employee.user_id = ranked.user_id
  );
end;
$$;

create or replace function public.delete_business(p_business_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_company_owner uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in before deleting a business';
  end if;

  select business.owner_id, company.owner_id
  into v_owner, v_company_owner
  from public.businesses as business
  join public.companies as company on company.id = business.company_id
  where business.id = p_business_id;

  if v_owner is null then
    raise exception 'Business not found';
  end if;

  if (select auth.uid()) is distinct from v_owner
     and (select auth.uid()) is distinct from v_company_owner
     and not private.is_platform_operator() then
    raise exception 'Only the owner can delete this business';
  end if;

  perform private.wipe_businesses(array[p_business_id]);
end;
$$;

create or replace function public.can_manage_staff_credentials(p_employee_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_company uuid;
  v_manager uuid;
  v_depth int := 0;
begin
  if v_user is null then
    return false;
  end if;

  select employee.company_id, employee.reports_to_id
  into v_company, v_manager
  from public.company_employees as employee
  where employee.id = p_employee_id;

  if v_company is null then
    return false;
  end if;
  if private.owns_company(v_company) or (select private.is_platform_operator()) then
    return true;
  end if;

  while v_manager is not null loop
    if exists (
      select 1
      from public.company_employees as manager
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
    from public.company_employees as employee
    where employee.id = v_manager;
  end loop;

  return false;
end;
$$;

create or replace function public.ensure_staff_membership(p_employee_id uuid, p_business_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_company uuid;
  v_business_company uuid;
  v_role uuid;
begin
  select employee.user_id, employee.company_id
  into v_user, v_company
  from public.company_employees as employee
  where employee.id = p_employee_id;

  select business.company_id
  into v_business_company
  from public.businesses as business
  where business.id = p_business_id;

  if v_company is null or v_business_company is null or v_company is distinct from v_business_company then
    raise exception 'That business is outside this company';
  end if;
  if not (private.owns_company(v_company) or (select private.is_platform_operator())) then
    raise exception 'Only the owner can grant business access';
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

drop function if exists public.manageable_staff(uuid);

create function public.manageable_staff(p_company_id uuid)
returns table(id uuid, display_name text, job_title text, username text, user_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select employee.id, employee.display_name, employee.job_title, employee.username, employee.user_id
  from public.company_employees as employee
  where employee.company_id = p_company_id
    and public.can_manage_staff_credentials(employee.id)
    and lower(btrim(coalesce(employee.job_title, ''))) in ('cashier', 'manager');
$$;

revoke all on function public.delete_company(uuid) from public, anon;
revoke all on function public.sync_company_directory(uuid) from public, anon;
revoke all on function public.manageable_staff(uuid) from public, anon;
grant execute on function public.delete_company(uuid) to authenticated;
grant execute on function public.sync_company_directory(uuid) to authenticated;
grant execute on function public.manageable_staff(uuid) to authenticated;

drop trigger sync_company_legal_name on public.businesses;
create trigger sync_company_legal_name
  after insert on public.businesses
  for each row execute function private.sync_company_legal_name();

drop trigger rename_company_legal_names on public.companies;
create trigger rename_company_legal_names
  after update on public.companies
  for each row execute function private.rename_company_legal_names();

drop trigger employee_company_assignments_check on public.employee_company_assignments;
create trigger employee_company_assignments_check
  before insert or update on public.employee_company_assignments
  for each row execute function private.employee_company_assignments_check();

drop policy insert_business on public.businesses;
create policy insert_business on public.businesses
  for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and private.owns_company(company_id)
    and (
      portfolio_id is null
      or private.is_portfolio_member(portfolio_id)
    )
  );

drop policy if exists select_company on public.companies;
drop policy if exists insert_company on public.companies;
drop policy if exists delete_company on public.companies;
drop policy if exists select_organization on public.companies;
drop policy if exists insert_organization on public.companies;
drop policy if exists delete_organization on public.companies;

create policy select_company on public.companies
  for select to authenticated
  using (
    owner_id = (select auth.uid())
    or private.can_read_company(id)
  );

create policy insert_company on public.companies
  for insert to authenticated
  with check (owner_id = (select auth.uid()));

create policy delete_company on public.companies
  for delete to authenticated
  using (
    owner_id = (select auth.uid())
    or (select private.is_platform_operator())
  );

drop policy select_department on public.departments;
drop policy insert_department on public.departments;
drop policy update_department on public.departments;
drop policy delete_department on public.departments;

create policy select_department on public.departments
  for select to authenticated
  using (private.can_read_company(company_id));

create policy insert_department on public.departments
  for insert to authenticated
  with check (
    private.owns_company(company_id)
    or (select private.is_platform_operator())
  );

create policy update_department on public.departments
  for update to authenticated
  using (
    private.owns_company(company_id)
    or (select private.is_platform_operator())
  )
  with check (
    private.owns_company(company_id)
    or (select private.is_platform_operator())
  );

create policy delete_department on public.departments
  for delete to authenticated
  using (
    private.owns_company(company_id)
    or (select private.is_platform_operator())
  );

drop policy select_organization_industry on public.company_industries;
drop policy insert_organization_industry on public.company_industries;
drop policy update_organization_industry on public.company_industries;
drop policy delete_organization_industry on public.company_industries;

create policy select_company_industry on public.company_industries
  for select to authenticated
  using (private.can_read_company(company_id));

create policy insert_company_industry on public.company_industries
  for insert to authenticated
  with check (
    private.owns_company(company_id)
    or (select private.is_platform_operator())
  );

create policy update_company_industry on public.company_industries
  for update to authenticated
  using (
    private.owns_company(company_id)
    or (select private.is_platform_operator())
  )
  with check (
    private.owns_company(company_id)
    or (select private.is_platform_operator())
  );

create policy delete_company_industry on public.company_industries
  for delete to authenticated
  using (
    private.owns_company(company_id)
    or (select private.is_platform_operator())
  );

drop policy select_organization_employee on public.company_employees;
drop policy insert_organization_employee on public.company_employees;
drop policy update_organization_employee on public.company_employees;
drop policy delete_organization_employee on public.company_employees;

create policy select_company_employee on public.company_employees
  for select to authenticated
  using (private.can_read_company(company_id));

create policy insert_company_employee on public.company_employees
  for insert to authenticated
  with check (
    private.owns_company(company_id)
    or (select private.is_platform_operator())
  );

create policy update_company_employee on public.company_employees
  for update to authenticated
  using (
    private.owns_company(company_id)
    or (select private.is_platform_operator())
  )
  with check (
    private.owns_company(company_id)
    or (select private.is_platform_operator())
  );

create policy delete_company_employee on public.company_employees
  for delete to authenticated
  using (
    private.owns_company(company_id)
    or (select private.is_platform_operator())
  );

drop policy select_employee_organization_assignment on public.employee_company_assignments;
drop policy insert_employee_organization_assignment on public.employee_company_assignments;
drop policy delete_employee_organization_assignment on public.employee_company_assignments;

create policy select_employee_company_assignment on public.employee_company_assignments
  for select to authenticated
  using (private.can_read_company(company_id));

create policy insert_employee_company_assignment on public.employee_company_assignments
  for insert to authenticated
  with check (
    private.owns_company(company_id)
    or (select private.is_platform_operator())
  );

create policy delete_employee_company_assignment on public.employee_company_assignments
  for delete to authenticated
  using (
    private.owns_company(company_id)
    or (select private.is_platform_operator())
  );

drop policy select_employee_business_assignment on public.employee_business_assignments;
drop policy insert_employee_business_assignment on public.employee_business_assignments;
drop policy delete_employee_business_assignment on public.employee_business_assignments;

create policy select_employee_business_assignment on public.employee_business_assignments
  for select to authenticated
  using (
    exists (
      select 1
      from public.businesses as business
      where business.id = employee_business_assignments.business_id
        and private.can_read_company(business.company_id)
    )
  );

create policy insert_employee_business_assignment on public.employee_business_assignments
  for insert to authenticated
  with check (
    exists (
      select 1
      from public.businesses as business
      where business.id = employee_business_assignments.business_id
        and (
          private.owns_company(business.company_id)
          or (select private.is_platform_operator())
        )
    )
  );

create policy delete_employee_business_assignment on public.employee_business_assignments
  for delete to authenticated
  using (
    exists (
      select 1
      from public.businesses as business
      where business.id = employee_business_assignments.business_id
        and (
          private.owns_company(business.company_id)
          or (select private.is_platform_operator())
        )
    )
  );

drop policy select_employee_store_assignment on public.employee_store_assignments;
drop policy insert_employee_store_assignment on public.employee_store_assignments;
drop policy delete_employee_store_assignment on public.employee_store_assignments;

create policy select_employee_store_assignment on public.employee_store_assignments
  for select to authenticated
  using (
    exists (
      select 1
      from public.company_employees as employee
      where employee.id = employee_store_assignments.employee_id
        and private.can_read_company(employee.company_id)
    )
  );

create policy insert_employee_store_assignment on public.employee_store_assignments
  for insert to authenticated
  with check (
    exists (
      select 1
      from public.company_employees as employee
      where employee.id = employee_store_assignments.employee_id
        and (
          private.owns_company(employee.company_id)
          or (select private.is_platform_operator())
        )
    )
  );

create policy delete_employee_store_assignment on public.employee_store_assignments
  for delete to authenticated
  using (
    exists (
      select 1
      from public.company_employees as employee
      where employee.id = employee_store_assignments.employee_id
        and (
          private.owns_company(employee.company_id)
          or (select private.is_platform_operator())
        )
    )
  );

drop policy select_employee_register_assignment on public.employee_register_assignments;
drop policy insert_employee_register_assignment on public.employee_register_assignments;
drop policy delete_employee_register_assignment on public.employee_register_assignments;

create policy select_employee_register_assignment on public.employee_register_assignments
  for select to authenticated
  using (
    exists (
      select 1
      from public.company_employees as employee
      where employee.id = employee_register_assignments.employee_id
        and private.can_read_company(employee.company_id)
    )
  );

create policy insert_employee_register_assignment on public.employee_register_assignments
  for insert to authenticated
  with check (
    exists (
      select 1
      from public.company_employees as employee
      where employee.id = employee_register_assignments.employee_id
        and (
          private.owns_company(employee.company_id)
          or (select private.is_platform_operator())
        )
    )
  );

create policy delete_employee_register_assignment on public.employee_register_assignments
  for delete to authenticated
  using (
    exists (
      select 1
      from public.company_employees as employee
      where employee.id = employee_register_assignments.employee_id
        and (
          private.owns_company(employee.company_id)
          or (select private.is_platform_operator())
        )
    )
  );

drop function if exists public.delete_organization(uuid);
drop function if exists public.sync_organization_directory(uuid);
drop function if exists private.wipe_organization(uuid);
drop function if exists private.can_read_organization(uuid);
drop function if exists private.owns_organization(uuid);
drop function if exists private.employee_organization_assignments_check();
drop function if exists private.sync_organization_legal_name();
drop function if exists private.rename_organization_legal_names();

notify pgrst, 'reload schema';
