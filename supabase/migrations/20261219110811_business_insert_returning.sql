-- INSERT ... RETURNING applies the select policy to the new row.
-- is_business_member looks up membership created by the bootstrap trigger,
-- and that lookup cannot see the new business while the insert is returning.
-- The owner check reads owner_id from the new row itself.

drop policy if exists select_business on public.businesses;

create policy select_business on public.businesses
  for select to authenticated
  using (
    owner_id = (select auth.uid())
    or private.is_business_member(id)
    or ((portfolio_id is not null) and private.is_portfolio_member(portfolio_id))
    or (select private.is_platform_operator())
  );
