-- INSERT ... RETURNING applies the select policy to the new row.
-- can_read_organization looks the organization up again, and that lookup
-- cannot see the row while the insert is still returning it.
-- The owner check reads owner_id from the new row itself.

drop policy if exists select_organization on public.organizations;

create policy select_organization on public.organizations
  for select to authenticated
  using (
    owner_id = (select auth.uid())
    or private.can_read_organization(id)
  );
