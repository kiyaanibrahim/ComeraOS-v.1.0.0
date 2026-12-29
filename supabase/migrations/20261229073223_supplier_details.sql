-- Supplier contact, tax, and address details for the inventory suppliers desk.

alter table public.suppliers
  add column tax_number text,
  add column note text,
  add column contact_name text,
  add column contact_job_title text,
  add column address_line1 text,
  add column address_line2 text,
  add column city text,
  add column state text,
  add column country text,
  add column postcode text,
  add column created_by uuid default auth.uid() references auth.users (id) on delete set null;

create index suppliers_created_by_idx on public.suppliers (created_by);
