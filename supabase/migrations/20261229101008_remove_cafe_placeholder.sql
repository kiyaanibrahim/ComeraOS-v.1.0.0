-- Remove unused Restaurants/Cafe placeholder industries.
-- Keep any row that still has businesses.

delete from public.company_industries as industry
where lower(btrim(industry.name)) = 'restaurants/cafe'
  and not exists (
    select 1
    from public.businesses as business
    where business.industry_id = industry.id
  );
