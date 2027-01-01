-- Keep profiles_directory as a security-invoker view.
-- Contact masking stays in a private definer function so email and phone
-- remain unreadable on the profiles table itself.

create or replace function private.list_profiles_directory()
returns table (
  id uuid,
  display_name text,
  avatar_url text,
  created_at timestamptz,
  updated_at timestamptz,
  visibility text,
  email text,
  phone text
)
language sql
stable
security definer
set search_path = ''
as $$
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
$$;

revoke all on function private.list_profiles_directory() from public, anon;
grant execute on function private.list_profiles_directory() to authenticated;

drop view if exists public.profiles_directory;

create view public.profiles_directory
with (security_invoker = true, security_barrier = true)
as
select
  directory.id,
  directory.display_name,
  directory.avatar_url,
  directory.created_at,
  directory.updated_at,
  directory.visibility,
  directory.email,
  directory.phone
from private.list_profiles_directory() as directory;

revoke all on public.profiles_directory from public, anon, authenticated;
grant select on public.profiles_directory to authenticated;
