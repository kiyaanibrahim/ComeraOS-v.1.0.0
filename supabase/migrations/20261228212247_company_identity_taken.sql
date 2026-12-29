-- Report whether a company name or registration number is already taken.
-- The create-company form cannot see other tenants' companies through RLS.

create or replace function public.company_identity_taken(
  p_name text,
  p_registration_number text default null
)
returns table (
  name_taken boolean,
  registration_taken boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_name_key text;
  v_registration text;
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in before continuing.';
  end if;

  v_name_key := private.unique_name_key(p_name);
  v_registration := nullif(lower(btrim(coalesce(p_registration_number, ''))), '');

  return query
  select
    exists (
      select 1
      from public.companies as company
      where v_name_key is not null
        and private.unique_name_key(company.name) = v_name_key
    ),
    exists (
      select 1
      from public.companies as company
      where v_registration is not null
        and company.registration_number is not null
        and lower(btrim(company.registration_number)) = v_registration
    );
end;
$$;

revoke all on function public.company_identity_taken(text, text) from public, anon;
grant execute on function public.company_identity_taken(text, text) to authenticated;
