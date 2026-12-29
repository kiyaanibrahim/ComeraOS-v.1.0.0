-- POS wrappers run as the signed-in user, so the private IMEI helpers they call
-- must be executable by authenticated.

grant execute on function private.imei_list(text[]) to authenticated;
grant execute on function private.product_tracks_imei(uuid, uuid) to authenticated;
grant execute on function private.assert_sale_imeis(uuid, uuid, jsonb) to authenticated;
grant execute on function private.mark_sale_imeis(uuid, uuid, jsonb) to authenticated;
grant execute on function private.normalize_imei(text) to authenticated;
