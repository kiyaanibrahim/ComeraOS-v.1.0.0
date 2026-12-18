create table public.employee_register_assignments (
  employee_id uuid not null references public.organization_employees (id) on delete cascade,
  register_id uuid not null references public.registers (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (employee_id, register_id)
);

create index employee_register_assignments_register_id_idx
  on public.employee_register_assignments (register_id);

create or replace function private.employee_register_assignments_check()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_org uuid;
  v_title text;
  v_business_org uuid;
begin
  select employee.organization_id, employee.job_title
  into v_org, v_title
  from public.organization_employees as employee
  where employee.id = new.employee_id;

  select business.organization_id
  into v_business_org
  from public.registers as register
  join public.businesses as business on business.id = register.business_id
  where register.id = new.register_id;

  if v_org is null or v_business_org is null then
    raise exception 'Choose a cashier and a register';
  end if;
  if lower(btrim(coalesce(v_title, ''))) <> 'cashier' then
    raise exception 'Only a cashier can be assigned to a register';
  end if;
  if v_business_org is distinct from v_org then
    raise exception 'That register is outside this organization';
  end if;

  return new;
end;
$$;

revoke all on function private.employee_register_assignments_check() from public, anon;

create trigger employee_register_assignments_check
  before insert or update of employee_id, register_id
  on public.employee_register_assignments
  for each row
  execute function private.employee_register_assignments_check();

alter table public.employee_register_assignments enable row level security;
revoke all on table public.employee_register_assignments from public, anon, authenticated;
grant select, insert, delete on table public.employee_register_assignments to authenticated;

create policy select_employee_register_assignment on public.employee_register_assignments
  for select to authenticated
  using (
    exists (
      select 1
      from public.organization_employees as employee
      where employee.id = employee_id
        and private.can_read_organization(employee.organization_id)
    )
  );

create policy insert_employee_register_assignment on public.employee_register_assignments
  for insert to authenticated
  with check (
    exists (
      select 1
      from public.organization_employees as employee
      where employee.id = employee_id
        and (
          private.owns_organization(employee.organization_id)
          or (select private.is_platform_operator())
        )
    )
  );

create policy delete_employee_register_assignment on public.employee_register_assignments
  for delete to authenticated
  using (
    exists (
      select 1
      from public.organization_employees as employee
      where employee.id = employee_id
        and (
          private.owns_organization(employee.organization_id)
          or (select private.is_platform_operator())
        )
    )
  );
