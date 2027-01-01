import { AnalyticsError, AnalyticsFrame, AnalyticsMissing } from "@/components/analytics/analytics-frame"
import { CustomersDesk } from "@/components/analytics/customers-desk"
import { HourlyDesk } from "@/components/analytics/hourly-desk"
import { InventoryDesk } from "@/components/analytics/inventory-desk"
import { PaymentsDesk } from "@/components/analytics/payments-desk"
import { RankedDesk, type RankedRow } from "@/components/analytics/ranked-desk"
import { StaffDesk } from "@/components/analytics/staff-desk"
import { SummaryDesk, type AnalyticsSummary } from "@/components/analytics/summary-desk"
import { analyticsArgs, loadAnalyticsContext } from "@/lib/analytics-load"
import type { AnalyticsSearch } from "@/lib/analytics-range"
import { previewDeskRoot } from "@/lib/preview/request"
import { createClient } from "@/lib/supabase/server"

export type AnalyticsView =
  | "summary"
  | "products"
  | "brands"
  | "categories"
  | "suppliers"
  | "customers"
  | "inventory"
  | "payments"
  | "staff"
  | "hourly"
  | "locations"

const copy: Record<AnalyticsView, { title: string; description: string }> = {
  summary: { title: "Summary", description: "Revenue, profit, and sales for this business." },
  products: { title: "Products", description: "Sales, cost, and margin by product." },
  brands: { title: "Brands", description: "Sales, cost, and margin by brand." },
  categories: { title: "Categories", description: "Sales, cost, and margin by category." },
  suppliers: { title: "Suppliers", description: "Sales, cost, and margin by supplier." },
  customers: { title: "Customers", description: "Spend, visits, and new versus returning customers." },
  inventory: { title: "Inventory", description: "Stock value, sell-through, and sitting stock." },
  payments: { title: "Payments", description: "Collections and refunds by tender." },
  staff: { title: "Staff", description: "Sales, voids, and register sessions by cashier." },
  hourly: { title: "Hourly", description: "Sales by hour and weekday." },
  locations: { title: "Locations", description: "Sales, tickets, and profit by outlet." },
}

function asNumber(value: unknown) {
  const amount = Number(value)
  return Number.isFinite(amount) ? amount : 0
}

function rankedRows(rows: RankedRow[] | null): RankedRow[] {
  return (rows ?? []).map((row) => ({
    id: row.id,
    name: row.name.replaceAll("_", " "),
    quantity: asNumber(row.quantity),
    sales: asNumber(row.sales),
    cost: asNumber(row.cost),
    profit: asNumber(row.profit),
    margin: asNumber(row.margin),
    tickets: asNumber(row.tickets),
  }))
}

export async function AnalyticsScreen({
  businessKey,
  search,
  view,
}: {
  businessKey: string
  search: AnalyticsSearch
  view: AnalyticsView
}) {
  const context = await loadAnalyticsContext(businessKey, search)
  if (!context) return <AnalyticsMissing />
  const supabase = await createClient()
  const args = analyticsArgs(context)
  const page = copy[view]

  const frame = (children: React.ReactNode) => (
    <AnalyticsFrame
      title={page.title}
      description={page.description}
      range={context.range}
      timezone={context.timezone}
      places={context.places}
    >
      {children}
    </AnalyticsFrame>
  )

  if (view === "summary") {
    const [summaryRes, dailyRes] = await Promise.all([
      supabase.rpc("analytics_summary", args),
      supabase.rpc("analytics_daily", args),
    ])
    if (summaryRes.error || dailyRes.error) {
      return frame(<AnalyticsError message={summaryRes.error?.message || dailyRes.error?.message || "Could not load analytics."} />)
    }
    const summary = (summaryRes.data?.[0] ?? null) as AnalyticsSummary | null
    if (!summary) return frame(<AnalyticsError message="Could not load analytics." />)
    return frame(
      <SummaryDesk
        summary={summary}
        daily={(dailyRes.data ?? []).map((row) => ({
          day: row.day,
          revenue: asNumber(row.revenue),
          sales: asNumber(row.sales),
          cost: asNumber(row.cost),
          profit: asNumber(row.profit),
          tax: asNumber(row.tax),
          discount: asNumber(row.discount),
          tickets: asNumber(row.tickets),
        }))}
        currency={context.currency}
        from={context.range.from}
        to={context.range.to}
      />,
    )
  }

  if (view === "inventory") {
    const result = await supabase.rpc("analytics_inventory", args)
    if (result.error) return frame(<AnalyticsError message={result.error.message} />)
    return frame(<InventoryDesk rows={result.data ?? []} currency={context.currency} />)
  }

  if (view === "staff") {
    const result = await supabase.rpc("analytics_staff", args)
    if (result.error) return frame(<AnalyticsError message={result.error.message} />)
    return frame(<StaffDesk rows={result.data ?? []} currency={context.currency} />)
  }

  if (view === "hourly") {
    const [hourlyRes, heatmapRes] = await Promise.all([
      supabase.rpc("analytics_hourly", args),
      supabase.rpc("analytics_heatmap", args),
    ])
    if (hourlyRes.error || heatmapRes.error) {
      return frame(<AnalyticsError message={hourlyRes.error?.message || heatmapRes.error?.message || "Could not load analytics."} />)
    }
    return frame(<HourlyDesk hourly={hourlyRes.data ?? []} heatmap={heatmapRes.data ?? []} currency={context.currency} />)
  }

  if (view === "payments") {
    const [rankedRes, dailyRes] = await Promise.all([
      supabase.rpc("analytics_ranked", { ...args, p_dimension: "payment" }),
      supabase.rpc("analytics_payment_daily", args),
    ])
    if (rankedRes.error || dailyRes.error) {
      return frame(<AnalyticsError message={rankedRes.error?.message || dailyRes.error?.message || "Could not load analytics."} />)
    }
    return frame(
      <PaymentsDesk
        rows={rankedRows(rankedRes.data)}
        daily={(dailyRes.data ?? []).map((row) => ({
          day: row.day,
          collected: asNumber(row.collected),
          refunded: asNumber(row.refunded),
          net: asNumber(row.net),
          payments: asNumber(row.payments),
        }))}
        currency={context.currency}
      />,
    )
  }

  if (view === "customers") {
    const [rankedRes, mixRes] = await Promise.all([
      supabase.rpc("analytics_ranked", { ...args, p_dimension: "customer" }),
      supabase.rpc("analytics_customers", args),
    ])
    if (rankedRes.error || mixRes.error) {
      return frame(<AnalyticsError message={rankedRes.error?.message || mixRes.error?.message || "Could not load analytics."} />)
    }
    const mix = mixRes.data?.[0] ?? {
      named_customers: 0,
      walk_in_tickets: 0,
      new_customers: 0,
      returning_customers: 0,
      avg_ticket: 0,
    }
    return frame(
      <CustomersDesk
        rows={rankedRows(rankedRes.data)}
        mix={mix}
        currency={context.currency}
        crmBase={`${await previewDeskRoot()}/${context.slug}/crm`}
      />,
    )
  }

  const dimension =
    view === "products"
      ? "product"
      : view === "brands"
        ? "brand"
        : view === "categories"
          ? "category"
          : view === "suppliers"
            ? "supplier"
            : "location"
  const result = await supabase.rpc("analytics_ranked", { ...args, p_dimension: dimension })
  if (result.error) return frame(<AnalyticsError message={result.error.message} />)
  const noun =
    view === "locations"
      ? "Location"
      : view === "categories"
        ? "Category"
        : view === "products"
          ? "Product"
          : view === "brands"
            ? "Brand"
            : "Supplier"
  return frame(
    <RankedDesk
      rows={rankedRows(result.data)}
      currency={context.currency}
      noun={noun}
      csvName={`${view}-analytics.csv`}
    />,
  )
}
