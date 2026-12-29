export type Business = {
  id: string
  name: string
  plan: string
  sales: number
  openOrders: number
  staff: number
  billingStatus: string
  companyId?: string
  company?: string
  retailCategory?: string | null
}

export function presentBusiness(row: { slug: string; name: string; retail_category?: string | null }): Business {
  return {
    id: row.slug,
    name: row.name,
    plan: "Business",
    sales: 0,
    openOrders: 0,
    staff: 1,
    billingStatus: "Current",
    retailCategory: row.retail_category ?? null,
  }
}

export function slugFromName(name: string) {
  const base = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
  return base && base !== "demo" ? base : "business"
}

export function formatMoney(value: number, currency = "MVR") {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency || "MVR",
    maximumFractionDigits: 0,
  }).format(value)
}
