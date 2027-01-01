-- Layout HTML from JSON sections must not be escaped again.

update public.theme_catalog
set files = jsonb_set(
  files,
  '{layout/theme.constella}',
  to_jsonb(replace(files->>'layout/theme.constella', '{{ content_for_layout }}', '{{ content_for_layout | raw }}'))
)
where files->>'layout/theme.constella' like '%{{ content_for_layout }}%';

update public.storefront_themes
set files = jsonb_set(
  files,
  '{layout/theme.constella}',
  to_jsonb(replace(files->>'layout/theme.constella', '{{ content_for_layout }}', '{{ content_for_layout | raw }}'))
),
updated_at = now()
where files->>'layout/theme.constella' like '%{{ content_for_layout }}%';
