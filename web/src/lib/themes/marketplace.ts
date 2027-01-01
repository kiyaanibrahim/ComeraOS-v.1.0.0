export type ThemePreview = {
  background?: string
  foreground?: string
  accent?: string
}

export type MarketplaceTheme = {
  id: string
  slug: string
  name: string
  description: string
  preview: ThemePreview
  price: number
  currency: string
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

export function parseMarketplaceTheme(value: unknown): MarketplaceTheme | null {
  const row = asRecord(value)
  if (!row || typeof row.id !== "string" || typeof row.slug !== "string") return null
  const preview = asRecord(row.preview) ?? {}
  return {
    id: row.id,
    slug: row.slug,
    name: typeof row.name === "string" ? row.name : row.slug,
    description: typeof row.description === "string" ? row.description : "",
    preview: {
      background: typeof preview.background === "string" ? preview.background : undefined,
      foreground: typeof preview.foreground === "string" ? preview.foreground : undefined,
      accent: typeof preview.accent === "string" ? preview.accent : undefined,
    },
    price: Number(row.price) || 0,
    currency: typeof row.currency === "string" && row.currency ? row.currency : "MVR",
  }
}

export function parseMarketplaceThemes(value: unknown): MarketplaceTheme[] {
  return Array.isArray(value) ? value.flatMap((item) => {
    const theme = parseMarketplaceTheme(item)
    return theme ? [theme] : []
  }) : []
}

export function themePriceLabel(theme: MarketplaceTheme) {
  if (theme.price <= 0) return "Free"
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: theme.currency || "MVR",
    maximumFractionDigits: 0,
  }).format(theme.price)
}
