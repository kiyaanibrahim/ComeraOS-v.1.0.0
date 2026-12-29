-- Sale and return wrappers must write product_imeis as definer, because
-- authenticated only has select on that table.

alter function public.complete_pos_sale(uuid, uuid, jsonb, text, numeric, text, uuid, numeric, uuid, jsonb, text)
  security definer;

alter function public.return_pos_sale(uuid, uuid, jsonb)
  security definer;

alter function private.assert_sale_imeis(uuid, uuid, jsonb)
  security definer;

alter function private.mark_sale_imeis(uuid, uuid, jsonb)
  security definer;
