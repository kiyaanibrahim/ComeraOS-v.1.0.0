-- Company and business name triggers call this helper as the signed-in user.
grant execute on function private.unique_name_key(text) to authenticated;
