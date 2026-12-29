export type OfflineTender = {
  method: "cash" | "card" | "bank_transfer" | "on_account"
  amount: number
  tendered?: number
  external_ref?: string
}

export type QueuedSale = {
  id: string
  businessId: string
  registerId: string
  lines: { product_id: string; quantity: number }[]
  tenders: OfflineTender[]
  notes: string | null
  customerId: string | null
  discount: number
  draftId: string | null
  createdAt: string
}

const queueKey = (businessId: string) => `comera.offline.sales.${businessId}`

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback
  try {
    const raw = window.localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

export function readQueue(businessId: string) {
  return readJson<QueuedSale[]>(queueKey(businessId), [])
}

export function writeQueue(businessId: string, sales: QueuedSale[]) {
  window.localStorage.setItem(queueKey(businessId), JSON.stringify(sales))
}

export function enqueueSale(sale: QueuedSale) {
  const current = readQueue(sale.businessId)
  writeQueue(sale.businessId, [...current, sale])
}

export function dropQueued(businessId: string, id: string) {
  writeQueue(
    businessId,
    readQueue(businessId).filter((sale) => sale.id !== id),
  )
}

export type CatalogCache = {
  products: unknown[]
  customers: unknown[]
  balances: unknown[]
  categories: unknown[]
  registers: unknown[]
  locations: unknown[]
  bundles: unknown[]
  batches?: unknown[]
  taxRate: number
  sellBelowZero: boolean
  acceptCash: boolean
  acceptCard: boolean
  acceptBank: boolean
  creditEnabled?: boolean
  defaultCreditLimit?: number
  maxCreditLimit?: number
}

const catalogKey = (businessId: string) => `comera.offline.catalog.${businessId}`

export function writeCatalog(businessId: string, catalog: CatalogCache) {
  window.localStorage.setItem(catalogKey(businessId), JSON.stringify(catalog))
}

export function readCatalog(businessId: string) {
  return readJson<CatalogCache | null>(catalogKey(businessId), null)
}
