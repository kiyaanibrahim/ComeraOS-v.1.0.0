alter table public.organizations
  add column if not exists registration_number text;

alter table public.organizations
  drop constraint if exists organizations_registration_number_length;

alter table public.organizations
  add constraint organizations_registration_number_length
    check (
      registration_number is null
      or (length(btrim(registration_number)) > 0 and length(registration_number) <= 40)
    );
