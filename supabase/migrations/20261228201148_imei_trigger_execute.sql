-- Category and product writes run IMEI triggers as the signed-in staff member.
-- Those triggers call private.category_tracks_imei, so staff need execute on that helper.
-- The function stays in private and off the Data API.

grant execute on function private.category_tracks_imei(uuid, uuid) to authenticated;
