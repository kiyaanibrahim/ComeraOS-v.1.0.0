alter table public.organizations
  add column entity_type text,
  add column registry_status text,
  add column registration_number text,
  add constraint organizations_entity_type_known
    check (entity_type is null or entity_type = 'company'),
  add constraint organizations_registry_status_length
    check (
      registry_status is null
      or (length(btrim(registry_status)) > 0 and length(registry_status) <= 40)
    ),
  add constraint organizations_registration_number_length
    check (
      registration_number is null
      or (length(btrim(registration_number)) > 0 and length(registration_number) <= 40)
    );
