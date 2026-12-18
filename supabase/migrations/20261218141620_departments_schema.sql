create table public.departments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint departments_name_not_blank check (char_length(btrim(name)) > 0)
);

create unique index departments_organization_name_key
  on public.departments (organization_id, lower(name));

create index departments_organization_id_idx
  on public.departments (organization_id);

create trigger departments_set_updated_at
  before update on public.departments
  for each row
  execute function private.set_updated_at();

alter table public.organization_employees
  add column department_id uuid references public.departments (id) on delete set null;

create index organization_employees_department_id_idx
  on public.organization_employees (department_id);

create or replace function private.employees_check_department()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_org uuid;
begin
  if new.department_id is null then
    return new;
  end if;

  select department.organization_id
  into v_org
  from public.departments as department
  where department.id = new.department_id;

  if v_org is null or v_org is distinct from new.organization_id then
    raise exception 'Department is not in this organization';
  end if;

  return new;
end;
$$;

revoke all on function private.employees_check_department() from public, anon;

create trigger employees_check_department
  before insert or update of department_id, organization_id
  on public.organization_employees
  for each row
  execute function private.employees_check_department();

create or replace function private.seed_departments()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  insert into public.departments (organization_id, name, sort_order)
  values
    (new.id, 'Admin', 1),
    (new.id, 'HR', 2),
    (new.id, 'Accounting', 3),
    (new.id, 'Sales', 4),
    (new.id, 'Cashiers', 5);
  return new;
end;
$$;

revoke all on function private.seed_departments() from public, anon;
grant execute on function private.seed_departments() to authenticated;

create trigger organizations_seed_departments
  after insert on public.organizations
  for each row
  execute function private.seed_departments();

insert into public.departments (organization_id, name, sort_order)
select organization.id, seed.name, seed.sort_order
from public.organizations as organization
cross join (
  values
    ('Admin', 1),
    ('HR', 2),
    ('Accounting', 3),
    ('Sales', 4),
    ('Cashiers', 5)
) as seed(name, sort_order)
where not exists (
  select 1
  from public.departments as department
  where department.organization_id = organization.id
    and lower(department.name) = lower(seed.name)
);

alter table public.departments enable row level security;

revoke all on table public.departments from public, anon, authenticated;
grant select, insert, update, delete on table public.departments to authenticated;

create policy select_department on public.departments
  for select to authenticated
  using (private.can_read_organization(organization_id));

create policy insert_department on public.departments
  for insert to authenticated
  with check (
    private.owns_organization(organization_id)
    or (select private.is_platform_operator())
  );

create policy update_department on public.departments
  for update to authenticated
  using (
    private.owns_organization(organization_id)
    or (select private.is_platform_operator())
  )
  with check (
    private.owns_organization(organization_id)
    or (select private.is_platform_operator())
  );

create policy delete_department on public.departments
  for delete to authenticated
  using (
    private.owns_organization(organization_id)
    or (select private.is_platform_operator())
  );
