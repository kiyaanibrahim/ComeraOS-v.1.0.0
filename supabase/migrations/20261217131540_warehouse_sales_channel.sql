alter table public.locations drop constraint locations_sales_channel_check;

alter table public.locations
  add constraint locations_sales_channel_check
  check (sales_channel is null or sales_channel in ('physical', 'online', 'both'));

create or replace function private.locations_prepare_channel()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.sales_channel is not null and new.sales_channel not in ('physical', 'online', 'both') then
    raise exception 'Choose physical, online, or both';
  end if;
  return new;
end;
$$;

revoke all on function private.locations_prepare_channel() from public, anon;
