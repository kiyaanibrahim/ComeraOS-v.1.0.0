alter table public.businesses
  add column map_position integer;

with ranked as (
  select
    id,
    row_number() over (
      partition by organization_id, industry_id
      order by created_at, name
    )::integer as pos
  from public.businesses
)
update public.businesses as business
set map_position = ranked.pos
from ranked
where business.id = ranked.id;

alter table public.businesses
  alter column map_position set default 0,
  alter column map_position set not null;
