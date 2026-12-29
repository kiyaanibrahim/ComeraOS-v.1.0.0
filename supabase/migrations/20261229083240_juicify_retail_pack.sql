-- JUICIFY was copied back to electronics when Dream Pvt Ltd was marked
-- electronics. Packs are per business; juice is base retail.

update public.businesses
set retail_category = 'retail'
where slug = 'juicify-2'
  and retail_category is distinct from 'retail';

delete from public.categories as category
using public.businesses as business
where category.business_id = business.id
  and business.slug = 'juicify-2'
  and category.slug = 'electronics'
  and category.tracks_imei
  and not exists (
    select 1
    from public.products as product
    where product.category_id = category.id
  );
