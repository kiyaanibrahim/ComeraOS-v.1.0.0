alter table public.organizations
  add column kind text not null default 'company',
  add constraint organizations_kind_known
    check (kind in ('personal', 'company'));
