-- Marketing storefront: themes, CMS, menus, campaigns, and public catalog access.

create table if not exists public.theme_catalog (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text not null default '',
  preview jsonb not null default '{}'::jsonb check (jsonb_typeof(preview) = 'object'),
  files jsonb not null default '{}'::jsonb check (jsonb_typeof(files) = 'object'),
  created_at timestamptz not null default now()
);

create table if not exists public.storefront_themes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  catalog_theme_id uuid references public.theme_catalog (id) on delete set null,
  name text not null,
  role text not null default 'draft' check (role in ('draft', 'live', 'library')),
  files jsonb not null default '{}'::jsonb check (jsonb_typeof(files) = 'object'),
  settings jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, business_id)
);

create index if not exists storefront_themes_business_id_idx on public.storefront_themes (business_id);
create index if not exists storefront_themes_catalog_theme_id_idx on public.storefront_themes (catalog_theme_id);

create table if not exists public.storefronts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null unique references public.businesses (id) on delete cascade,
  slug text not null unique,
  status text not null default 'draft' check (status in ('draft', 'published', 'password')),
  published_theme_id uuid,
  title text not null default '',
  seo_title text not null default '',
  seo_description text not null default '',
  password text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, business_id),
  foreign key (published_theme_id, business_id) references public.storefront_themes (id, business_id) on delete set null
);

create index if not exists storefronts_published_theme_id_idx on public.storefronts (published_theme_id);

create table if not exists public.storefront_pages (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  title text not null,
  handle text not null,
  body text not null default '',
  published boolean not null default false,
  seo_title text not null default '',
  seo_description text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, handle),
  unique (id, business_id)
);

create index if not exists storefront_pages_business_id_idx on public.storefront_pages (business_id);

create table if not exists public.storefront_blogs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  title text not null,
  handle text not null,
  created_at timestamptz not null default now(),
  unique (business_id, handle),
  unique (id, business_id)
);

create index if not exists storefront_blogs_business_id_idx on public.storefront_blogs (business_id);

create table if not exists public.storefront_articles (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  blog_id uuid not null,
  title text not null,
  handle text not null,
  excerpt text not null default '',
  body text not null default '',
  published boolean not null default false,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, handle),
  unique (id, business_id),
  foreign key (blog_id, business_id) references public.storefront_blogs (id, business_id) on delete cascade
);

create index if not exists storefront_articles_business_id_idx on public.storefront_articles (business_id);
create index if not exists storefront_articles_blog_id_idx on public.storefront_articles (blog_id);

create table if not exists public.storefront_menus (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  title text not null,
  handle text not null,
  created_at timestamptz not null default now(),
  unique (business_id, handle),
  unique (id, business_id)
);

create index if not exists storefront_menus_business_id_idx on public.storefront_menus (business_id);

create table if not exists public.storefront_menu_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  menu_id uuid not null,
  parent_id uuid,
  label text not null,
  href text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (id, business_id),
  foreign key (menu_id, business_id) references public.storefront_menus (id, business_id) on delete cascade,
  foreign key (parent_id, business_id) references public.storefront_menu_items (id, business_id) on delete cascade
);

create index if not exists storefront_menu_items_business_id_idx on public.storefront_menu_items (business_id);
create index if not exists storefront_menu_items_menu_id_idx on public.storefront_menu_items (menu_id);
create index if not exists storefront_menu_items_parent_id_idx on public.storefront_menu_items (parent_id);

create table if not exists public.storefront_files (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null,
  path text not null,
  mime text not null default '',
  size_bytes integer not null default 0,
  created_at timestamptz not null default now(),
  unique (business_id, path),
  unique (id, business_id)
);

create index if not exists storefront_files_business_id_idx on public.storefront_files (business_id);

create table if not exists public.storefront_campaigns (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null,
  utm_source text not null default '',
  utm_medium text not null default '',
  utm_campaign text not null default '',
  created_at timestamptz not null default now(),
  unique (id, business_id)
);

create index if not exists storefront_campaigns_business_id_idx on public.storefront_campaigns (business_id);

create table if not exists public.storefront_sessions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  storefront_id uuid not null,
  path text not null default '/',
  referrer text not null default '',
  utm_source text not null default '',
  utm_medium text not null default '',
  utm_campaign text not null default '',
  created_at timestamptz not null default now(),
  foreign key (storefront_id, business_id) references public.storefronts (id, business_id) on delete cascade
);

create index if not exists storefront_sessions_business_id_idx on public.storefront_sessions (business_id);
create index if not exists storefront_sessions_storefront_id_idx on public.storefront_sessions (storefront_id);
create index if not exists storefront_sessions_created_at_idx on public.storefront_sessions (business_id, created_at desc);

alter table public.theme_catalog enable row level security;
revoke all on table public.theme_catalog from public, anon, authenticated;
grant select on table public.theme_catalog to authenticated;
create policy theme_catalog_select on public.theme_catalog
  for select to authenticated
  using (true);

select private.apply_business_access('public.storefront_themes', 'admin');
select private.apply_business_access('public.storefronts', 'admin');
select private.apply_business_access('public.storefront_pages', 'staff');
select private.apply_business_access('public.storefront_blogs', 'staff');
select private.apply_business_access('public.storefront_articles', 'staff');
select private.apply_business_access('public.storefront_menus', 'staff');
select private.apply_business_access('public.storefront_menu_items', 'staff');
select private.apply_business_access('public.storefront_files', 'staff');
select private.apply_business_access('public.storefront_campaigns', 'staff');
select private.apply_business_access('public.storefront_sessions', 'staff');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'storefront-files',
  'storefront-files',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists storefront_files_select on storage.objects;
drop policy if exists storefront_files_insert on storage.objects;
drop policy if exists storefront_files_update on storage.objects;
drop policy if exists storefront_files_delete on storage.objects;
drop policy if exists product_images_storefront_select on storage.objects;
drop policy if exists storefront_files_public_select on storage.objects;

create policy storefront_files_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'storefront-files'
    and private.can_read_business_files(private.storage_business_id(name))
  );

create policy storefront_files_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'storefront-files'
    and private.can_read_business_files(private.storage_business_id(name))
  );

create policy storefront_files_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'storefront-files'
    and private.can_read_business_files(private.storage_business_id(name))
  )
  with check (
    bucket_id = 'storefront-files'
    and private.can_read_business_files(private.storage_business_id(name))
  );

create policy storefront_files_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'storefront-files'
    and private.can_delete_business_files(private.storage_business_id(name))
  );

create policy product_images_storefront_select on storage.objects
  for select to anon, authenticated
  using (
    bucket_id = 'product-images'
    and exists (
      select 1
      from public.storefronts as storefront
      where storefront.business_id = private.storage_business_id(name)
        and storefront.status in ('published', 'password')
    )
  );

create policy storefront_files_public_select on storage.objects
  for select to anon, authenticated
  using (
    bucket_id = 'storefront-files'
    and exists (
      select 1
      from public.storefronts as storefront
      where storefront.business_id = private.storage_business_id(name)
        and storefront.status in ('published', 'password')
    )
  );

create or replace function private.storefront_handle(p_value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select trim(both '-' from regexp_replace(lower(coalesce(p_value, '')), '[^a-z0-9]+', '-', 'g'));
$$;

create or replace function private.published_storefront(p_slug text)
returns public.storefronts
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_store public.storefronts;
begin
  select storefront.* into v_store
  from public.storefronts as storefront
  where storefront.slug = p_slug
    and storefront.status in ('published', 'password');
  return v_store;
end;
$$;

create or replace function private.storefront_products(p_business_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(item order by item->>'title'), '[]'::jsonb)
  from (
    select jsonb_build_object(
      'id', product.id,
      'title', product.name,
      'handle', coalesce(nullif(private.storefront_handle(product.sku), ''), product.id::text),
      'sku', product.sku,
      'description', coalesce(product.description, ''),
      'price', product.price,
      'available', case
        when not product.track_inventory then true
        else coalesce((
          select sum(balance.quantity)
          from public.inventory_balances as balance
          where balance.product_id = product.id
            and balance.business_id = product.business_id
        ), 0) > 0
      end,
      'images', coalesce((
        select jsonb_agg(image.path order by image.is_primary desc, image.sort_order, image.created_at)
        from public.product_images as image
        where image.product_id = product.id
          and image.business_id = product.business_id
      ), '[]'::jsonb)
    ) as item
    from public.products as product
    where product.business_id = p_business_id
      and product.is_visible
      and product.status = 'active'
      and product.parent_id is null
  ) as listed;
$$;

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
        coalesce(v_catalog.files->'config/settings_data.json', '{}'::jsonb)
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
    coalesce(v_catalog.files->'config/settings_data.json', '{}'::jsonb)
  )
  returning id into v_theme_id;
  return v_theme_id;
end;
$$;

create or replace function public.publish_storefront_theme(p_business_id uuid, p_theme_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (private.is_business_admin(p_business_id) or private.is_platform_operator()) then
    raise exception 'Not allowed';
  end if;
  if not exists (
    select 1 from public.storefront_themes as theme
    where theme.id = p_theme_id and theme.business_id = p_business_id
  ) then
    raise exception 'Theme not found';
  end if;
  update public.storefront_themes
  set role = 'library', updated_at = now()
  where business_id = p_business_id and role = 'live';
  update public.storefront_themes
  set role = 'live', updated_at = now()
  where id = p_theme_id and business_id = p_business_id;
  update public.storefronts
  set published_theme_id = p_theme_id,
      status = case when status = 'draft' then 'published' else status end,
      updated_at = now()
  where business_id = p_business_id;
end;
$$;

create or replace function public.storefront_load(p_slug text, p_password text default null, p_preview boolean default false)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_store public.storefronts;
  v_business public.businesses;
  v_theme public.storefront_themes;
  v_preview boolean := false;
begin
  select storefront.* into v_store from public.storefronts as storefront where storefront.slug = p_slug;
  if not found then
    return null;
  end if;

  if p_preview and (private.is_business_member(v_store.business_id) or private.is_platform_operator()) then
    v_preview := true;
  elsif v_store.status = 'draft' then
    return null;
  elsif v_store.status = 'password' and coalesce(p_password, '') <> v_store.password then
    return jsonb_build_object(
      'locked', true,
      'store', jsonb_build_object('title', v_store.title, 'slug', v_store.slug)
    );
  end if;

  select business.* into v_business from public.businesses as business where business.id = v_store.business_id;

  if v_preview then
    select theme.* into v_theme
    from public.storefront_themes as theme
    where theme.business_id = v_store.business_id
    order by case theme.role when 'draft' then 0 when 'live' then 1 else 2 end, theme.updated_at desc
    limit 1;
  else
    select theme.* into v_theme
    from public.storefront_themes as theme
    where theme.id = v_store.published_theme_id;
  end if;

  return jsonb_build_object(
    'locked', false,
    'preview', v_preview,
    'store', jsonb_build_object(
      'id', v_store.id,
      'business_id', v_store.business_id,
      'slug', v_store.slug,
      'title', coalesce(nullif(v_store.title, ''), v_business.name),
      'seo_title', v_store.seo_title,
      'seo_description', v_store.seo_description,
      'currency', v_business.currency,
      'locale', v_business.locale,
      'status', v_store.status
    ),
    'theme', jsonb_build_object(
      'id', v_theme.id,
      'name', v_theme.name,
      'files', coalesce(v_theme.files, '{}'::jsonb),
      'settings', coalesce(v_theme.settings, '{}'::jsonb)
    ),
    'products', private.storefront_products(v_store.business_id),
    'pages', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', page.id,
        'title', page.title,
        'handle', page.handle,
        'body', page.body,
        'seo_title', page.seo_title,
        'seo_description', page.seo_description
      ) order by page.title)
      from public.storefront_pages as page
      where page.business_id = v_store.business_id
        and (v_preview or page.published)
    ), '[]'::jsonb),
    'blog', (
      select jsonb_build_object('title', blog.title, 'handle', blog.handle)
      from public.storefront_blogs as blog
      where blog.business_id = v_store.business_id
      order by blog.created_at
      limit 1
    ),
    'articles', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', article.id,
        'title', article.title,
        'handle', article.handle,
        'excerpt', article.excerpt,
        'body', article.body,
        'published_at', article.published_at
      ) order by article.published_at desc nulls last, article.created_at desc)
      from public.storefront_articles as article
      where article.business_id = v_store.business_id
        and (v_preview or article.published)
    ), '[]'::jsonb),
    'menus', coalesce((
      select jsonb_object_agg(menu.handle, coalesce((
        select jsonb_agg(jsonb_build_object(
          'label', item.label,
          'href', item.href
        ) order by item.sort_order, item.label)
        from public.storefront_menu_items as item
        where item.menu_id = menu.id
      ), '[]'::jsonb))
      from public.storefront_menus as menu
      where menu.business_id = v_store.business_id
    ), '{}'::jsonb)
  );
end;
$$;

create or replace function public.record_storefront_session(
  p_slug text,
  p_path text,
  p_referrer text default '',
  p_utm_source text default '',
  p_utm_medium text default '',
  p_utm_campaign text default ''
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_store public.storefronts;
begin
  v_store := private.published_storefront(p_slug);
  if v_store.id is null then
    return;
  end if;
  insert into public.storefront_sessions (
    business_id, storefront_id, path, referrer, utm_source, utm_medium, utm_campaign
  ) values (
    v_store.business_id,
    v_store.id,
    left(coalesce(p_path, '/'), 500),
    left(coalesce(p_referrer, ''), 500),
    left(coalesce(p_utm_source, ''), 120),
    left(coalesce(p_utm_medium, ''), 120),
    left(coalesce(p_utm_campaign, ''), 120)
  );
end;
$$;

create or replace function public.place_storefront_order(
  p_slug text,
  p_lines jsonb,
  p_name text,
  p_phone text,
  p_notes text default '',
  p_utm_source text default '',
  p_utm_campaign text default ''
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_store public.storefronts;
  v_location uuid;
  v_order_id uuid;
  v_number text;
  v_line jsonb;
  v_product public.products;
  v_qty numeric;
  v_subtotal numeric := 0;
  v_tax numeric := 0;
  v_line_total numeric;
  v_notes text;
begin
  v_store := private.published_storefront(p_slug);
  if v_store.id is null then
    raise exception 'Store is not available';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Add at least one product';
  end if;
  if btrim(coalesce(p_name, '')) = '' or btrim(coalesce(p_phone, '')) = '' then
    raise exception 'Name and phone are required';
  end if;

  select location.id into v_location
  from public.locations as location
  where location.business_id = v_store.business_id
    and location.is_active
  order by case when location.kind = 'store' then 0 else 1 end, location.created_at
  limit 1;

  v_number := 'WEB-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  v_notes := concat_ws(E'\n', 'Online order', 'Name: ' || btrim(p_name), 'Phone: ' || btrim(p_phone), nullif(btrim(coalesce(p_notes, '')), ''), case when coalesce(p_utm_campaign, '') <> '' then 'Campaign: ' || p_utm_campaign else null end, case when coalesce(p_utm_source, '') <> '' then 'Source: ' || p_utm_source else null end);

  insert into public.orders (
    business_id, location_id, number, status, source, subtotal, tax, total, notes
  ) values (
    v_store.business_id, v_location, v_number, 'draft', 'online', 0, 0, 0, v_notes
  ) returning id into v_order_id;

  for v_line in select element.value from jsonb_array_elements(p_lines) as element(value)
  loop
    v_qty := greatest(coalesce((v_line->>'quantity')::numeric, 0), 0);
    if v_qty <= 0 then
      raise exception 'Quantity must be greater than zero';
    end if;
    select product.* into v_product
    from public.products as product
    where product.business_id = v_store.business_id
      and product.id = (v_line->>'product_id')::uuid
      and product.is_visible
      and product.status = 'active';
    if not found then
      raise exception 'Product is not available';
    end if;
    v_line_total := round(v_product.price * v_qty, 2);
    v_subtotal := v_subtotal + v_line_total;
    insert into public.order_lines (
      business_id, order_id, product_id, description, quantity, unit_price, unit_cost, line_total
    ) values (
      v_store.business_id, v_order_id, v_product.id, v_product.name, v_qty, v_product.price, v_product.cost, v_line_total
    );
  end loop;

  update public.orders
  set subtotal = v_subtotal, tax = v_tax, total = v_subtotal + v_tax, updated_at = now()
  where id = v_order_id;

  return jsonb_build_object('id', v_order_id, 'number', v_number, 'total', v_subtotal + v_tax);
end;
$$;

revoke all on function private.storefront_handle(text) from public, anon;
revoke all on function private.published_storefront(text) from public, anon;
revoke all on function private.storefront_products(uuid) from public, anon;
revoke all on function public.ensure_storefront(uuid) from public, anon;
revoke all on function public.install_storefront_theme(uuid, uuid) from public, anon;
revoke all on function public.publish_storefront_theme(uuid, uuid) from public, anon;
revoke all on function public.storefront_load(text, text, boolean) from public;
revoke all on function public.record_storefront_session(text, text, text, text, text, text) from public;
revoke all on function public.place_storefront_order(text, jsonb, text, text, text, text, text) from public;

grant execute on function public.ensure_storefront(uuid) to authenticated, service_role;
grant execute on function public.install_storefront_theme(uuid, uuid) to authenticated, service_role;
grant execute on function public.publish_storefront_theme(uuid, uuid) to authenticated, service_role;
grant execute on function public.storefront_load(text, text, boolean) to anon, authenticated, service_role;
grant execute on function public.record_storefront_session(text, text, text, text, text, text) to anon, authenticated, service_role;
grant execute on function public.place_storefront_order(text, jsonb, text, text, text, text, text) to anon, authenticated, service_role;
