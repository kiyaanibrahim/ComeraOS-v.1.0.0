-- Profile visibility and a directory view that hides contact details on private profiles.

alter table public.profiles
  add column if not exists visibility text not null default 'public';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_visibility_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_visibility_check
      check (visibility in ('public', 'private'));
  end if;
end $$;

grant select (visibility) on public.profiles to authenticated;
grant update (visibility) on public.profiles to authenticated;

revoke select (email, phone) on public.profiles from authenticated;

create or replace view public.profiles_directory
with (security_barrier = true)
as
select
  profile.id,
  profile.display_name,
  profile.avatar_url,
  profile.created_at,
  profile.updated_at,
  profile.visibility,
  case
    when profile.id = (select auth.uid())
      or profile.visibility = 'public'
      or (select private.is_platform_operator())
    then profile.email
    else null
  end as email,
  case
    when profile.id = (select auth.uid())
      or profile.visibility = 'public'
      or (select private.is_platform_operator())
    then profile.phone
    else null
  end as phone
from public.profiles as profile
where profile.id = (select auth.uid())
   or (select private.is_platform_operator())
   or private.shares_business(profile.id);

revoke all on public.profiles_directory from public, anon, authenticated;
grant select on public.profiles_directory to authenticated;
