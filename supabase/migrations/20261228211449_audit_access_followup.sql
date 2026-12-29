-- Close leftover directory, name, revoke, and storage-wipe gaps from the uniqueness fix.

create or replace function private.unique_name_key(p_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(lower(regexp_replace(coalesce(p_name, ''), '[^a-zA-Z0-9]+', '', 'g')), '');
$$;

revoke all on function private.unique_name_key(text) from public, anon, authenticated;

do $$
begin
  if exists (
    select 1
    from public.companies
    group by private.unique_name_key(name)
    having count(*) > 1 or bool_or(private.unique_name_key(name) is null)
  ) then
    raise exception 'Company names collide after punctuation is ignored';
  end if;
  if exists (
    select 1
    from public.businesses
    group by private.unique_name_key(name)
    having count(*) > 1 or bool_or(private.unique_name_key(name) is null)
  ) then
    raise exception 'Business names collide after punctuation is ignored';
  end if;
end;
$$;

drop index if exists public.companies_name_key;
drop index if exists public.businesses_name_key;

create unique index companies_name_key
  on public.companies (private.unique_name_key(name));

create unique index businesses_name_key
  on public.businesses (private.unique_name_key(name));

create or replace function private.normalize_company_identity()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.name := btrim(regexp_replace(new.name, '\s+', ' ', 'g'));
  if private.unique_name_key(new.name) is null then
    raise exception 'Enter a company name with letters or numbers';
  end if;
  if new.registration_number is not null then
    new.registration_number := nullif(btrim(new.registration_number), '');
  end if;
  return new;
end;
$$;

create or replace function private.normalize_business_name()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.name := btrim(regexp_replace(new.name, '\s+', ' ', 'g'));
  if private.unique_name_key(new.name) is null then
    raise exception 'Enter a business name with letters or numbers';
  end if;
  return new;
end;
$$;

alter table public.business_members
  add column if not exists access_source text not null default 'desk';

alter table public.business_members
  drop constraint if exists business_members_access_source_check;

alter table public.business_members
  add constraint business_members_access_source_check
  check (access_source in ('owner', 'assignment', 'desk'));

update public.business_members
set access_source = 'owner'
where role_key = 'owner'
  and access_source is distinct from 'owner';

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

  insert into public.business_members (business_id, user_id, role_id, role_key, status, access_source)
  values (new.id, new.owner_id, owner_role, 'owner', 'active', 'owner');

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
    'accounting',
    'reporting',
    'analytics'
  ]::text[])
  from public.capabilities as capability;

  return new;
end;
$$;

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

  insert into public.business_members (business_id, user_id, role_id, role_key, status, access_source)
  values (p_business_id, p_user_id, v_role, 'staff', 'active', 'assignment')
  on conflict (business_id, user_id) do update
    set status = 'active'
    where public.business_members.role_key <> 'owner';
end;
$$;

create or replace function private.revoke_assignment_membership(p_business_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_company_owner uuid;
begin
  if p_business_id is null or p_user_id is null then
    return;
  end if;

  select business.owner_id, company.owner_id
  into v_owner, v_company_owner
  from public.businesses as business
  join public.companies as company on company.id = business.company_id
  where business.id = p_business_id;

  if v_owner is null or p_user_id = v_owner or p_user_id = v_company_owner then
    return;
  end if;

  delete from public.business_members as member
  where member.business_id = p_business_id
    and member.user_id = p_user_id
    and member.role_key <> 'owner'
    and member.access_source = 'assignment';
end;
$$;

revoke all on function private.revoke_assignment_membership(uuid, uuid) from public, anon, authenticated;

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
      perform private.revoke_assignment_membership(v_business, v_user);
    end if;
  end loop;
end;
$$;

create or replace function private.drop_directory_login_if_unused()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company uuid;
  v_owner uuid;
  v_user uuid;
  v_business uuid;
begin
  if tg_op = 'UPDATE' and new.status = 'active' then
    return new;
  end if;

  v_user := old.user_id;
  v_business := old.business_id;

  select business.company_id, company.owner_id
  into v_company, v_owner
  from public.businesses as business
  join public.companies as company on company.id = business.company_id
  where business.id = v_business;

  if v_company is null or v_user = v_owner then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if exists (
    select 1
    from public.business_members as member
    join public.businesses as business on business.id = member.business_id
    where business.company_id = v_company
      and member.user_id = v_user
      and member.status = 'active'
  ) then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  update public.company_employees as employee
  set user_id = null,
      username = null
  where employee.company_id = v_company
    and employee.user_id = v_user;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists business_members_drop_directory_login on public.business_members;
create trigger business_members_drop_directory_login
  after delete or update of status
  on public.business_members
  for each row
  execute function private.drop_directory_login_if_unused();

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

  select role.id into v_role
  from public.roles as role
  where role.business_id = p_business_id
    and role.key = 'staff';

  insert into public.business_members (business_id, user_id, role_id, role_key, status, access_source)
  values (p_business_id, v_user, v_role, 'staff', 'active', 'desk')
  on conflict (business_id, user_id) do update
    set status = 'active',
        access_source = case
          when public.business_members.access_source = 'owner' then public.business_members.access_source
          else 'desk'
        end
    where public.business_members.role_key <> 'owner';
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

  update public.company_employees as employee
  set user_id = ranked.user_id,
      email = coalesce(employee.email, ranked.email),
      job_title = coalesce(nullif(btrim(employee.job_title), ''), ranked.job_title)
  from (
    select distinct on (member.user_id)
      member.user_id,
      nullif(btrim(profile.email), '') as email,
      case member.role_key
        when 'admin' then 'Admin'
        when 'manager' then 'Manager'
        else 'Staff'
      end as job_title
    from public.business_members as member
    join public.businesses as business on business.id = member.business_id
    join public.profiles as profile on profile.id = member.user_id
    where business.company_id = p_company_id
      and member.status = 'active'
      and member.user_id is distinct from v_owner
    order by member.user_id, case member.role_key
      when 'admin' then 1
      when 'manager' then 2
      else 3
    end
  ) as ranked
  where employee.company_id = p_company_id
    and employee.user_id is null
    and ranked.email is not null
    and lower(btrim(employee.email)) = lower(ranked.email);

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
      and (
        employee.user_id = ranked.user_id
        or (
          employee.email is not null
          and profile.email is not null
          and lower(btrim(employee.email)) = lower(btrim(profile.email))
        )
      )
  );
end;
$$;

drop policy if exists insert_business_member on public.business_members;
create policy insert_business_member on public.business_members
  for insert to authenticated
  with check (
    (
      private.owns_business_company(business_id)
      or (select private.is_platform_operator())
    )
    and user_id is distinct from (select auth.uid())
    and role_key <> 'owner'
    and access_source = 'desk'
  );

create table if not exists public.business_storage_wipes (
  wiped_business_id uuid primary key,
  requested_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists business_storage_wipes_requested_by_idx
  on public.business_storage_wipes (requested_by);

alter table public.business_storage_wipes enable row level security;

drop policy if exists select_business_storage_wipe on public.business_storage_wipes;
create policy select_business_storage_wipe on public.business_storage_wipes
  for select to authenticated
  using (
    requested_by = (select auth.uid())
    or (select private.is_platform_operator())
  );

drop policy if exists delete_business_storage_wipe on public.business_storage_wipes;
create policy delete_business_storage_wipe on public.business_storage_wipes
  for delete to authenticated
  using (
    requested_by = (select auth.uid())
    or (select private.is_platform_operator())
  );

revoke all on table public.business_storage_wipes from public, anon, authenticated;
grant select, delete on table public.business_storage_wipes to authenticated;

create or replace function private.can_wipe_business_files(target_business uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select target_business is not null
    and exists (
      select 1
      from public.business_storage_wipes as wipe
      where wipe.wiped_business_id = target_business
        and (
          wipe.requested_by = (select auth.uid())
          or (select private.is_platform_operator())
        )
    );
$$;

revoke all on function private.can_wipe_business_files(uuid) from public, anon;
grant execute on function private.can_wipe_business_files(uuid) to authenticated;

create or replace function private.queue_business_storage_wipe(p_business_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_requester uuid := (select auth.uid());
begin
  if p_business_ids is null or cardinality(p_business_ids) = 0 then
    return;
  end if;

  insert into public.business_storage_wipes (wiped_business_id, requested_by)
  select business.id, coalesce(v_requester, business.owner_id)
  from public.businesses as business
  where business.id = any (p_business_ids)
  on conflict (wiped_business_id) do update
    set requested_by = excluded.requested_by,
        created_at = now();
end;
$$;

revoke all on function private.queue_business_storage_wipe(uuid[]) from public, anon, authenticated;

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

  perform private.queue_business_storage_wipe(p_business_ids);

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

drop policy if exists product_images_select on storage.objects;
drop policy if exists product_images_delete on storage.objects;
drop policy if exists expense_receipts_select on storage.objects;
drop policy if exists expense_receipts_delete on storage.objects;

create policy product_images_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'product-images'
    and (
      private.can_read_business_files(private.storage_business_id(name))
      or private.can_wipe_business_files(private.storage_business_id(name))
    )
  );

create policy product_images_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'product-images'
    and (
      private.can_delete_business_files(private.storage_business_id(name))
      or private.can_wipe_business_files(private.storage_business_id(name))
    )
  );

create policy expense_receipts_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'expense-receipts'
    and (
      private.can_read_business_files(private.storage_business_id(name))
      or private.can_wipe_business_files(private.storage_business_id(name))
    )
  );

create policy expense_receipts_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'expense-receipts'
    and (
      private.can_delete_business_files(private.storage_business_id(name))
      or private.can_wipe_business_files(private.storage_business_id(name))
    )
  );

delete from public.company_employees as employee
using public.companies as company
where employee.company_id = company.id
  and lower(btrim(company.name)) = 'dream pvt ltd'
  and company.owner_id = (
    select profile.id
    from public.profiles as profile
    where lower(profile.email) = 'kiyaanibrahim01@gmail.com'
  )
  and lower(employee.email) in ('rayaan@comeraos.com', 'thaaibhassan@gmail.com');
