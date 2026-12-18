-- The owner can delete an organization and the businesses that operate under it.
-- Restricting foreign keys stay in place. This function clears the tenant first.

create or replace function private.wipe_organization(p_organization_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_ids uuid[];
  v_pass integer := 0;
  v_progress boolean;
  v_deleted integer;
  v_found boolean;
  v_record record;
begin
  select coalesce(array_agg(id), '{}'::uuid[])
  into v_business_ids
  from public.businesses
  where organization_id = p_organization_id;

  for v_record in
    select child.relname as table_name,
           column_name.attname as column_name,
           exists (
             select 1
             from pg_catalog.pg_attribute as business_column
             where business_column.attrelid = child.oid
               and business_column.attname = 'business_id'
               and not business_column.attisdropped
           ) as scoped_to_business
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
      and column_name.attname not in ('business_id', 'organization_id')
  loop
    if v_record.scoped_to_business then
      execute format(
        'update public.%I set %I = null where business_id = any ($1)',
        v_record.table_name,
        v_record.column_name
      ) using v_business_ids;
    else
      execute format(
        'update public.%I set %I = null where organization_id = $1',
        v_record.table_name,
        v_record.column_name
      ) using p_organization_id;
    end if;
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
        ) using v_business_ids;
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
    ) into v_found using v_business_ids;
    if v_found then
      raise exception 'Could not delete % because other records still point at it', v_record.table_name;
    end if;
  end loop;

  delete from public.businesses
  where organization_id = p_organization_id;

  delete from public.organizations
  where id = p_organization_id;
end;
$$;

revoke all on function private.wipe_organization(uuid) from public, anon, authenticated;

create or replace function public.delete_organization(p_organization_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in before deleting an organization';
  end if;

  select owner_id
  into v_owner
  from public.organizations
  where id = p_organization_id;

  if v_owner is null then
    raise exception 'Organization not found';
  end if;

  if v_owner is distinct from (select auth.uid())
     and not private.is_platform_operator() then
    raise exception 'Only the owner can delete this organization';
  end if;

  perform private.wipe_organization(p_organization_id);
end;
$$;

revoke all on function public.delete_organization(uuid) from public, anon;
grant execute on function public.delete_organization(uuid) to authenticated;
