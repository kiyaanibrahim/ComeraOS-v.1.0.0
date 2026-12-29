export type StockLocation = {
  id: string
  name: string
  kind: string
  parent_store_id?: string | null
}

export function stockLocations<T extends StockLocation>(locations: T[]) {
  const attachedStores = new Set(
    locations.filter((location) => location.kind === "warehouse" && location.parent_store_id).map((location) => location.parent_store_id),
  )
  return locations.filter((location) => {
    if (location.kind === "warehouse") return true
    if (location.kind === "store" || location.kind === "site") return !attachedStores.has(location.id)
    return false
  })
}
