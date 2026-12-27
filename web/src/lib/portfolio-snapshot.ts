export type PortfolioBusiness = {
  id: string
  name: string
  slug: string
  industryId: string | null
  timezone: string
  currency: string
}

export type PortfolioCompany = {
  id: string
  name: string
  kind: string
  ownerId: string
  plan: string
  businesses: PortfolioBusiness[]
}

export type PortfolioPlace = {
  id: string
  business_id: string
  name: string
  kind: string
  is_active: boolean
}

export type PortfolioMember = {
  user_id: string
  business_id: string
}

export type PortfolioSale = {
  id: string
  business_id: string
  location_id: string | null
  register_id: string | null
  total: number
  created_at: string
  customer_id: string | null
}

export type PortfolioReturn = {
  business_id: string
  order_id: string
  amount: number
  created_at: string
}

export type PortfolioSnapshot = {
  displayName: string
  companies: PortfolioCompany[]
  places: PortfolioPlace[]
  members: PortfolioMember[]
  registerIds: string[]
  registerOpened: Record<string, string>
  sales: PortfolioSale[]
  returns: PortfolioReturn[]
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function asList(value: unknown) {
  return Array.isArray(value) ? value : []
}

export function parsePortfolioSnapshot(value: unknown): PortfolioSnapshot | null {
  const row = asRecord(value)
  if (!row) return null
  const companies = asList(row.companies).flatMap((item) => {
    const company = asRecord(item)
    if (!company || typeof company.id !== "string") return []
    const businesses = asList(company.businesses).flatMap((entry) => {
      const business = asRecord(entry)
      if (!business || typeof business.id !== "string" || typeof business.slug !== "string") return []
      return [{
        id: business.id,
        name: typeof business.name === "string" ? business.name : "",
        slug: business.slug,
        industryId: typeof business.industry_id === "string" ? business.industry_id : null,
        timezone: typeof business.timezone === "string" && business.timezone ? business.timezone : "Indian/Maldives",
        currency: typeof business.currency === "string" && business.currency ? business.currency : "MVR",
      }]
    })
    return [{
      id: company.id,
      name: typeof company.name === "string" ? company.name : "",
      kind: typeof company.kind === "string" ? company.kind : "",
      ownerId: typeof company.owner_id === "string" ? company.owner_id : "",
      plan: typeof company.plan === "string" ? company.plan : "",
      businesses,
    }]
  })
  const places = asList(row.places).flatMap((item) => {
    const place = asRecord(item)
    if (!place || typeof place.id !== "string" || typeof place.business_id !== "string") return []
    return [{
      id: place.id,
      business_id: place.business_id,
      name: typeof place.name === "string" ? place.name : "",
      kind: typeof place.kind === "string" ? place.kind : "",
      is_active: Boolean(place.is_active),
    }]
  })
  const members = asList(row.members).flatMap((item) => {
    const member = asRecord(item)
    if (!member || typeof member.user_id !== "string" || typeof member.business_id !== "string") return []
    return [{ user_id: member.user_id, business_id: member.business_id }]
  })
  const sales = asList(row.sales).flatMap((item) => {
    const sale = asRecord(item)
    if (!sale || typeof sale.id !== "string" || typeof sale.business_id !== "string") return []
    return [{
      id: sale.id,
      business_id: sale.business_id,
      location_id: typeof sale.location_id === "string" ? sale.location_id : null,
      register_id: typeof sale.register_id === "string" ? sale.register_id : null,
      total: Number(sale.total) || 0,
      created_at: typeof sale.created_at === "string" ? sale.created_at : "",
      customer_id: typeof sale.customer_id === "string" ? sale.customer_id : null,
    }]
  })
  const returns = asList(row.returns).flatMap((item) => {
    const entry = asRecord(item)
    if (!entry || typeof entry.business_id !== "string" || typeof entry.order_id !== "string") return []
    return [{
      business_id: entry.business_id,
      order_id: entry.order_id,
      amount: Number(entry.amount) || 0,
      created_at: typeof entry.created_at === "string" ? entry.created_at : "",
    }]
  })
  const opened = asRecord(row.register_opened) ?? {}
  const registerOpened = Object.fromEntries(
    Object.entries(opened).flatMap(([key, value]) => (typeof value === "string" ? [[key, value]] : [])),
  )
  return {
    displayName: typeof row.display_name === "string" ? row.display_name.trim() : "",
    companies,
    places,
    members,
    registerIds: asList(row.register_ids).filter((id): id is string => typeof id === "string"),
    registerOpened,
    sales,
    returns,
  }
}
