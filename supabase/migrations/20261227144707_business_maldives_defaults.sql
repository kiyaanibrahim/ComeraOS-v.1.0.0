-- New businesses trade in Maldives time and rufiyaa unless a later save changes that.
-- Existing rows that still have the old UTC/USD defaults are moved to the same values.
-- Amounts are unchanged; only the stored timezone and currency codes change.

alter table public.businesses
  alter column timezone set default 'Indian/Maldives',
  alter column currency set default 'MVR';

update public.businesses
set
  timezone = 'Indian/Maldives',
  currency = 'MVR'
where timezone = 'UTC'
  and currency = 'USD';

alter table public.account_settings
  alter column timezone set default 'Indian/Maldives';

update public.account_settings
set timezone = 'Indian/Maldives'
where timezone = 'UTC';
