-- Business credit policy, and a guard so account sales stay inside it.

alter table public.business_settings
  add column if not exists credit_enabled boolean not null default true,
  add column if not exists default_credit_limit numeric(14, 2) not null default 0,
  add column if not exists max_credit_limit numeric(14, 2) not null default 0;

alter table public.business_settings
  drop constraint if exists business_settings_default_credit_limit_check;

alter table public.business_settings
  add constraint business_settings_default_credit_limit_check
  check (default_credit_limit >= 0);

alter table public.business_settings
  drop constraint if exists business_settings_max_credit_limit_check;

alter table public.business_settings
  add constraint business_settings_max_credit_limit_check
  check (max_credit_limit >= 0);

alter table public.business_settings
  drop constraint if exists business_settings_default_within_max_check;

alter table public.business_settings
  add constraint business_settings_default_within_max_check
  check (max_credit_limit = 0 or default_credit_limit <= max_credit_limit);

create index if not exists customer_ledger_business_customer_idx
  on public.customer_ledger (business_id, customer_id);

create or replace function private.guard_customer_credit_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_max numeric(14, 2);
begin
  select settings.max_credit_limit
  into v_max
  from public.business_settings as settings
  where settings.business_id = new.business_id;

  if coalesce(v_max, 0) > 0 and new.credit_limit > v_max then
    raise exception 'Credit limit cannot exceed the business maximum of %', v_max;
  end if;

  return new;
end;
$$;

revoke all on function private.guard_customer_credit_limit() from public, anon;
grant execute on function private.guard_customer_credit_limit() to authenticated;

drop trigger if exists customers_credit_limit_guard on public.customers;

create trigger customers_credit_limit_guard
  before insert or update of credit_limit
  on public.customers
  for each row
  execute function private.guard_customer_credit_limit();

create or replace function private.guard_customer_credit_sale()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_enabled boolean;
  v_max numeric(14, 2);
  v_limit numeric(14, 2);
  v_balance numeric(14, 2);
  v_effective numeric(14, 2);
begin
  if new.amount <= 0 then
    return new;
  end if;

  select settings.credit_enabled, settings.max_credit_limit
  into v_enabled, v_max
  from public.business_settings as settings
  where settings.business_id = new.business_id;

  if coalesce(v_enabled, true) is not true then
    raise exception 'Customer credit is turned off for this business';
  end if;

  select customer.credit_limit
  into v_limit
  from public.customers as customer
  where customer.id = new.customer_id
  for update;

  select coalesce(sum(entry.amount), 0)
  into v_balance
  from public.customer_ledger as entry
  where entry.business_id = new.business_id
    and entry.customer_id = new.customer_id;

  v_effective := coalesce(v_limit, 0);
  if coalesce(v_max, 0) > 0 then
    v_effective := least(v_effective, v_max);
  end if;

  if round(v_balance + new.amount, 2) > v_effective then
    raise exception 'This sale passes the customer credit limit';
  end if;

  return new;
end;
$$;

revoke all on function private.guard_customer_credit_sale() from public, anon;
grant execute on function private.guard_customer_credit_sale() to authenticated;

drop trigger if exists customer_ledger_credit_guard on public.customer_ledger;

create trigger customer_ledger_credit_guard
  before insert
  on public.customer_ledger
  for each row
  execute function private.guard_customer_credit_sale();

create or replace function public.customer_credit_balances(p_business_id uuid)
returns table (customer_id uuid, outstanding numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select entry.customer_id, round(coalesce(sum(entry.amount), 0), 2)
  from public.customer_ledger as entry
  where entry.business_id = p_business_id
  group by entry.customer_id;
$$;

revoke all on function public.customer_credit_balances(uuid) from public, anon;
grant execute on function public.customer_credit_balances(uuid) to authenticated;
