-- Company and business names are unique. Revoked staff lose portfolio access.

-- Composite ON DELETE SET NULL keys include business_id, so wipe must clear those
-- columns first. Otherwise deleting a brand or supplier nulls products.business_id.
create or replace function private.wipe_businesses(p_business_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pass integer := 0;
  v_progress boolean;
  v_deleted integer;
  v_found boolean;
  v_record record;
begin
  if p_business_ids is null or cardinality(p_business_ids) = 0 then
    return;
  end if;

  update public.products
  set brand_id = null,
      supplier_id = null
  where business_id = any (p_business_ids);

  update public.expenses
  set loan_id = null,
      schedule_id = null
  where business_id = any (p_business_ids);

  update public.expense_schedules
  set loan_id = null
  where business_id = any (p_business_ids);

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
      and column_name.attname <> 'business_id'
      and exists (
        select 1
        from pg_catalog.pg_attribute as business_column
        where business_column.attrelid = child.oid
          and business_column.attname = 'business_id'
          and not business_column.attisdropped
      )
  loop
    execute format(
      'update public.%I set %I = null where business_id = any ($1)',
      v_record.table_name,
      v_record.column_name
    ) using p_business_ids;
  end loop;

  loop
    v_pass := v_pass + 1;
    v_progress := false;
    for v_record in
      select child.relname as table_name
      from pg_catalog.pg_class as child
      join pg_catalog.pg_namespace as namespace on namespace.oid = child.relnamespace
      where namespace.nspname = 'public'
        and child.relkind = 'r'
        and child.relname <> 'businesses'
        and exists (
          select 1
          from pg_catalog.pg_attribute as business_column
          where business_column.attrelid = child.oid
            and business_column.attname = 'business_id'
            and not business_column.attisdropped
        )
      order by child.relname
    loop
      begin
        execute format(
          'delete from public.%I where business_id = any ($1)',
          v_record.table_name
        ) using p_business_ids;
        get diagnostics v_deleted = row_count;
        if v_deleted > 0 then
          v_progress := true;
        end if;
      exception
        when foreign_key_violation then
          null;
      end;
    end loop;
    exit when not v_progress or v_pass >= 40;
  end loop;

  for v_record in
    select child.relname as table_name
    from pg_catalog.pg_class as child
    join pg_catalog.pg_namespace as namespace on namespace.oid = child.relnamespace
    where namespace.nspname = 'public'
      and child.relkind = 'r'
      and child.relname <> 'businesses'
      and exists (
        select 1
        from pg_catalog.pg_attribute as business_column
        where business_column.attrelid = child.oid
          and business_column.attname = 'business_id'
          and not business_column.attisdropped
      )
    order by child.relname
  loop
    execute format(
      'select exists (select 1 from public.%I where business_id = any ($1))',
      v_record.table_name
    ) into v_found using p_business_ids;
    if v_found then
      raise exception 'Could not delete % because other records still point at it', v_record.table_name;
    end if;
  end loop;

  delete from public.businesses
  where id = any (p_business_ids);
end;
$$;

revoke all on function private.wipe_businesses(uuid[]) from public, anon, authenticated;

-- Remove leftover copies and shared access before unique indexes are added.
do $$
declare
  v_owner uuid;
  v_clone_owner uuid;
  v_company uuid;
  v_business uuid;
  v_rayaan uuid;
  v_thaaib uuid;
begin
  select profile.id into v_owner
  from public.profiles as profile
  where lower(profile.email) = 'kiyaanibrahim01@gmail.com';

  select profile.id into v_clone_owner
  from public.profiles as profile
  where lower(profile.email) = 'ibbe@comeraos.com';

  select profile.id into v_rayaan
  from public.profiles as profile
  where lower(profile.email) = 'rayaan@comeraos.com';

  select profile.id into v_thaaib
  from public.profiles as profile
  where lower(profile.email) = 'thaaibhassan@gmail.com';

  if v_owner is not null then
    for v_company in
      select company.id
      from public.companies as company
      where company.owner_id = v_owner
        and lower(btrim(company.name)) = 'dreams pvt ltd'
    loop
      perform private.wipe_company(v_company);
    end loop;
  end if;

  if v_clone_owner is not null then
    for v_company in
      select company.id
      from public.companies as company
      where company.owner_id = v_clone_owner
        and lower(btrim(company.name)) = 'dream pvt ltd'
    loop
      perform private.wipe_company(v_company);
    end loop;
  end if;

  if v_owner is not null then
    select business.id into v_business
    from public.businesses as business
    join public.companies as company on company.id = business.company_id
    where company.owner_id = v_owner
      and lower(btrim(company.name)) = 'dream pvt ltd'
      and lower(btrim(business.name)) = 'dreams mobile';

    if v_business is not null then
      delete from public.business_members as member
      where member.business_id = v_business
        and member.user_id in (v_rayaan, v_thaaib)
        and member.role_key <> 'owner';
    end if;

    update public.company_employees as employee
    set user_id = null,
        username = null
    where employee.user_id in (v_rayaan, v_thaaib)
      and employee.company_id in (
        select company.id
        from public.companies as company
        where company.owner_id = v_owner
      );
  end if;
end;
$$;

insert into public.business_members (business_id, user_id, role_id, role_key, status)
select business.id, business.owner_id, role.id, 'owner', 'active'
from public.businesses as business
join public.roles as role
  on role.business_id = business.id
 and role.key = 'owner'
where not exists (
  select 1
  from public.business_members as member
  where member.business_id = business.id
    and member.user_id = business.owner_id
);

update public.business_members as member
set role_key = 'owner',
    role_id = role.id,
    status = 'active'
from public.businesses as business
join public.roles as role
  on role.business_id = business.id
 and role.key = 'owner'
where member.business_id = business.id
  and member.user_id = business.owner_id
  and (member.role_key is distinct from 'owner' or member.status is distinct from 'active');

create unique index companies_name_key
  on public.companies (lower(btrim(name)));

create unique index businesses_name_key
  on public.businesses (lower(btrim(name)));

create unique index companies_registration_number_key
  on public.companies (lower(btrim(registration_number)))
  where registration_number is not null;

create or replace function private.normalize_company_identity()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.name := btrim(new.name);
  if new.registration_number is not null then
    new.registration_number := nullif(btrim(new.registration_number), '');
  end if;
  return new;
end;
$$;

revoke all on function private.normalize_company_identity() from public, anon, authenticated;

drop trigger if exists companies_normalize_identity on public.companies;
create trigger companies_normalize_identity
  before insert or update of name, registration_number
  on public.companies
  for each row
  execute function private.normalize_company_identity();

create or replace function private.normalize_business_name()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.name := btrim(new.name);
  return new;
end;
$$;

revoke all on function private.normalize_business_name() from public, anon, authenticated;

drop trigger if exists businesses_normalize_name on public.businesses;
create trigger businesses_normalize_name
  before insert or update of name
  on public.businesses
  for each row
  execute function private.normalize_business_name();

create or replace function private.can_read_business(target_business uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.businesses as business
    join public.companies as company on company.id = business.company_id
    where business.id = target_business
      and (
        business.owner_id = (select auth.uid())
        or company.owner_id = (select auth.uid())
        or private.is_business_member(business.id)
        or (select private.is_platform_operator())
      )
  );
$$;

revoke all on function private.can_read_business(uuid) from public, anon;
grant execute on function private.can_read_business(uuid) to authenticated;

create or replace function private.grant_business_membership(p_business_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role uuid;
  v_owner uuid;
begin
  if p_business_id is null or p_user_id is null then
    return;
  end if;

  select business.owner_id into v_owner
  from public.businesses as business
  where business.id = p_business_id;

  if v_owner is null or v_owner = p_user_id then
    return;
  end if;

  select role.id into v_role
  from public.roles as role
  where role.business_id = p_business_id
    and role.key = 'staff';

  insert into public.business_members (business_id, user_id, role_id, role_key, status)
  values (p_business_id, p_user_id, v_role, 'staff', 'active')
  on conflict (business_id, user_id) do update
    set status = 'active'
    where public.business_members.role_key <> 'owner';
end;
$$;

revoke all on function private.grant_business_membership(uuid, uuid) from public, anon, authenticated;

create or replace function private.revoke_business_membership(p_business_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_company uuid;
  v_company_owner uuid;
begin
  if p_business_id is null or p_user_id is null then
    return;
  end if;

  select business.owner_id, business.company_id, company.owner_id
  into v_owner, v_company, v_company_owner
  from public.businesses as business
  join public.companies as company on company.id = business.company_id
  where business.id = p_business_id;

  if v_owner is null or p_user_id = v_owner or p_user_id = v_company_owner then
    return;
  end if;

  delete from public.business_members as member
  where member.business_id = p_business_id
    and member.user_id = p_user_id
    and member.role_key <> 'owner';
end;
$$;

revoke all on function private.revoke_business_membership(uuid, uuid) from public, anon, authenticated;

create or replace function private.employee_has_business_login(p_employee_id uuid, p_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.company_employees as employee
    join public.businesses as business on business.id = p_business_id
    where employee.id = p_employee_id
      and employee.company_id = business.company_id
      and employee.user_id is not null
      and (
        exists (
          select 1
          from public.employee_company_assignments as assignment
          where assignment.employee_id = employee.id
            and assignment.company_id = employee.company_id
        )
        or exists (
          select 1
          from public.employee_business_assignments as assignment
          where assignment.employee_id = employee.id
            and assignment.business_id = business.id
        )
        or exists (
          select 1
          from public.employee_register_assignments as assignment
          join public.registers as register on register.id = assignment.register_id
          where assignment.employee_id = employee.id
            and register.business_id = business.id
        )
      )
  );
$$;

revoke all on function private.employee_has_business_login(uuid, uuid) from public, anon, authenticated;

create or replace function private.sync_employee_login(p_employee_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_company uuid;
  v_business uuid;
begin
  select employee.user_id, employee.company_id
  into v_user, v_company
  from public.company_employees as employee
  where employee.id = p_employee_id;

  if v_company is null then
    return;
  end if;

  for v_business in
    select business.id
    from public.businesses as business
    where business.company_id = v_company
  loop
    if v_user is not null and private.employee_has_business_login(p_employee_id, v_business) then
      perform private.grant_business_membership(v_business, v_user);
    elsif v_user is not null then
      perform private.revoke_business_membership(v_business, v_user);
    end if;
  end loop;
end;
$$;

revoke all on function private.sync_employee_login(uuid) from public, anon, authenticated;

create or replace function private.drop_directory_login_if_unused()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company uuid;
  v_owner uuid;
begin
  select business.company_id, company.owner_id
  into v_company, v_owner
  from public.businesses as business
  join public.companies as company on company.id = business.company_id
  where business.id = old.business_id;

  if v_company is null or old.user_id = v_owner then
    return old;
  end if;

  if exists (
    select 1
    from public.business_members as member
    join public.businesses as business on business.id = member.business_id
    where business.company_id = v_company
      and member.user_id = old.user_id
      and member.status = 'active'
  ) then
    return old;
  end if;

  update public.company_employees as employee
  set user_id = null,
      username = null
  where employee.company_id = v_company
    and employee.user_id = old.user_id;

  return old;
end;
$$;

revoke all on function private.drop_directory_login_if_unused() from public, anon, authenticated;

drop trigger if exists business_members_drop_directory_login on public.business_members;
create trigger business_members_drop_directory_login
  after delete on public.business_members
  for each row
  execute function private.drop_directory_login_if_unused();

create or replace function private.company_employees_revoke_login()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business uuid;
begin
  if tg_op = 'DELETE' then
    if old.user_id is not null then
      for v_business in
        select business.id
        from public.businesses as business
        where business.company_id = old.company_id
      loop
        perform private.revoke_business_membership(v_business, old.user_id);
      end loop;
    end if;
    return old;
  end if;

  if old.user_id is not null and new.user_id is distinct from old.user_id then
    for v_business in
      select business.id
      from public.businesses as business
      where business.company_id = old.company_id
    loop
      perform private.revoke_business_membership(v_business, old.user_id);
    end loop;
  end if;

  if new.user_id is not null then
    perform private.sync_employee_login(new.id);
  end if;

  return new;
end;
$$;

revoke all on function private.company_employees_revoke_login() from public, anon, authenticated;

drop trigger if exists company_employees_revoke_login on public.company_employees;
create trigger company_employees_revoke_login
  after delete or update of user_id
  on public.company_employees
  for each row
  execute function private.company_employees_revoke_login();

create or replace function private.assignment_sync_login()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_employee uuid;
begin
  v_employee := coalesce(new.employee_id, old.employee_id);
  perform private.sync_employee_login(v_employee);
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function private.assignment_sync_login() from public, anon, authenticated;

drop trigger if exists employee_company_assignments_sync_login on public.employee_company_assignments;
create trigger employee_company_assignments_sync_login
  after insert or delete on public.employee_company_assignments
  for each row
  execute function private.assignment_sync_login();

drop trigger if exists employee_business_assignments_sync_login on public.employee_business_assignments;
create trigger employee_business_assignments_sync_login
  after insert or delete on public.employee_business_assignments
  for each row
  execute function private.assignment_sync_login();

drop trigger if exists employee_register_assignments_sync_login on public.employee_register_assignments;
create trigger employee_register_assignments_sync_login
  after insert or delete on public.employee_register_assignments
  for each row
  execute function private.assignment_sync_login();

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

  perform private.grant_business_membership(p_business_id, v_user);
end;
$$;

create or replace function public.revoke_staff_membership(p_employee_id uuid, p_business_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_company uuid;
  v_business_company uuid;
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
    raise exception 'Only the owner can revoke business access';
  end if;
  if v_user is null then
    return;
  end if;

  perform private.revoke_business_membership(p_business_id, v_user);
end;
$$;

revoke all on function public.ensure_staff_membership(uuid, uuid) from public, anon;
revoke all on function public.revoke_staff_membership(uuid, uuid) from public, anon;
grant execute on function public.ensure_staff_membership(uuid, uuid) to authenticated;
grant execute on function public.revoke_staff_membership(uuid, uuid) to authenticated;

drop policy if exists select_business on public.locations;
create policy select_business on public.locations
  for select to authenticated
  using (
    private.can_read_business(business_id)
  );

drop policy if exists insert_business_member on public.business_members;
create policy insert_business_member on public.business_members
  for insert to authenticated
  with check (
    (
      private.is_business_admin(business_id)
      or (select private.is_platform_operator())
    )
    and user_id is distinct from (select auth.uid())
    and role_key <> 'owner'
  );

drop policy if exists update_business_member on public.business_members;
create policy update_business_member on public.business_members
  for update to authenticated
  using (
    (
      private.is_business_admin(business_id)
      or (select private.is_platform_operator())
    )
    and role_key <> 'owner'
  )
  with check (
    (
      private.is_business_admin(business_id)
      or (select private.is_platform_operator())
    )
    and role_key <> 'owner'
  );

drop policy if exists delete_business_member on public.business_members;
create policy delete_business_member on public.business_members
  for delete to authenticated
  using (
    (
      private.is_business_admin(business_id)
      or (select private.is_platform_operator())
    )
    and role_key <> 'owner'
  );
