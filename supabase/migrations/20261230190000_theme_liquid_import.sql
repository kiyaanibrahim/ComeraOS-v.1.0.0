-- Import a Liquid or Constella theme zip into a store library.

create or replace function public.import_storefront_theme(
  p_business_id uuid,
  p_name text,
  p_files jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_theme_id uuid;
  v_name text;
begin
  if not (private.is_business_admin(p_business_id) or private.is_platform_operator()) then
    raise exception 'Not allowed';
  end if;
  if p_files is null or jsonb_typeof(p_files) <> 'object' then
    raise exception 'Theme files are required';
  end if;
  if octet_length(p_files::text) > 2000000 then
    raise exception 'That theme is larger than 2 MB';
  end if;
  if coalesce(p_files->>'layout/theme.liquid', p_files->>'layout/theme.constella', '') = '' then
    raise exception 'The theme needs layout/theme.liquid or layout/theme.constella';
  end if;
  v_name := nullif(btrim(p_name), '');
  if v_name is null then
    raise exception 'Theme name is required';
  end if;
  perform public.ensure_storefront(p_business_id);
  insert into public.storefront_themes (business_id, catalog_theme_id, name, role, files, settings)
  values (
    p_business_id,
    null,
    v_name,
    'library',
    p_files,
    private.theme_settings_from_files(p_files)
  )
  returning id into v_theme_id;
  return v_theme_id;
end;
$$;

revoke all on function public.import_storefront_theme(uuid, text, jsonb) from public, anon;
grant execute on function public.import_storefront_theme(uuid, text, jsonb) to authenticated, service_role;
