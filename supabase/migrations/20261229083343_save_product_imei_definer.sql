-- Apply the IMEI flag as definer so the invoker wrapper can set it after insert.

create or replace function private.apply_product_track_imei(
  p_business_id uuid,
  p_product_id uuid,
  p_track_imei boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if not p_track_imei then
    return;
  end if;
  update public.products as product
  set track_imei = true
  where product.business_id = p_business_id
    and (product.id = p_product_id or product.parent_id = p_product_id);
end;
$fn$;

create or replace function public.save_product(p_business_id uuid, p_payload jsonb)
returns jsonb
language plpgsql
security invoker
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
  return v_result;
end;
$fn$;

revoke all on function private.apply_product_track_imei(uuid, uuid, boolean) from public, anon, authenticated;
revoke all on function public.save_product(uuid, jsonb) from public, anon;
grant execute on function public.save_product(uuid, jsonb) to authenticated, service_role;
