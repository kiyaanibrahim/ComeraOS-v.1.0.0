update public.locations as warehouse
set address = store.address
from public.locations as store
where warehouse.parent_store_id = store.id
  and warehouse.kind = 'warehouse'
  and warehouse.address is distinct from store.address;
