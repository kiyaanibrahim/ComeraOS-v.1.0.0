export const homeWidgetIds = ["registers", "net", "today", "month", "stock", "top"] as const

export type HomeWidgetId = (typeof homeWidgetIds)[number]
export type HomeWidgetColumn = "full" | "main" | "side"
export type HomeWidgetPlacement = { id: HomeWidgetId; column: HomeWidgetColumn }

export const homeWidgetLabels: Record<HomeWidgetId, string> = {
  registers: "Registers",
  net: "Net sales",
  today: "Today so far",
  month: "This month",
  stock: "Stock and buying",
  top: "Top selling products",
}

export const defaultHomeWidgets: HomeWidgetPlacement[] = [
  { id: "registers", column: "full" },
  { id: "net", column: "main" },
  { id: "today", column: "side" },
  { id: "month", column: "main" },
  { id: "stock", column: "side" },
  { id: "top", column: "main" },
]

export function isHomeWidgetId(value: string): value is HomeWidgetId {
  return (homeWidgetIds as readonly string[]).includes(value)
}

export function parseHomeWidgets(value: unknown): HomeWidgetPlacement[] | null {
  if (!Array.isArray(value)) return null
  const seen = new Set<HomeWidgetId>()
  const next: HomeWidgetPlacement[] = []
  for (const item of value) {
    if (!item || typeof item !== "object") return null
    const id = "id" in item ? item.id : null
    const column = "column" in item ? item.column : null
    if (typeof id !== "string" || !isHomeWidgetId(id) || seen.has(id)) return null
    if (id === "registers") {
      if (column !== "full") return null
    } else if (column !== "main" && column !== "side") {
      return null
    }
    seen.add(id)
    next.push({ id, column: column as HomeWidgetColumn })
  }
  return next
}

export function defaultPlacement(id: HomeWidgetId): HomeWidgetPlacement {
  return defaultHomeWidgets.find((item) => item.id === id) ?? { id, column: id === "registers" ? "full" : "main" }
}

export function migrateLocalWidgets(saved: string | null): HomeWidgetPlacement[] {
  if (!saved) return defaultHomeWidgets
  try {
    const parsed = JSON.parse(saved) as { id?: string; column?: string }[]
    if (!Array.isArray(parsed)) return defaultHomeWidgets
    const seen = new Set<HomeWidgetId>()
    const sales: HomeWidgetPlacement[] = []
    for (const item of parsed) {
      if (!item || typeof item.id !== "string" || !isHomeWidgetId(item.id) || item.id === "registers" || seen.has(item.id)) continue
      if (item.column !== "main" && item.column !== "side") continue
      seen.add(item.id)
      sales.push({ id: item.id, column: item.column })
    }
    for (const item of defaultHomeWidgets) {
      if (item.id !== "registers" && !seen.has(item.id)) sales.push(item)
    }
    return [{ id: "registers", column: "full" }, ...sales]
  } catch {
    return defaultHomeWidgets
  }
}

export function widgetNeeds(widgets: HomeWidgetPlacement[]) {
  const ids = new Set(widgets.map((item) => item.id))
  return {
    orders: ids.has("registers") || ids.has("net") || ids.has("today") || ids.has("month") || ids.has("top"),
    returns: ids.has("net") || ids.has("month"),
    credit: ids.has("today"),
    lines: ids.has("month") || ids.has("top"),
    catalog: ids.has("top"),
    stock: ids.has("stock"),
    registers: ids.has("registers"),
  }
}
