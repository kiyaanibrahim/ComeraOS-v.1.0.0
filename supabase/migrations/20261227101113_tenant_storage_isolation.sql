-- Isolate tenant files by business folder. Buckets stay shared and private.

create or replace function private.storage_business_id(object_name text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
declare
  folder text;
begin
  folder := (storage.foldername(object_name))[1];
  if folder is null or folder !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return null;
  end if;
  return folder::uuid;
end;
$$;

create or replace function private.owns_business_company(target_business uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.businesses as business
    where business.id = target_business
      and private.owns_company(business.company_id)
  );
$$;

create or replace function private.can_read_business_files(target_business uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select target_business is not null
    and (
      private.is_business_member(target_business)
      or private.owns_business_company(target_business)
      or (select private.is_platform_operator())
    );
$$;

create or replace function private.can_delete_business_files(target_business uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select target_business is not null
    and (
      private.is_business_admin(target_business)
      or private.owns_business_company(target_business)
      or (select private.is_platform_operator())
    );
$$;

create or replace function private.assert_business_file_path(p_business_id uuid, p_path text)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_path is null or btrim(p_path) = '' or btrim(p_path) not like p_business_id::text || '/%' then
    raise exception 'File path must belong to this business';
  end if;
end;
$$;

revoke all on function private.storage_business_id(text) from public, anon;
revoke all on function private.owns_business_company(uuid) from public, anon;
revoke all on function private.can_read_business_files(uuid) from public, anon;
revoke all on function private.can_delete_business_files(uuid) from public, anon;
revoke all on function private.assert_business_file_path(uuid, text) from public, anon;
grant execute on function private.storage_business_id(text) to authenticated;
grant execute on function private.owns_business_company(uuid) to authenticated;
grant execute on function private.can_read_business_files(uuid) to authenticated;
grant execute on function private.can_delete_business_files(uuid) to authenticated;
grant execute on function private.assert_business_file_path(uuid, text) to authenticated;

update storage.buckets
set public = false
where id = 'product-images';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'expense-receipts',
  'expense-receipts',
  false,
  10485760,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists product_images_select on storage.objects;
drop policy if exists product_images_insert on storage.objects;
drop policy if exists product_images_update on storage.objects;
drop policy if exists product_images_delete on storage.objects;
drop policy if exists expense_receipts_select on storage.objects;
drop policy if exists expense_receipts_insert on storage.objects;
drop policy if exists expense_receipts_update on storage.objects;
drop policy if exists expense_receipts_delete on storage.objects;

create policy product_images_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'product-images'
    and private.can_read_business_files(private.storage_business_id(name))
  );

create policy product_images_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'product-images'
    and private.can_read_business_files(private.storage_business_id(name))
  );

create policy product_images_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'product-images'
    and private.can_read_business_files(private.storage_business_id(name))
  )
  with check (
    bucket_id = 'product-images'
    and private.can_read_business_files(private.storage_business_id(name))
  );

create policy product_images_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'product-images'
    and private.can_delete_business_files(private.storage_business_id(name))
  );

create policy expense_receipts_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'expense-receipts'
    and private.can_read_business_files(private.storage_business_id(name))
  );

create policy expense_receipts_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'expense-receipts'
    and private.can_read_business_files(private.storage_business_id(name))
  );

create policy expense_receipts_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'expense-receipts'
    and private.can_read_business_files(private.storage_business_id(name))
  )
  with check (
    bucket_id = 'expense-receipts'
    and private.can_read_business_files(private.storage_business_id(name))
  );

create policy expense_receipts_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'expense-receipts'
    and private.can_delete_business_files(private.storage_business_id(name))
  );

alter table public.product_images
  drop constraint if exists product_images_path_business_prefix;

alter table public.product_images
  add constraint product_images_path_business_prefix
  check (path like business_id::text || '/%');

alter table public.expense_files
  drop constraint if exists expense_files_path_business_prefix;

alter table public.expense_files
  add constraint expense_files_path_business_prefix
  check (file_path like business_id::text || '/%');

revoke all on table public.customer_ledger from anon;
revoke all on table public.general_ledger from anon;

create or replace function private.save_product(p_business_id uuid, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_id uuid := coalesce((p_payload->>'id')::uuid, gen_random_uuid());
  v_type text := lower(coalesce(p_payload->>'product_type', 'standard'));
  v_existing public.products%rowtype;
  v_brand_id uuid := nullif(p_payload->>'brand_id', '')::uuid;
  v_brand_name text := nullif(btrim(coalesce(p_payload->>'brand_name', '')), '');
  v_sku text := nullif(btrim(coalesce(p_payload->>'sku', '')), '');
  v_barcode text := nullif(btrim(coalesce(p_payload->>'barcode', '')), '');
  v_name text := nullif(btrim(coalesce(p_payload->>'name', '')), '');
  v_status text := coalesce(nullif(p_payload->>'status', ''), 'active');
  v_tax_mode text := coalesce(nullif(p_payload->>'tax_mode', ''), 'inherit');
  v_tax_rate numeric(6, 3) := nullif(p_payload->>'tax_rate', '')::numeric;
  v_track boolean := coalesce((p_payload->>'track_inventory')::boolean, true);
  v_option jsonb;
  v_value text;
  v_option_id uuid;
  v_value_id uuid;
  v_variant jsonb;
  v_variant_id uuid;
  v_component jsonb;
  v_image jsonb;
  v_option_map jsonb := '{}'::jsonb;
  v_value_map jsonb := '{}'::jsonb;
  v_keep_variants uuid[] := '{}';
  v_option_pos integer := 0;
  v_value_pos integer;
  v_ov jsonb;
  v_variant_name text;
  v_parts text[];
  v_key text;
  v_unit_cost numeric(14, 2);
  v_child record;
begin
  if not (private.is_business_member(p_business_id) or private.is_platform_operator()) then
    raise exception 'You are not a member of this business';
  end if;
  if v_type not in ('standard', 'variable', 'bundle') then
    raise exception 'Choose Standard, Variable, or Bundle';
  end if;
  if v_name is null then
    raise exception 'Product name is required';
  end if;
  if v_status not in ('active', 'inactive', 'archived') then
    raise exception 'Invalid product status';
  end if;
  if v_tax_mode = 'custom' then
    if v_tax_rate is null or v_tax_rate < 0 or v_tax_rate > 100 then
      raise exception 'Custom tax rate must be between 0 and 100';
    end if;
  else
    v_tax_rate := null;
  end if;
  if v_type in ('variable', 'bundle') then
    v_track := false;
  end if;
  if v_sku is null then
    v_sku := 'SKU-' || upper(substr(replace(v_id::text, '-', ''), 1, 8));
  end if;

  select product.* into v_existing
  from public.products as product
  where product.id = v_id;

  if found then
    raise exception 'A new product cannot replace an existing product';
  end if;

  if v_brand_id is null and v_brand_name is not null then
    insert into public.brands (business_id, name)
    values (p_business_id, v_brand_name)
    on conflict (business_id, name) do update set updated_at = now()
    returning id into v_brand_id;
  elsif v_brand_id is not null and not exists (
    select 1 from public.brands as brand where brand.id = v_brand_id and brand.business_id = p_business_id
  ) then
    raise exception 'Choose a brand from this business';
  end if;

  if exists (
    select 1 from public.products as product
    where product.business_id = p_business_id and product.sku = v_sku and product.id <> v_id
  ) then
    raise exception 'SKU % is already in use', v_sku;
  end if;
  if v_barcode is not null and exists (
    select 1 from public.products as product
    where product.business_id = p_business_id and product.barcode = v_barcode and product.id <> v_id
  ) then
    raise exception 'Barcode % is already in use', v_barcode;
  end if;

  insert into public.products (
    id, business_id, category_id, brand_id, sku, barcode, name, description, price, cost,
    track_inventory, status, weight_grams, supplier_sku, pack_size, is_visible, sort_order,
    product_type, parent_id, unit, tax_mode, tax_rate, variant_key
  ) values (
    v_id,
    p_business_id,
    nullif(p_payload->>'category_id', '')::uuid,
    v_brand_id,
    v_sku,
    v_barcode,
    v_name,
    nullif(btrim(coalesce(p_payload->>'description', '')), ''),
    coalesce((p_payload->>'price')::numeric, 0),
    coalesce((p_payload->>'cost')::numeric, 0),
    v_track,
    v_status,
    nullif(p_payload->>'weight_grams', '')::numeric,
    coalesce(nullif(btrim(coalesce(p_payload->>'supplier_sku', '')), ''), v_sku),
    nullif(btrim(coalesce(p_payload->>'pack_size', '')), ''),
    coalesce((p_payload->>'is_visible')::boolean, true),
    coalesce((p_payload->>'sort_order')::integer, 0),
    v_type,
    null,
    coalesce(nullif(btrim(coalesce(p_payload->>'unit', '')), ''), 'each'),
    v_tax_mode,
    v_tax_rate,
    null
  );

  delete from public.product_images as image
  where image.product_id = v_id and image.business_id = p_business_id;

  if p_payload ? 'images' and jsonb_typeof(p_payload->'images') = 'array' then
    for v_image in select element.value from jsonb_array_elements(p_payload->'images') as element(value)
    loop
      perform private.assert_business_file_path(p_business_id, v_image->>'path');
      insert into public.product_images (business_id, product_id, path, sort_order, is_primary)
      values (
        p_business_id,
        v_id,
        btrim(v_image->>'path'),
        coalesce((v_image->>'sort_order')::integer, 0),
        coalesce((v_image->>'is_primary')::boolean, false)
      );
    end loop;
  end if;

  if v_type = 'variable' then
    delete from public.product_options as option_row
    where option_row.product_id = v_id and option_row.business_id = p_business_id;

    if p_payload ? 'options' and jsonb_typeof(p_payload->'options') = 'array' then
      for v_option in select element.value from jsonb_array_elements(p_payload->'options') as element(value)
      loop
        v_option_pos := v_option_pos + 1;
        insert into public.product_options (business_id, product_id, name, position)
        values (p_business_id, v_id, nullif(btrim(v_option->>'name'), ''), v_option_pos)
        returning id into v_option_id;
        v_option_map := jsonb_set(v_option_map, array[lower(btrim(v_option->>'name'))], to_jsonb(v_option_id));
        v_value_pos := 0;
        for v_value in select btrim(element.value #>> '{}') from jsonb_array_elements(coalesce(v_option->'values', '[]'::jsonb)) as element(value)
        loop
          if v_value = '' then continue; end if;
          v_value_pos := v_value_pos + 1;
          insert into public.product_option_values (business_id, option_id, value, position)
          values (p_business_id, v_option_id, v_value, v_value_pos)
          returning id into v_value_id;
          v_value_map := jsonb_set(
            v_value_map,
            array[lower(btrim(v_option->>'name')) || '=' || lower(v_value)],
            to_jsonb(v_value_id)
          );
        end loop;
      end loop;
    end if;

    if p_payload ? 'variants' and jsonb_typeof(p_payload->'variants') = 'array' then
      for v_variant in select element.value from jsonb_array_elements(p_payload->'variants') as element(value)
      loop
        v_variant_id := coalesce(nullif(v_variant->>'id', '')::uuid, gen_random_uuid());
        v_key := nullif(btrim(coalesce(v_variant->>'variant_key', '')), '');
        v_parts := array[]::text[];
        if v_variant ? 'option_values' then
          for v_ov in
            select element.value
            from jsonb_array_elements(v_variant->'option_values') as element(value)
            order by lower(element.value->>'option')
          loop
            v_parts := v_parts || (lower(btrim(v_ov->>'option')) || ':' || lower(btrim(v_ov->>'value')));
          end loop;
        end if;
        if v_key is null then
          v_key := array_to_string(v_parts, '|');
        end if;
        if v_key is null or v_key = '' then
          raise exception 'Each variant needs option values';
        end if;
        if exists (
          select 1 from public.products as product
          where product.parent_id = v_id
            and product.business_id = p_business_id
            and product.variant_key = v_key
            and product.id <> v_variant_id
        ) then
          raise exception 'Duplicate variant combination %', v_key;
        end if;
        v_variant_name := v_name || ' — ' || replace(v_key, '|', ' / ');
        if exists (
          select 1 from public.products as product
          where product.business_id = p_business_id
            and product.sku = coalesce(nullif(btrim(coalesce(v_variant->>'sku', '')), ''), 'SKU-' || upper(substr(replace(v_variant_id::text, '-', ''), 1, 8)))
            and product.id <> v_variant_id
        ) then
          raise exception 'Variant SKU is already in use';
        end if;
        if nullif(btrim(coalesce(v_variant->>'barcode', '')), '') is not null and exists (
          select 1 from public.products as product
          where product.business_id = p_business_id
            and product.barcode = btrim(v_variant->>'barcode')
            and product.id <> v_variant_id
        ) then
          raise exception 'Variant barcode is already in use';
        end if;
        if exists (
          select 1 from public.products as product
          where product.id = v_variant_id
        ) then
          raise exception 'A new product cannot replace an existing product';
        end if;

        insert into public.products (
          id, business_id, category_id, brand_id, sku, barcode, name, description, price, cost,
          track_inventory, status, weight_grams, supplier_sku, pack_size, is_visible, sort_order,
          product_type, parent_id, unit, tax_mode, tax_rate, variant_key
        ) values (
          v_variant_id,
          p_business_id,
          nullif(p_payload->>'category_id', '')::uuid,
          v_brand_id,
          coalesce(nullif(btrim(coalesce(v_variant->>'sku', '')), ''), 'SKU-' || upper(substr(replace(v_variant_id::text, '-', ''), 1, 8))),
          nullif(btrim(coalesce(v_variant->>'barcode', '')), ''),
          coalesce(nullif(btrim(coalesce(v_variant->>'name', '')), ''), v_variant_name),
          nullif(btrim(coalesce(p_payload->>'description', '')), ''),
          coalesce((v_variant->>'price')::numeric, coalesce((p_payload->>'price')::numeric, 0)),
          coalesce((v_variant->>'cost')::numeric, coalesce((p_payload->>'cost')::numeric, 0)),
          coalesce((v_variant->>'track_inventory')::boolean, true),
          coalesce(nullif(v_variant->>'status', ''), 'active'),
          nullif(p_payload->>'weight_grams', '')::numeric,
          coalesce(nullif(btrim(coalesce(v_variant->>'supplier_sku', '')), ''), nullif(btrim(coalesce(v_variant->>'sku', '')), ''), 'SKU-' || upper(substr(replace(v_variant_id::text, '-', ''), 1, 8))),
          nullif(btrim(coalesce(p_payload->>'pack_size', '')), ''),
          coalesce((p_payload->>'is_visible')::boolean, true),
          coalesce((v_variant->>'sort_order')::integer, 0),
          'variant',
          v_id,
          coalesce(nullif(btrim(coalesce(p_payload->>'unit', '')), ''), 'each'),
          v_tax_mode,
          v_tax_rate,
          v_key
        );

        delete from public.product_variant_values as link
        where link.variant_id = v_variant_id and link.business_id = p_business_id;

        if v_variant ? 'option_values' then
          for v_ov in select element.value from jsonb_array_elements(v_variant->'option_values') as element(value)
          loop
            v_option_id := (v_option_map->>lower(btrim(v_ov->>'option')))::uuid;
            v_value_id := (v_value_map->>(lower(btrim(v_ov->>'option')) || '=' || lower(btrim(v_ov->>'value'))))::uuid;
            if v_option_id is null or v_value_id is null then
              raise exception 'Variant option % = % is missing', v_ov->>'option', v_ov->>'value';
            end if;
            insert into public.product_variant_values (business_id, variant_id, option_id, option_value_id)
            values (p_business_id, v_variant_id, v_option_id, v_value_id);
          end loop;
        end if;

        delete from public.product_images as image
        where image.product_id = v_variant_id and image.business_id = p_business_id;
        if nullif(btrim(coalesce(v_variant->>'image_path', '')), '') is not null then
          perform private.assert_business_file_path(p_business_id, v_variant->>'image_path');
          insert into public.product_images (business_id, product_id, path, sort_order, is_primary)
          values (p_business_id, v_variant_id, btrim(v_variant->>'image_path'), 0, true);
        end if;

        v_keep_variants := v_keep_variants || v_variant_id;
      end loop;
    end if;

    for v_child in
      select product.id, product.status
      from public.products as product
      where product.parent_id = v_id and product.business_id = p_business_id
        and not (product.id = any (v_keep_variants))
    loop
      if private.product_has_history(p_business_id, v_child.id) then
        update public.products set status = 'inactive', updated_at = now()
        where id = v_child.id and business_id = p_business_id;
      else
        delete from public.products where id = v_child.id and business_id = p_business_id;
      end if;
    end loop;

    delete from public.bundle_components where bundle_id = v_id and business_id = p_business_id;

  elsif v_type = 'bundle' then
    delete from public.bundle_components where bundle_id = v_id and business_id = p_business_id;
    v_unit_cost := 0;
    if p_payload ? 'components' and jsonb_typeof(p_payload->'components') = 'array' then
      for v_component in select element.value from jsonb_array_elements(p_payload->'components') as element(value)
      loop
        insert into public.bundle_components (business_id, bundle_id, component_id, quantity)
        values (
          p_business_id,
          v_id,
          (v_component->>'component_id')::uuid,
          (v_component->>'quantity')::numeric
        );
        select v_unit_cost + coalesce(product.cost, 0) * (v_component->>'quantity')::numeric
        into v_unit_cost
        from public.products as product
        where product.id = (v_component->>'component_id')::uuid and product.business_id = p_business_id;
      end loop;
    end if;
    if not exists (select 1 from public.bundle_components where bundle_id = v_id and business_id = p_business_id) then
      raise exception 'Add at least one component to the bundle';
    end if;
    update public.products
    set cost = round(v_unit_cost, 2), updated_at = now()
    where id = v_id and business_id = p_business_id;
    delete from public.products where parent_id = v_id and business_id = p_business_id;
  else
    delete from public.bundle_components where bundle_id = v_id and business_id = p_business_id;
    delete from public.product_options where product_id = v_id and business_id = p_business_id;
    for v_child in
      select product.id from public.products as product
      where product.parent_id = v_id and product.business_id = p_business_id
    loop
      if private.product_has_history(p_business_id, v_child.id) then
        raise exception 'This product still has variants with history';
      end if;
      delete from public.products where id = v_child.id and business_id = p_business_id;
    end loop;
  end if;

  return jsonb_build_object('id', v_id, 'product_type', v_type, 'sku', v_sku);
end;
$fn$;
