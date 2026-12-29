-- save_product is the public wrapper. It must run as definer so it can apply
-- track_imei and track_expiry after insert. Membership is still checked inside
-- private.save_product.

create or replace function public.save_product(p_business_id uuid, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_result jsonb;
begin
  v_result := private.save_product(p_business_id, p_payload);
  perform private.apply_product_track_imei(
    p_business_id,
    (v_result->>'id')::uuid,
    coalesce((p_payload->>'track_imei')::boolean, false)
  );
  perform private.apply_product_track_expiry(
    p_business_id,
    (v_result->>'id')::uuid,
    coalesce((p_payload->>'track_expiry')::boolean, false)
  );
  return v_result;
end;
$fn$;

revoke all on function public.save_product(uuid, jsonb) from public, anon;
grant execute on function public.save_product(uuid, jsonb) to authenticated, service_role;
