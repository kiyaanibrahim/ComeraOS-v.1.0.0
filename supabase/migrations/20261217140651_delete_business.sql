-- Delete one business without removing the organization that owns it.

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

create or replace function private.wipe_organization(p_organization_id uuid)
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
  where organization_id = p_organization_id;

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
      and column_name.attname <> 'organization_id'
      and exists (
        select 1
        from pg_catalog.pg_attribute as organization_column
        where organization_column.attrelid = child.oid
          and organization_column.attname = 'organization_id'
          and not organization_column.attisdropped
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
      'update public.%I set %I = null where organization_id = $1',
      v_record.table_name,
      v_record.column_name
    ) using p_organization_id;
  end loop;

  perform private.wipe_businesses(v_business_ids);

  delete from public.organizations
  where id = p_organization_id;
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
  v_organization_owner uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in before deleting a business';
  end if;

  select business.owner_id, organization.owner_id
  into v_owner, v_organization_owner
  from public.businesses as business
  join public.organizations as organization on organization.id = business.organization_id
  where business.id = p_business_id;

  if v_owner is null then
    raise exception 'Business not found';
  end if;

  if (select auth.uid()) is distinct from v_owner
     and (select auth.uid()) is distinct from v_organization_owner
     and not private.is_platform_operator() then
    raise exception 'Only the owner can delete this business';
  end if;

  perform private.wipe_businesses(array[p_business_id]);
end;
$$;

revoke all on function public.delete_business(uuid) from public, anon;
grant execute on function public.delete_business(uuid) to authenticated;
