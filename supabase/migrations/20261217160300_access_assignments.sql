create table public.employee_organization_assignments (
  employee_id uuid not null references public.organization_employees (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (employee_id, organization_id)
);

create index employee_organization_assignments_organization_id_idx
  on public.employee_organization_assignments (organization_id);

create table public.employee_business_assignments (
  employee_id uuid not null references public.organization_employees (id) on delete cascade,
  business_id uuid not null references public.businesses (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (employee_id, business_id)
);

create index employee_business_assignments_business_id_idx
  on public.employee_business_assignments (business_id);

create or replace function private.employee_organization_assignments_check()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_org uuid;
begin
  select employee.organization_id
  into v_org
  from public.organization_employees as employee
  where employee.id = new.employee_id;

  if v_org is null then
    raise exception 'Choose a person in this organization';
  end if;
  if v_org is distinct from new.organization_id then
    raise exception 'That person is outside this organization';
  end if;

  return new;
end;
$$;

revoke all on function private.employee_organization_assignments_check() from public, anon;

create trigger employee_organization_assignments_check
  before insert or update of employee_id, organization_id
  on public.employee_organization_assignments
  for each row
  execute function private.employee_organization_assignments_check();

create or replace function private.employee_business_assignments_check()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_org uuid;
  v_business_org uuid;
begin
  select employee.organization_id
  into v_org
  from public.organization_employees as employee
  where employee.id = new.employee_id;

  select business.organization_id
  into v_business_org
  from public.businesses as business
  where business.id = new.business_id;

  if v_org is null or v_business_org is null then
    raise exception 'Choose a person and a business';
  end if;
  if v_business_org is distinct from v_org then
    raise exception 'That business is outside this organization';
  end if;

  return new;
end;
$$;

revoke all on function private.employee_business_assignments_check() from public, anon;

create trigger employee_business_assignments_check
  before insert or update of employee_id, business_id
  on public.employee_business_assignments
  for each row
  execute function private.employee_business_assignments_check();

create or replace function private.employee_register_assignments_check()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_org uuid;
  v_business_org uuid;
begin
  select employee.organization_id
  into v_org
  from public.organization_employees as employee
  where employee.id = new.employee_id;

  select business.organization_id
  into v_business_org
  from public.registers as register
  join public.businesses as business on business.id = register.business_id
  where register.id = new.register_id;

  if v_org is null or v_business_org is null then
    raise exception 'Choose a person and a register';
  end if;
  if v_business_org is distinct from v_org then
    raise exception 'That register is outside this organization';
  end if;

  return new;
end;
$$;

alter table public.employee_organization_assignments enable row level security;
revoke all on table public.employee_organization_assignments from public, anon, authenticated;
grant select, insert, delete on table public.employee_organization_assignments to authenticated;

create policy select_employee_organization_assignment on public.employee_organization_assignments
  for select to authenticated
  using (private.can_read_organization(organization_id));

create policy insert_employee_organization_assignment on public.employee_organization_assignments
  for insert to authenticated
  with check (
    private.owns_organization(organization_id)
    or (select private.is_platform_operator())
  );

create policy delete_employee_organization_assignment on public.employee_organization_assignments
  for delete to authenticated
  using (
    private.owns_organization(organization_id)
    or (select private.is_platform_operator())
  );

alter table public.employee_business_assignments enable row level security;
revoke all on table public.employee_business_assignments from public, anon, authenticated;
grant select, insert, delete on table public.employee_business_assignments to authenticated;

create policy select_employee_business_assignment on public.employee_business_assignments
  for select to authenticated
  using (
    exists (
      select 1
      from public.businesses as business
      where business.id = business_id
        and private.can_read_organization(business.organization_id)
    )
  );

create policy insert_employee_business_assignment on public.employee_business_assignments
  for insert to authenticated
  with check (
    exists (
      select 1
      from public.businesses as business
      where business.id = business_id
        and (
          private.owns_organization(business.organization_id)
          or (select private.is_platform_operator())
        )
    )
  );

create policy delete_employee_business_assignment on public.employee_business_assignments
  for delete to authenticated
  using (
    exists (
      select 1
      from public.businesses as business
      where business.id = business_id
        and (
          private.owns_organization(business.organization_id)
          or (select private.is_platform_operator())
        )
    )
  );
