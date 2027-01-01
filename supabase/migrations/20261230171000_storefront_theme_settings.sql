-- Theme files store JSON documents as strings. Settings must still be an object.

create or replace function private.theme_settings_from_files(p_files jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case
    when jsonb_typeof(p_files->'config/settings_data.json') = 'object'
      then p_files->'config/settings_data.json'
    when jsonb_typeof(p_files->'config/settings_data.json') = 'string'
      then coalesce((p_files->>'config/settings_data.json')::jsonb, '{}'::jsonb)
    else '{}'::jsonb
  end;
$$;

revoke all on function private.theme_settings_from_files(jsonb) from public, anon, authenticated;

create or replace function public.ensure_storefront(p_business_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business public.businesses;
  v_store public.storefronts;
  v_theme public.storefront_themes;
  v_catalog public.theme_catalog;
  v_blog public.storefront_blogs;
  v_header public.storefront_menus;
  v_footer public.storefront_menus;
begin
  if not (private.is_business_member(p_business_id) or private.is_platform_operator()) then
    raise exception 'Not allowed';
  end if;

  select business.* into v_business from public.businesses as business where business.id = p_business_id;
  if not found then
    raise exception 'Business not found';
  end if;

  select storefront.* into v_store from public.storefronts as storefront where storefront.business_id = p_business_id;
  if not found then
    insert into public.storefronts (business_id, slug, title, seo_title)
    values (p_business_id, v_business.slug, v_business.name, v_business.name)
    returning * into v_store;
  end if;

  if not exists (select 1 from public.storefront_themes as theme where theme.business_id = p_business_id) then
    select catalog.* into v_catalog from public.theme_catalog as catalog order by catalog.created_at, catalog.name limit 1;
    if found then
      insert into public.storefront_themes (business_id, catalog_theme_id, name, role, files, settings)
      values (
        p_business_id,
        v_catalog.id,
        v_catalog.name,
        'live',
        v_catalog.files,
        private.theme_settings_from_files(v_catalog.files)
      )
      returning * into v_theme;
      update public.storefronts
      set published_theme_id = v_theme.id, updated_at = now()
      where id = v_store.id;
    end if;
  end if;

  if not exists (select 1 from public.storefront_pages as page where page.business_id = p_business_id) then
    insert into public.storefront_pages (business_id, title, handle, body, published)
    values
      (p_business_id, 'About', 'about', 'Tell customers who you are.', true),
      (p_business_id, 'Contact', 'contact', 'Share how customers can reach this store.', true);
  end if;

  if not exists (select 1 from public.storefront_blogs as blog where blog.business_id = p_business_id) then
    insert into public.storefront_blogs (business_id, title, handle)
    values (p_business_id, 'Journal', 'journal')
    returning * into v_blog;
  end if;

  if not exists (select 1 from public.storefront_menus as menu where menu.business_id = p_business_id and menu.handle = 'header') then
    insert into public.storefront_menus (business_id, title, handle)
    values (p_business_id, 'Header', 'header')
    returning * into v_header;
    insert into public.storefront_menu_items (business_id, menu_id, label, href, sort_order)
    values
      (p_business_id, v_header.id, 'Home', '/', 0),
      (p_business_id, v_header.id, 'Catalog', '/catalog', 1),
      (p_business_id, v_header.id, 'About', '/pages/about', 2),
      (p_business_id, v_header.id, 'Contact', '/pages/contact', 3);
  end if;

  if not exists (select 1 from public.storefront_menus as menu where menu.business_id = p_business_id and menu.handle = 'footer') then
    insert into public.storefront_menus (business_id, title, handle)
    values (p_business_id, 'Footer', 'footer')
    returning * into v_footer;
    insert into public.storefront_menu_items (business_id, menu_id, label, href, sort_order)
    values
      (p_business_id, v_footer.id, 'Catalog', '/catalog', 0),
      (p_business_id, v_footer.id, 'Journal', '/blog', 1);
  end if;

  select storefront.* into v_store from public.storefronts as storefront where storefront.business_id = p_business_id;
  return jsonb_build_object('id', v_store.id, 'slug', v_store.slug, 'status', v_store.status);
end;
$$;

create or replace function public.install_storefront_theme(p_business_id uuid, p_catalog_theme_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_catalog public.theme_catalog;
  v_theme_id uuid;
begin
  if not (private.is_business_admin(p_business_id) or private.is_platform_operator()) then
    raise exception 'Not allowed';
  end if;
  perform public.ensure_storefront(p_business_id);
  select catalog.* into v_catalog from public.theme_catalog as catalog where catalog.id = p_catalog_theme_id;
  if not found then
    raise exception 'Theme not found';
  end if;
  insert into public.storefront_themes (business_id, catalog_theme_id, name, role, files, settings)
  values (
    p_business_id,
    v_catalog.id,
    v_catalog.name,
    'library',
    v_catalog.files,
    private.theme_settings_from_files(v_catalog.files)
  )
  returning id into v_theme_id;
  return v_theme_id;
end;
$$;
