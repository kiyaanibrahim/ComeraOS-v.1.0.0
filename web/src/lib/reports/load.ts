import { reportBySlug, type ReportDef } from "@/lib/reports/catalog"
import { asNumber, fetchAll } from "@/lib/reports/query"
import { parseReportRange, todayInZone, zonedBounds, type ReportRange, type ReportSearch } from "@/lib/reports/range"
import { loadBusinessRecord } from "@/lib/load-business"
import { money, quantity, statusLabel } from "@/lib/flow/format"
import { dayInZone, formatInZone } from "@/lib/zoned-time"
import { createClient } from "@/lib/supabase/server"
import type { Database } from "@/lib/supabase/database.types"

type Client = Awaited<ReturnType<typeof createClient>>

export type ReportColumn = { key: string; label: string; align?: "right" }
export type ReportKpi = { label: string; value: string }
export type ReportResult = {
  kpis: ReportKpi[]
  columns: ReportColumn[]
  rows: Record<string, string>[]
  csv: string[][]
  empty: string
}

export type ReportContext = {
  businessId: string
  slug: string
  name: string
  currency: string
  timezone: string
  places: { id: string; name: string }[]
  range: ReportRange
  report: ReportDef & { group: string }
}

type OrderRow = Database["public"]["Tables"]["orders"]["Row"]
type LineRow = Database["public"]["Tables"]["order_lines"]["Row"]
type BillRow = Database["public"]["Tables"]["bills"]["Row"]
type PayRow = Database["public"]["Tables"]["payments"]["Row"]
type ProductRow = Pick<
  Database["public"]["Tables"]["products"]["Row"],
  "id" | "sku" | "name" | "cost" | "price" | "reorder_level" | "company_reorder_level" | "category_id" | "brand_id" | "status" | "track_inventory"
>
type MoveRow = Database["public"]["Tables"]["inventory_movements"]["Row"]
type BatchRow = Database["public"]["Tables"]["batches"]["Row"]
type BalanceRow = Database["public"]["Tables"]["inventory_balances"]["Row"]
type SessionRow = Database["public"]["Tables"]["register_sessions"]["Row"]
type ShipmentRow = Database["public"]["Tables"]["shipments"]["Row"]
type ShipmentLineRow = Database["public"]["Tables"]["shipment_lines"]["Row"]
type PurchaseRow = Database["public"]["Tables"]["purchase_orders"]["Row"]

function n(value: unknown) {
  return asNumber(value)
}

function inLocation<T extends { location_id?: string | null }>(rows: T[], location: string | null) {
  if (!location) return rows
  return rows.filter((row) => row.location_id === location)
}

export async function loadReportContext(businessKey: string, slug: string, search: ReportSearch): Promise<ReportContext | null> {
  const report = reportBySlug.get(slug)
  if (!report) return null
  const business = await loadBusinessRecord(businessKey)
  if (!business) return null
  const supabase = await createClient()
  const places = await supabase
    .from("locations")
    .select("id, name")
    .eq("business_id", business.id)
    .eq("is_active", true)
    .order("name")
  const timezone = business.timezone || "Indian/Maldives"
  const range = parseReportRange(search, timezone)
  const known = new Set((places.data ?? []).map((place) => place.id))
  return {
    businessId: business.id,
    slug: business.slug,
    name: business.name,
    currency: business.currency || "MVR",
    timezone,
    places: places.data ?? [],
    range: {
      ...range,
      location: range.location && known.has(range.location) ? range.location : null,
    },
    report,
  }
}

async function names(supabase: Client, businessId: string) {
  const [products, locations, customers, suppliers, registers] = await Promise.all([
    fetchAll<ProductRow>((from, to) =>
      supabase
        .from("products")
        .select("id, sku, name, cost, price, reorder_level, company_reorder_level, category_id, brand_id, status, track_inventory")
        .eq("business_id", businessId)
        .range(from, to),
    ),
    fetchAll<{ id: string; name: string }>((from, to) =>
      supabase.from("locations").select("id, name").eq("business_id", businessId).range(from, to),
    ),
    fetchAll<{ id: string; name: string; phone: string | null }>((from, to) =>
      supabase.from("customers").select("id, name, phone").eq("business_id", businessId).range(from, to),
    ),
    fetchAll<{ id: string; name: string }>((from, to) =>
      supabase.from("suppliers").select("id, name").eq("business_id", businessId).range(from, to),
    ),
    fetchAll<{ id: string; name: string; location_id: string }>((from, to) =>
      supabase.from("registers").select("id, name, location_id").eq("business_id", businessId).range(from, to),
    ),
  ])
  return {
    products: new Map(products.map((row) => [row.id, row])),
    locations: new Map(locations.map((row) => [row.id, row.name])),
    customers: new Map(customers.map((row) => [row.id, row])),
    suppliers: new Map(suppliers.map((row) => [row.id, row.name])),
    registers: new Map(registers.map((row) => [row.id, row])),
    productList: products,
  }
}

async function completedOrders(supabase: Client, context: ReportContext, from: string, to: string) {
  const bounds = zonedBounds(from, to, context.timezone)
  const orders = await fetchAll<OrderRow>((start, end) => {
    let query = supabase
      .from("orders")
      .select("*")
      .eq("business_id", context.businessId)
      .eq("status", "completed")
      .gte("created_at", bounds.start)
      .lt("created_at", bounds.end)
      .order("created_at")
      .range(start, end)
    if (context.range.location) query = query.eq("location_id", context.range.location)
    if (context.range.customer) query = query.eq("customer_id", context.range.customer)
    if (context.range.user) query = query.eq("created_by", context.range.user)
    return query
  })
  return orders
}

async function ordersByStatus(supabase: Client, context: ReportContext, status: string, from: string, to: string) {
  const bounds = zonedBounds(from, to, context.timezone)
  return fetchAll<OrderRow>((start, end) => {
    let query = supabase
      .from("orders")
      .select("*")
      .eq("business_id", context.businessId)
      .eq("status", status)
      .gte("created_at", bounds.start)
      .lt("created_at", bounds.end)
      .order("created_at")
      .range(start, end)
    if (context.range.location) query = query.eq("location_id", context.range.location)
    return query
  })
}

async function linesFor(supabase: Client, businessId: string, orderIds: string[]) {
  if (orderIds.length === 0) return [] as LineRow[]
  const rows: LineRow[] = []
  for (let index = 0; index < orderIds.length; index += 100) {
    const chunk = orderIds.slice(index, index + 100)
    rows.push(
      ...(await fetchAll<LineRow>((from, to) =>
        supabase.from("order_lines").select("*").eq("business_id", businessId).in("order_id", chunk).range(from, to),
      )),
    )
  }
  return rows
}

function table(columns: ReportColumn[], rows: Record<string, string>[], csvRows: string[][], empty: string, kpis: ReportKpi[]): ReportResult {
  return {
    kpis,
    columns,
    rows,
    csv: [columns.map((column) => column.label), ...csvRows],
    empty,
  }
}

export async function loadReport(context: ReportContext): Promise<ReportResult> {
  const supabase = await createClient()
  const lookup = await names(supabase, context.businessId)
  const cash = (value: number) => money(value, context.currency)
  const qty = (value: number) => quantity(value)
  const place = (id: string | null | undefined) => (id ? (lookup.locations.get(id) ?? "Location") : "—")
  const productName = (id: string | null | undefined) => (id ? (lookup.products.get(id)?.name ?? "Product") : "Item")
  const skuOf = (id: string | null | undefined) => (id ? (lookup.products.get(id)?.sku ?? "") : "")
  const customerName = (id: string | null | undefined) => (id ? (lookup.customers.get(id)?.name ?? "Customer") : "Walk-in")
  const stamp = (value: string) => formatInZone(value, context.timezone)
  const dayOf = (value: string) => dayInZone(value, context.timezone)
  const today = todayInZone(context.timezone)
  const from = context.report.filter === "day" || context.report.filter === "expired-from" ? context.range.day : context.range.from
  const to = context.report.filter === "day" || context.report.filter === "expired-from" ? context.range.day : context.range.to
  const productAllowed = (id: string | null | undefined) => {
    if (!id) return !context.range.category && !context.range.brand
    const product = lookup.products.get(id)
    if (!product) return false
    if (!context.range.deleted && product.status === "archived") return false
    if (context.range.category && product.category_id !== context.range.category) return false
    if (context.range.brand && product.brand_id !== context.range.brand) return false
    return true
  }

  switch (context.report.slug) {
    case "day-summary": {
      const orders = await completedOrders(supabase, context, from, to)
      const voids = await ordersByStatus(supabase, context, "void", from, to)
      const bounds = zonedBounds(from, to, context.timezone)
      const payments = await fetchAll<PayRow>((start, end) =>
        supabase
          .from("payments")
          .select("*")
          .eq("business_id", context.businessId)
          .eq("status", "succeeded")
          .gte("created_at", bounds.start)
          .lt("created_at", bounds.end)
          .range(start, end),
      )
      const orderIds = new Set(orders.map((row) => row.id))
      const dayPays = payments.filter((row) => !row.order_id || orderIds.has(row.order_id) || !context.range.location)
      const refunds = await fetchAll<{ amount: number; order_id: string }>((start, end) =>
        supabase
          .from("sale_returns")
          .select("amount, order_id")
          .eq("business_id", context.businessId)
          .gte("created_at", bounds.start)
          .lt("created_at", bounds.end)
          .range(start, end),
      )
      const refundTotal = refunds
        .filter((row) => !context.range.location || orderIds.has(row.order_id))
        .reduce((sum, row) => sum + n(row.amount), 0)
      const sessions = await fetchAll<SessionRow>((start, end) =>
        supabase
          .from("register_sessions")
          .select("*")
          .eq("business_id", context.businessId)
          .gte("opened_at", bounds.start)
          .lt("opened_at", bounds.end)
          .range(start, end),
      )
      const locationRegisters = new Set(
        [...lookup.registers.values()]
          .filter((row) => !context.range.location || row.location_id === context.range.location)
          .map((row) => row.id),
      )
      const daySessions = sessions.filter((row) => locationRegisters.has(row.register_id))
      const gross = orders.reduce((sum, row) => sum + n(row.subtotal), 0)
      const discount = orders.reduce((sum, row) => sum + n(row.discount), 0)
      const tax = orders.reduce((sum, row) => sum + n(row.tax), 0)
      const net = orders.reduce((sum, row) => sum + n(row.total), 0) - refundTotal
      const byMethod = new Map<string, number>()
      for (const row of dayPays) {
        if (context.range.location && row.order_id && !orderIds.has(row.order_id)) continue
        byMethod.set(row.method, (byMethod.get(row.method) ?? 0) + n(row.amount))
      }
      const columns: ReportColumn[] = [
        { key: "section", label: "Section" },
        { key: "name", label: "Name" },
        { key: "detail", label: "Detail" },
        { key: "amount", label: "Amount", align: "right" },
      ]
      const rows: Record<string, string>[] = [
        { section: "Sales", name: "Bills", detail: String(orders.length), amount: cash(net) },
        { section: "Sales", name: "Gross", detail: "", amount: cash(gross) },
        { section: "Sales", name: "Discount", detail: "", amount: cash(discount) },
        { section: "Sales", name: "Tax", detail: "", amount: cash(tax) },
        { section: "Sales", name: "Refunds", detail: "", amount: cash(refundTotal) },
        { section: "Sales", name: "Voids", detail: String(voids.length), amount: cash(voids.reduce((sum, row) => sum + n(row.total), 0)) },
        ...[...byMethod.entries()].map(([method, amount]) => ({
          section: "Payments",
          name: statusLabel(method),
          detail: "",
          amount: cash(amount),
        })),
        ...daySessions.map((row) => ({
          section: "Register",
          name: lookup.registers.get(row.register_id)?.name ?? "Register",
          detail: `${statusLabel(row.status)} · ${stamp(row.opened_at)}${row.closed_at ? ` – ${stamp(row.closed_at)}` : ""}`,
          amount: cash(n(row.closing_cash ?? row.expected_cash ?? row.opening_cash)),
        })),
      ]
      return table(
        columns,
        rows,
        rows.map((row) => [row.section, row.name, row.detail, row.amount]),
        "No sales, payments, or register sessions for this day.",
        [
          { label: "Bills", value: String(orders.length) },
          { label: "Net sales", value: cash(net) },
          { label: "Tax", value: cash(tax) },
          { label: "Refunds", value: cash(refundTotal) },
        ],
      )
    }
    case "product-sales": {
      const orders = await completedOrders(supabase, context, from, to)
      const lines = await linesFor(
        supabase,
        context.businessId,
        orders.map((row) => row.id),
      )
      const grouped = new Map<string, { sku: string; name: string; qty: number; sales: number; cost: number }>()
      for (const line of lines) {
        const key = line.product_id ?? line.description
        const current = grouped.get(key) ?? {
          sku: skuOf(line.product_id),
          name: line.product_id ? productName(line.product_id) : line.description,
          qty: 0,
          sales: 0,
          cost: 0,
        }
        current.qty += n(line.quantity)
        current.sales += n(line.line_total)
        current.cost += n(line.unit_cost) * n(line.quantity)
        grouped.set(key, current)
      }
      const items = [...grouped.values()].sort((a, b) => b.sales - a.sales)
      const columns: ReportColumn[] = [
        { key: "sku", label: "SKU" },
        { key: "name", label: "Product" },
        { key: "qty", label: "Qty", align: "right" },
        { key: "sales", label: "Sales", align: "right" },
        { key: "cost", label: "Cost", align: "right" },
        { key: "profit", label: "Profit", align: "right" },
      ]
      const rows = items.map((row) => ({
        sku: row.sku,
        name: row.name,
        qty: qty(row.qty),
        sales: cash(row.sales),
        cost: cash(row.cost),
        profit: cash(row.sales - row.cost),
      }))
      return table(
        columns,
        rows,
        items.map((row) => [row.sku, row.name, String(row.qty), String(row.sales), String(row.cost), String(row.sales - row.cost)]),
        "No product sales in this period.",
        [
          { label: "Products", value: String(items.length) },
          { label: "Quantity", value: qty(items.reduce((sum, row) => sum + row.qty, 0)) },
          { label: "Sales", value: cash(items.reduce((sum, row) => sum + row.sales, 0)) },
        ],
      )
    }
    case "period-sales": {
      const orders = await completedOrders(supabase, context, from, to)
      const bounds = zonedBounds(from, to, context.timezone)
      const refunds = await fetchAll<{ amount: number; created_at: string; order_id: string }>((start, end) =>
        supabase
          .from("sale_returns")
          .select("amount, created_at, order_id")
          .eq("business_id", context.businessId)
          .gte("created_at", bounds.start)
          .lt("created_at", bounds.end)
          .range(start, end),
      )
      const orderIds = new Set(orders.map((row) => row.id))
      const byDay = new Map<string, { bills: number; gross: number; discount: number; tax: number; refunds: number; net: number }>()
      for (const order of orders) {
        const day = dayOf(order.created_at)
        const current = byDay.get(day) ?? { bills: 0, gross: 0, discount: 0, tax: 0, refunds: 0, net: 0 }
        current.bills += 1
        current.gross += n(order.subtotal)
        current.discount += n(order.discount)
        current.tax += n(order.tax)
        current.net += n(order.total)
        byDay.set(day, current)
      }
      for (const refund of refunds) {
        if (context.range.location && !orderIds.has(refund.order_id)) continue
        const day = dayOf(refund.created_at)
        const current = byDay.get(day) ?? { bills: 0, gross: 0, discount: 0, tax: 0, refunds: 0, net: 0 }
        current.refunds += n(refund.amount)
        current.net -= n(refund.amount)
        byDay.set(day, current)
      }
      const items = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b))
      const columns: ReportColumn[] = [
        { key: "day", label: "Date" },
        { key: "bills", label: "Bills", align: "right" },
        { key: "gross", label: "Gross", align: "right" },
        { key: "discount", label: "Discount", align: "right" },
        { key: "tax", label: "Tax", align: "right" },
        { key: "refunds", label: "Refunds", align: "right" },
        { key: "net", label: "Net", align: "right" },
      ]
      const rows = items.map(([day, row]) => ({
        day,
        bills: String(row.bills),
        gross: cash(row.gross),
        discount: cash(row.discount),
        tax: cash(row.tax),
        refunds: cash(row.refunds),
        net: cash(row.net),
      }))
      return table(
        columns,
        rows,
        items.map(([day, row]) => [day, String(row.bills), String(row.gross), String(row.discount), String(row.tax), String(row.refunds), String(row.net)]),
        "No sales in this period.",
        [
          { label: "Days", value: String(items.length) },
          { label: "Bills", value: String(orders.length) },
          { label: "Net sales", value: cash(items.reduce((sum, [, row]) => sum + row.net, 0)) },
        ],
      )
    }
    case "customer-sales": {
      const orders = await completedOrders(supabase, context, from, to)
      const grouped = new Map<string, { name: string; bills: number; sales: number; tax: number }>()
      for (const order of orders) {
        const key = order.customer_id ?? "walk-in"
        const current = grouped.get(key) ?? { name: customerName(order.customer_id), bills: 0, sales: 0, tax: 0 }
        current.bills += 1
        current.sales += n(order.total)
        current.tax += n(order.tax)
        grouped.set(key, current)
      }
      const items = [...grouped.values()].sort((a, b) => b.sales - a.sales)
      const columns: ReportColumn[] = [
        { key: "name", label: "Customer" },
        { key: "bills", label: "Bills", align: "right" },
        { key: "tax", label: "Tax", align: "right" },
        { key: "sales", label: "Sales", align: "right" },
      ]
      const rows = items.map((row) => ({
        name: row.name,
        bills: String(row.bills),
        tax: cash(row.tax),
        sales: cash(row.sales),
      }))
      return table(
        columns,
        rows,
        items.map((row) => [row.name, String(row.bills), String(row.tax), String(row.sales)]),
        "No customer sales in this period.",
        [
          { label: "Customers", value: String(items.length) },
          { label: "Sales", value: cash(items.reduce((sum, row) => sum + row.sales, 0)) },
        ],
      )
    }
    case "outstanding-bills": {
      const bills = await fetchAll<BillRow>((start, end) =>
        supabase.from("bills").select("*").eq("business_id", context.businessId).eq("status", "open").order("created_at").range(start, end),
      )
      const orders = await fetchAll<Pick<OrderRow, "id" | "location_id" | "number" | "created_at">>((start, end) =>
        supabase.from("orders").select("id, location_id, number, created_at").eq("business_id", context.businessId).range(start, end),
      )
      const orderMap = new Map(orders.map((row) => [row.id, row]))
      const items = bills.filter((bill) => {
        if (context.range.customer && bill.customer_id !== context.range.customer) return false
        if (!context.range.location) return true
        const order = bill.order_id ? orderMap.get(bill.order_id) : null
        return order?.location_id === context.range.location
      })
      const columns: ReportColumn[] = [
        { key: "number", label: "Bill" },
        { key: "customer", label: "Customer" },
        { key: "location", label: "Outlet" },
        { key: "issued", label: "Issued" },
        { key: "total", label: "Outstanding", align: "right" },
      ]
      const rows = items.map((bill) => {
        const order = bill.order_id ? orderMap.get(bill.order_id) : null
        return {
          number: bill.number,
          customer: customerName(bill.customer_id),
          location: place(order?.location_id),
          issued: stamp(bill.issued_at ?? bill.created_at),
          total: cash(n(bill.total)),
        }
      })
      return table(
        columns,
        rows,
        items.map((bill) => {
          const order = bill.order_id ? orderMap.get(bill.order_id) : null
          return [bill.number, customerName(bill.customer_id), place(order?.location_id), bill.issued_at ?? bill.created_at, String(bill.total)]
        }),
        "No outstanding credit bills.",
        [
          { label: "Bills", value: String(items.length) },
          { label: "Outstanding", value: cash(items.reduce((sum, row) => sum + n(row.total), 0)) },
        ],
      )
    }
    case "sales-void": {
      const orders = await ordersByStatus(supabase, context, "void", from, to)
      const columns: ReportColumn[] = [
        { key: "number", label: "Invoice" },
        { key: "when", label: "Voided" },
        { key: "customer", label: "Customer" },
        { key: "location", label: "Outlet" },
        { key: "total", label: "Total", align: "right" },
      ]
      const rows = orders.map((order) => ({
        number: order.number,
        when: stamp(order.updated_at || order.created_at),
        customer: customerName(order.customer_id),
        location: place(order.location_id),
        total: cash(n(order.total)),
      }))
      return table(
        columns,
        rows,
        orders.map((order) => [order.number, order.updated_at || order.created_at, customerName(order.customer_id), place(order.location_id), String(order.total)]),
        "No voided invoices in this period.",
        [
          { label: "Voids", value: String(orders.length) },
          { label: "Amount", value: cash(orders.reduce((sum, row) => sum + n(row.total), 0)) },
        ],
      )
    }
    case "foc-bills": {
      const orders = (await completedOrders(supabase, context, from, to)).filter((order) => n(order.total) === 0)
      const bills = await fetchAll<BillRow>((start, end) =>
        supabase.from("bills").select("*").eq("business_id", context.businessId).eq("status", "paid").range(start, end),
      )
      const focBills = bills.filter((bill) => n(bill.total) === 0 && orders.some((order) => order.id === bill.order_id))
      const source = focBills.length > 0 ? focBills : orders.map((order) => ({
        number: order.number,
        customer_id: order.customer_id,
        created_at: order.created_at,
        issued_at: order.created_at,
        total: order.total,
        order_id: order.id,
      }))
      const columns: ReportColumn[] = [
        { key: "number", label: "Bill" },
        { key: "when", label: "Date" },
        { key: "customer", label: "Customer" },
        { key: "location", label: "Outlet" },
        { key: "total", label: "Total", align: "right" },
      ]
      const orderMap = new Map(orders.map((row) => [row.id, row]))
      const rows = source.map((bill) => ({
        number: bill.number,
        when: stamp(bill.issued_at ?? bill.created_at),
        customer: customerName(bill.customer_id),
        location: place(bill.order_id ? orderMap.get(bill.order_id)?.location_id : null),
        total: cash(n(bill.total)),
      }))
      return table(
        columns,
        rows,
        source.map((bill) => [bill.number, bill.issued_at ?? bill.created_at, customerName(bill.customer_id), String(bill.total)]),
        "No FOC bills in this period.",
        [{ label: "FOC bills", value: String(source.length) }],
      )
    }
    case "tax-fees": {
      const orders = await completedOrders(supabase, context, from, to)
      const byDay = new Map<string, { tax: number; discount: number; sales: number; bills: number }>()
      for (const order of orders) {
        const day = dayOf(order.created_at)
        const current = byDay.get(day) ?? { tax: 0, discount: 0, sales: 0, bills: 0 }
        current.tax += n(order.tax)
        current.discount += n(order.discount)
        current.sales += n(order.total)
        current.bills += 1
        byDay.set(day, current)
      }
      const items = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b))
      const columns: ReportColumn[] = [
        { key: "day", label: "Date" },
        { key: "bills", label: "Bills", align: "right" },
        { key: "sales", label: "Sales", align: "right" },
        { key: "discount", label: "Fees / discounts", align: "right" },
        { key: "tax", label: "Tax collected", align: "right" },
      ]
      const rows = items.map(([day, row]) => ({
        day,
        bills: String(row.bills),
        sales: cash(row.sales),
        discount: cash(row.discount),
        tax: cash(row.tax),
      }))
      return table(
        columns,
        rows,
        items.map(([day, row]) => [day, String(row.bills), String(row.sales), String(row.discount), String(row.tax)]),
        "No tax or fees in this period.",
        [
          { label: "Tax collected", value: cash(items.reduce((sum, [, row]) => sum + row.tax, 0)) },
          { label: "Discounts", value: cash(items.reduce((sum, [, row]) => sum + row.discount, 0)) },
        ],
      )
    }
    case "mira-tax": {
      const orders = await completedOrders(supabase, context, from, to)
      const taxed = orders.filter((order) => n(order.tax) > 0)
      const zero = orders.filter((order) => n(order.tax) === 0)
      const taxable = taxed.reduce((sum, order) => sum + n(order.total) - n(order.tax), 0)
      const output = taxed.reduce((sum, order) => sum + n(order.tax), 0)
      const zeroSales = zero.reduce((sum, order) => sum + n(order.total), 0)
      const bounds = zonedBounds(from, to, context.timezone)
      const shipments = await fetchAll<ShipmentRow>((start, end) =>
        supabase
          .from("shipments")
          .select("*")
          .eq("business_id", context.businessId)
          .gte("updated_at", bounds.start)
          .lt("updated_at", bounds.end)
          .range(start, end),
      )
      const received = shipments.filter((row) => ["received", "stock_added"].includes(row.stage))
      const purchases = received.reduce((sum, row) => sum + n(row.landing_total || row.merchandise_total), 0)
      const columns: ReportColumn[] = [
        { key: "line", label: "MIRA line" },
        { key: "detail", label: "Detail" },
        { key: "amount", label: "Amount", align: "right" },
      ]
      const items = [
        { line: "Standard-rated supplies", detail: `${taxed.length} bills`, amount: taxable },
        { line: "Output tax", detail: "GST collected on sales", amount: output },
        { line: "Zero-rated / exempt supplies", detail: `${zero.length} bills`, amount: zeroSales },
        { line: "Purchases received", detail: `${received.length} receives`, amount: purchases },
        { line: "Net tax payable", detail: "Output tax for the period", amount: output },
      ]
      const rows = items.map((row) => ({ line: row.line, detail: row.detail, amount: cash(row.amount) }))
      return table(
        columns,
        rows,
        items.map((row) => [row.line, row.detail, String(row.amount)]),
        "No taxable activity in this period.",
        [
          { label: "Output tax", value: cash(output) },
          { label: "Taxable sales", value: cash(taxable) },
        ],
      )
    }
    case "inventory-overview": {
      const balances = inLocation(
        await fetchAll<BalanceRow>((start, end) =>
          supabase.from("inventory_balances").select("*").eq("business_id", context.businessId).range(start, end),
        ),
        context.range.location,
      )
      const items = balances
        .filter((row) => productAllowed(row.product_id))
        .filter((row) => {
          if (context.range.stock === "in") return n(row.quantity) > 0
          if (context.range.stock === "out") return n(row.quantity) <= 0
          return true
        })
        .map((row) => {
          const product = lookup.products.get(row.product_id)
          const onHand = n(row.quantity)
          const cost = n(product?.cost)
          return {
            sku: product?.sku ?? "",
            name: product?.name ?? "Product",
            location: place(row.location_id),
            onHand,
            cost,
            value: onHand * cost,
            price: n(product?.price),
          }
        })
        .sort((a, b) => a.name.localeCompare(b.name))
      const columns: ReportColumn[] = [
        { key: "sku", label: "SKU" },
        { key: "name", label: "Product" },
        { key: "location", label: "Location" },
        { key: "onHand", label: "On hand", align: "right" },
        { key: "cost", label: "Cost", align: "right" },
        { key: "value", label: "Value", align: "right" },
      ]
      const rows = items.map((row) => ({
        sku: row.sku,
        name: row.name,
        location: row.location,
        onHand: qty(row.onHand),
        cost: cash(row.cost),
        value: cash(row.value),
      }))
      return table(
        columns,
        rows,
        items.map((row) => [row.sku, row.name, row.location, String(row.onHand), String(row.cost), String(row.value)]),
        "No inventory on hand.",
        [
          { label: "Lines", value: String(items.length) },
          { label: "On hand", value: qty(items.reduce((sum, row) => sum + row.onHand, 0)) },
          { label: "Stock value", value: cash(items.reduce((sum, row) => sum + row.value, 0)) },
        ],
      )
    }
    case "inventory-changes-summary": {
      const bounds = zonedBounds(from, to, context.timezone)
      const moves = inLocation(
        await fetchAll<MoveRow>((start, end) =>
          supabase
            .from("inventory_movements")
            .select("*")
            .eq("business_id", context.businessId)
            .gte("created_at", bounds.start)
            .lt("created_at", bounds.end)
            .range(start, end),
        ),
        context.range.location,
      ).filter((move) => productAllowed(move.product_id) && (!context.range.change || move.reason === context.range.change))
      const grouped = new Map<string, { count: number; inbound: number; outbound: number }>()
      for (const move of moves) {
        const current = grouped.get(move.reason) ?? { count: 0, inbound: 0, outbound: 0 }
        current.count += 1
        if (n(move.quantity) >= 0) current.inbound += n(move.quantity)
        else current.outbound += Math.abs(n(move.quantity))
        grouped.set(move.reason, current)
      }
      const items = [...grouped.entries()].sort(([a], [b]) => a.localeCompare(b))
      const columns: ReportColumn[] = [
        { key: "type", label: "Type" },
        { key: "count", label: "Changes", align: "right" },
        { key: "inbound", label: "In", align: "right" },
        { key: "outbound", label: "Out", align: "right" },
      ]
      const rows = items.map(([reason, row]) => ({
        type: statusLabel(reason),
        count: String(row.count),
        inbound: qty(row.inbound),
        outbound: qty(row.outbound),
      }))
      return table(
        columns,
        rows,
        items.map(([reason, row]) => [reason, String(row.count), String(row.inbound), String(row.outbound)]),
        "No inventory changes in this period.",
        [{ label: "Changes", value: String(moves.length) }],
      )
    }
    case "inventory-changes": {
      const bounds = zonedBounds(from, to, context.timezone)
      const moves = inLocation(
        await fetchAll<MoveRow>((start, end) =>
          supabase
            .from("inventory_movements")
            .select("*")
            .eq("business_id", context.businessId)
            .gte("created_at", bounds.start)
            .lt("created_at", bounds.end)
            .range(start, end),
        ),
        context.range.location,
      ).filter((move) => productAllowed(move.product_id) && (!context.range.stock || (context.range.stock === "in" ? n(move.quantity) >= 0 : n(move.quantity) < 0)))
      const grouped = new Map<string, { sku: string; name: string; inbound: number; outbound: number; net: number }>()
      for (const move of moves) {
        const current = grouped.get(move.product_id) ?? {
          sku: skuOf(move.product_id),
          name: productName(move.product_id),
          inbound: 0,
          outbound: 0,
          net: 0,
        }
        if (n(move.quantity) >= 0) current.inbound += n(move.quantity)
        else current.outbound += Math.abs(n(move.quantity))
        current.net += n(move.quantity)
        grouped.set(move.product_id, current)
      }
      const items = [...grouped.values()].sort((a, b) => a.name.localeCompare(b.name))
      const columns: ReportColumn[] = [
        { key: "sku", label: "SKU" },
        { key: "name", label: "Product" },
        { key: "inbound", label: "In", align: "right" },
        { key: "outbound", label: "Out", align: "right" },
        { key: "net", label: "Net change", align: "right" },
      ]
      const rows = items.map((row) => ({
        sku: row.sku,
        name: row.name,
        inbound: qty(row.inbound),
        outbound: qty(row.outbound),
        net: qty(row.net),
      }))
      return table(
        columns,
        rows,
        items.map((row) => [row.sku, row.name, String(row.inbound), String(row.outbound), String(row.net)]),
        "No product inventory changes in this period.",
        [{ label: "Products", value: String(items.length) }],
      )
    }
    case "detailed-inventory-changes": {
      const bounds = zonedBounds(from, to, context.timezone)
      const moves = inLocation(
        await fetchAll<MoveRow>((start, end) =>
          supabase
            .from("inventory_movements")
            .select("*")
            .eq("business_id", context.businessId)
            .gte("created_at", bounds.start)
            .lt("created_at", bounds.end)
            .order("created_at")
            .range(start, end),
        ),
        context.range.location,
      ).filter((move) => productAllowed(move.product_id) && (!context.range.change || move.reason === context.range.change))
      const columns: ReportColumn[] = [
        { key: "when", label: "When" },
        { key: "sku", label: "SKU" },
        { key: "name", label: "Product" },
        { key: "location", label: "Location" },
        { key: "type", label: "Type" },
        { key: "qty", label: "Qty", align: "right" },
        { key: "reference", label: "Reference" },
      ]
      const rows = moves.map((move) => ({
        when: stamp(move.created_at),
        sku: skuOf(move.product_id),
        name: productName(move.product_id),
        location: place(move.location_id),
        type: statusLabel(move.reason),
        qty: qty(n(move.quantity)),
        reference: move.reference ?? "—",
      }))
      return table(
        columns,
        rows,
        moves.map((move) => [
          move.created_at,
          skuOf(move.product_id),
          productName(move.product_id),
          place(move.location_id),
          move.reason,
          String(move.quantity),
          move.reference ?? "",
        ]),
        "No stock changes in this period.",
        [{ label: "Lines", value: String(moves.length) }],
      )
    }
    case "inventory-aging": {
      const balances = inLocation(
        await fetchAll<BalanceRow>((start, end) =>
          supabase.from("inventory_balances").select("*").eq("business_id", context.businessId).range(start, end),
        ),
        context.range.location,
      ).filter((row) => n(row.quantity) > 0 && productAllowed(row.product_id))
      const moves = await fetchAll<MoveRow>((start, end) =>
        supabase
          .from("inventory_movements")
          .select("*")
          .eq("business_id", context.businessId)
          .gt("quantity", 0)
          .order("created_at")
          .range(start, end),
      )
      const firstIn = new Map<string, string>()
      for (const move of moves) {
        const key = `${move.product_id}:${move.location_id}`
        if (!firstIn.has(key)) firstIn.set(key, move.created_at)
      }
      const todayMs = Date.parse(`${today}T12:00:00Z`)
      const items = balances.map((row) => {
        const product = lookup.products.get(row.product_id)
        const arrived = firstIn.get(`${row.product_id}:${row.location_id}`)
        const age = arrived ? Math.max(0, Math.round((todayMs - Date.parse(`${dayOf(arrived)}T12:00:00Z`)) / 86400000)) : 0
        const bucket = age <= 30 ? "0–30 days" : age <= 60 ? "31–60 days" : age <= 90 ? "61–90 days" : "90+ days"
        const value = n(row.quantity) * n(product?.cost)
        return {
          sku: product?.sku ?? "",
          name: product?.name ?? "Product",
          location: place(row.location_id),
          onHand: n(row.quantity),
          age,
          bucket,
          value,
        }
      })
      const columns: ReportColumn[] = [
        { key: "sku", label: "SKU" },
        { key: "name", label: "Product" },
        { key: "location", label: "Location" },
        { key: "onHand", label: "On hand", align: "right" },
        { key: "age", label: "Age (days)", align: "right" },
        { key: "bucket", label: "Age" },
        { key: "value", label: "Value", align: "right" },
      ]
      const rows = items.map((row) => ({
        sku: row.sku,
        name: row.name,
        location: row.location,
        onHand: qty(row.onHand),
        age: String(row.age),
        bucket: row.bucket,
        value: cash(row.value),
      }))
      const buckets = ["0–30 days", "31–60 days", "61–90 days", "90+ days"].map((bucket) => ({
        label: bucket,
        value: cash(items.filter((row) => row.bucket === bucket).reduce((sum, row) => sum + row.value, 0)),
      }))
      return table(
        columns,
        rows,
        items.map((row) => [row.sku, row.name, row.location, String(row.onHand), String(row.age), row.bucket, String(row.value)]),
        "No stock to age.",
        buckets,
      )
    }
    case "location-low-stock": {
      const balances = inLocation(
        await fetchAll<BalanceRow>((start, end) =>
          supabase.from("inventory_balances").select("*").eq("business_id", context.businessId).range(start, end),
        ),
        context.range.location,
      )
      const items = balances
        .filter((row) => productAllowed(row.product_id))
        .map((row) => {
          const product = lookup.products.get(row.product_id)
          return {
            sku: product?.sku ?? "",
            name: product?.name ?? "Product",
            location: place(row.location_id),
            onHand: n(row.quantity),
            reorder: n(product?.reorder_level),
          }
        })
        .filter((row) => row.onHand <= row.reorder)
        .sort((a, b) => a.onHand - b.onHand)
      const columns: ReportColumn[] = [
        { key: "sku", label: "SKU" },
        { key: "name", label: "Product" },
        { key: "location", label: "Location" },
        { key: "onHand", label: "On hand", align: "right" },
        { key: "reorder", label: "Reorder", align: "right" },
      ]
      const rows = items.map((row) => ({
        sku: row.sku,
        name: row.name,
        location: row.location,
        onHand: qty(row.onHand),
        reorder: qty(row.reorder),
      }))
      return table(
        columns,
        rows,
        items.map((row) => [row.sku, row.name, row.location, String(row.onHand), String(row.reorder)]),
        "No location stock is below the reorder limit.",
        [{ label: "Low stock lines", value: String(items.length) }],
      )
    }
    case "company-low-stock": {
      const balances = await fetchAll<BalanceRow>((start, end) =>
        supabase.from("inventory_balances").select("*").eq("business_id", context.businessId).range(start, end),
      )
      const onHand = new Map<string, number>()
      for (const row of balances) onHand.set(row.product_id, (onHand.get(row.product_id) ?? 0) + n(row.quantity))
      const items = lookup.productList
        .filter((product) => productAllowed(product.id))
        .map((product) => ({
          sku: product.sku,
          name: product.name,
          onHand: onHand.get(product.id) ?? 0,
          reorder: n(product.company_reorder_level || product.reorder_level),
        }))
        .filter((row) => row.onHand <= row.reorder)
        .sort((a, b) => a.onHand - b.onHand)
      const columns: ReportColumn[] = [
        { key: "sku", label: "SKU" },
        { key: "name", label: "Product" },
        { key: "onHand", label: "On hand", align: "right" },
        { key: "reorder", label: "Reorder", align: "right" },
      ]
      const rows = items.map((row) => ({
        sku: row.sku,
        name: row.name,
        onHand: qty(row.onHand),
        reorder: qty(row.reorder),
      }))
      return table(
        columns,
        rows,
        items.map((row) => [row.sku, row.name, String(row.onHand), String(row.reorder)]),
        "No company stock is below the reorder limit.",
        [{ label: "Low stock products", value: String(items.length) }],
      )
    }
    case "batch-expiry": {
      const batches = inLocation(
        await fetchAll<BatchRow>((start, end) =>
          supabase.from("batches").select("*").eq("business_id", context.businessId).range(start, end),
        ),
        context.range.location,
      ).filter((row) => row.expires_on && row.expires_on >= from && row.expires_on <= to && n(row.quantity) > 0 && productAllowed(row.product_id))
      const columns: ReportColumn[] = [
        { key: "lot", label: "Batch" },
        { key: "sku", label: "SKU" },
        { key: "name", label: "Product" },
        { key: "location", label: "Location" },
        { key: "expires", label: "Expires" },
        { key: "qty", label: "Qty", align: "right" },
      ]
      const rows = batches.map((row) => ({
        lot: row.lot_code,
        sku: skuOf(row.product_id),
        name: productName(row.product_id),
        location: place(row.location_id),
        expires: row.expires_on ?? "—",
        qty: qty(n(row.quantity)),
      }))
      return table(
        columns,
        rows,
        batches.map((row) => [row.lot_code, skuOf(row.product_id), productName(row.product_id), place(row.location_id), row.expires_on ?? "", String(row.quantity)]),
        "No batches expire in this period.",
        [{ label: "Batches", value: String(batches.length) }],
      )
    }
    case "batch-expired": {
      const batches = inLocation(
        await fetchAll<BatchRow>((start, end) =>
          supabase.from("batches").select("*").eq("business_id", context.businessId).range(start, end),
        ),
        context.range.location,
      ).filter((row) => row.expires_on && row.expires_on < from && n(row.quantity) > 0 && productAllowed(row.product_id))
      const columns: ReportColumn[] = [
        { key: "lot", label: "Batch" },
        { key: "sku", label: "SKU" },
        { key: "name", label: "Product" },
        { key: "location", label: "Location" },
        { key: "expires", label: "Expired" },
        { key: "qty", label: "Qty", align: "right" },
      ]
      const rows = batches.map((row) => ({
        lot: row.lot_code,
        sku: skuOf(row.product_id),
        name: productName(row.product_id),
        location: place(row.location_id),
        expires: row.expires_on ?? "—",
        qty: qty(n(row.quantity)),
      }))
      return table(
        columns,
        rows,
        batches.map((row) => [row.lot_code, skuOf(row.product_id), productName(row.product_id), place(row.location_id), row.expires_on ?? "", String(row.quantity)]),
        "No expired stock is currently on hand.",
        [{ label: "Expired batches", value: String(batches.length) }],
      )
    }
    case "in-stock-batch": {
      const batches = inLocation(
        await fetchAll<BatchRow>((start, end) =>
          supabase.from("batches").select("*").eq("business_id", context.businessId).range(start, end),
        ),
        context.range.location,
      ).filter((row) => n(row.quantity) > 0 && productAllowed(row.product_id))
      const columns: ReportColumn[] = [
        { key: "lot", label: "Batch" },
        { key: "sku", label: "SKU" },
        { key: "name", label: "Product" },
        { key: "location", label: "Location" },
        { key: "expires", label: "Expires" },
        { key: "qty", label: "Qty", align: "right" },
      ]
      const rows = batches.map((row) => ({
        lot: row.lot_code,
        sku: skuOf(row.product_id),
        name: productName(row.product_id),
        location: place(row.location_id),
        expires: row.expires_on ?? "—",
        qty: qty(n(row.quantity)),
      }))
      return table(
        columns,
        rows,
        batches.map((row) => [row.lot_code, skuOf(row.product_id), productName(row.product_id), place(row.location_id), row.expires_on ?? "", String(row.quantity)]),
        "No batches are currently in stock.",
        [
          { label: "Batches", value: String(batches.length) },
          { label: "Quantity", value: qty(batches.reduce((sum, row) => sum + n(row.quantity), 0)) },
        ],
      )
    }
    case "period-transfer-requests":
    case "period-transfer-issues": {
      const bounds = zonedBounds(from, to, context.timezone)
      const moves = await fetchAll<MoveRow>((start, end) =>
        supabase
          .from("inventory_movements")
          .select("*")
          .eq("business_id", context.businessId)
          .in("reason", ["transfer_out", "transfer_in"])
          .gte("created_at", bounds.start)
          .lt("created_at", bounds.end)
          .order("created_at")
          .range(start, end),
      )
      const outs = moves.filter((row) => row.reason === "transfer_out")
      const ins = moves.filter((row) => row.reason === "transfer_in")
      const items = outs
        .map((out) => {
          const match = ins.find(
            (row) =>
              row.product_id === out.product_id &&
              Math.abs(n(row.quantity)) === Math.abs(n(out.quantity)) &&
              Math.abs(Date.parse(row.created_at) - Date.parse(out.created_at)) < 5000,
          )
          return {
            when: out.created_at,
            sku: skuOf(out.product_id),
            name: productName(out.product_id),
            from: place(out.location_id),
            to: match ? place(match.location_id) : "—",
            qty: Math.abs(n(out.quantity)),
            fromId: out.location_id,
            toId: match?.location_id ?? null,
            productId: out.product_id,
          }
        })
        .filter((row) => !context.range.location || row.fromId === context.range.location || row.toId === context.range.location)
        .filter((row) => !context.range.goodsFrom || row.fromId === context.range.goodsFrom)
        .filter((row) => !context.range.goodsTo || row.toId === context.range.goodsTo)
        .filter((row) => productAllowed(row.productId))
      const columns: ReportColumn[] = [
        { key: "when", label: "When" },
        { key: "sku", label: "SKU" },
        { key: "name", label: "Product" },
        { key: "from", label: "From" },
        { key: "to", label: "To" },
        { key: "qty", label: "Qty", align: "right" },
        { key: "status", label: "Status" },
      ]
      const status = context.report.slug === "period-transfer-requests" ? "Issued" : "Issued"
      const rows = items.map((row) => ({
        when: stamp(row.when),
        sku: row.sku,
        name: row.name,
        from: row.from,
        to: row.to,
        qty: qty(row.qty),
        status,
      }))
      return table(
        columns,
        rows,
        items.map((row) => [row.when, row.sku, row.name, row.from, row.to, String(row.qty), status]),
        "No transfers between outlets in this period.",
        [
          { label: "Transfers", value: String(items.length) },
          { label: "Quantity", value: qty(items.reduce((sum, row) => sum + row.qty, 0)) },
        ],
      )
    }
    case "purchase-overview": {
      const bounds = zonedBounds(from, to, context.timezone)
      const shipments = (
        await fetchAll<ShipmentRow>((start, end) =>
          supabase
            .from("shipments")
            .select("*")
            .eq("business_id", context.businessId)
            .gte("updated_at", bounds.start)
            .lt("updated_at", bounds.end)
            .range(start, end),
        )
      ).filter((row) => ["received", "stock_added"].includes(row.stage) && (!context.range.location || row.location_id === context.range.location) && (!context.range.supplier || row.supplier_id === context.range.supplier))
      const ids = shipments.map((row) => row.id)
      const lines: ShipmentLineRow[] = []
      for (let index = 0; index < ids.length; index += 100) {
        const chunk = ids.slice(index, index + 100)
        lines.push(
          ...(await fetchAll<ShipmentLineRow>((start, end) =>
            supabase.from("shipment_lines").select("*").eq("business_id", context.businessId).in("shipment_id", chunk).range(start, end),
          )),
        )
      }
      const grouped = new Map<string, { sku: string; name: string; qty: number; cost: number }>()
      for (const line of lines) {
        if (!productAllowed(line.product_id)) continue
        const current = grouped.get(line.product_id) ?? { sku: line.sku, name: line.name, qty: 0, cost: 0 }
        const received = n(line.quantity_received || line.quantity)
        current.qty += received
        current.cost += received * n(line.unit_landing_cost || line.unit_cost)
        grouped.set(line.product_id, current)
      }
      const items = [...grouped.values()].sort((a, b) => b.cost - a.cost)
      const columns: ReportColumn[] = [
        { key: "sku", label: "SKU" },
        { key: "name", label: "Product" },
        { key: "qty", label: "Qty", align: "right" },
        { key: "cost", label: "Cost", align: "right" },
      ]
      const rows = items.map((row) => ({
        sku: row.sku,
        name: row.name,
        qty: qty(row.qty),
        cost: cash(row.cost),
      }))
      return table(
        columns,
        rows,
        items.map((row) => [row.sku, row.name, String(row.qty), String(row.cost)]),
        "No products were purchased in this period.",
        [
          { label: "Products", value: String(items.length) },
          { label: "Cost", value: cash(items.reduce((sum, row) => sum + row.cost, 0)) },
        ],
      )
    }
    case "period-purchase-receive": {
      const bounds = zonedBounds(from, to, context.timezone)
      const shipments = (
        await fetchAll<ShipmentRow>((start, end) =>
          supabase
            .from("shipments")
            .select("*")
            .eq("business_id", context.businessId)
            .gte("updated_at", bounds.start)
            .lt("updated_at", bounds.end)
            .order("updated_at")
            .range(start, end),
        )
      ).filter((row) => ["received", "stock_added"].includes(row.stage) && (!context.range.location || row.location_id === context.range.location))
      const columns: ReportColumn[] = [
        { key: "when", label: "Received" },
        { key: "name", label: "Receive" },
        { key: "supplier", label: "Supplier" },
        { key: "location", label: "Location" },
        { key: "stage", label: "Stage" },
        { key: "total", label: "Total", align: "right" },
      ]
      const rows = shipments.map((row) => ({
        when: stamp(row.updated_at),
        name: row.name || row.reference || row.id.slice(0, 8),
        supplier: row.supplier_id ? (lookup.suppliers.get(row.supplier_id) ?? "Supplier") : "—",
        location: place(row.location_id),
        stage: statusLabel(row.stage),
        total: cash(n(row.landing_total || row.merchandise_total)),
      }))
      return table(
        columns,
        rows,
        shipments.map((row) => [
          row.updated_at,
          row.name || row.reference || row.id,
          row.supplier_id ? (lookup.suppliers.get(row.supplier_id) ?? "") : "",
          place(row.location_id),
          row.stage,
          String(row.landing_total || row.merchandise_total),
        ]),
        "No purchase receives in this period.",
        [
          { label: "Receives", value: String(shipments.length) },
          { label: "Total", value: cash(shipments.reduce((sum, row) => sum + n(row.landing_total || row.merchandise_total), 0)) },
        ],
      )
    }
    case "purchase-order": {
      const bounds = zonedBounds(from, to, context.timezone)
      const orders = (
        await fetchAll<PurchaseRow>((start, end) =>
          supabase
            .from("purchase_orders")
            .select("*")
            .eq("business_id", context.businessId)
            .gte("created_at", bounds.start)
            .lt("created_at", bounds.end)
            .order("created_at")
            .range(start, end),
        )
      ).filter((row) => !context.range.status || row.status === context.range.status)
      const shipments = (
        await fetchAll<ShipmentRow>((start, end) =>
          supabase
            .from("shipments")
            .select("*")
            .eq("business_id", context.businessId)
            .gte("created_at", bounds.start)
            .lt("created_at", bounds.end)
            .order("created_at")
            .range(start, end),
        )
      ).filter((row) => !context.range.location || row.location_id === context.range.location)
      const columns: ReportColumn[] = [
        { key: "when", label: "Date" },
        { key: "number", label: "Order" },
        { key: "supplier", label: "Supplier" },
        { key: "status", label: "Status" },
        { key: "total", label: "Total", align: "right" },
      ]
      const poRows = orders.map((row) => ({
        when: stamp(row.created_at),
        number: row.number,
        supplier: lookup.suppliers.get(row.supplier_id) ?? "Supplier",
        status: statusLabel(row.status),
        total: cash(n(row.total)),
        amount: n(row.total),
      }))
      const shipRows = shipments.map((row) => ({
        when: stamp(row.created_at),
        number: row.name || row.reference || row.id.slice(0, 8),
        supplier: row.supplier_id ? (lookup.suppliers.get(row.supplier_id) ?? "Supplier") : "—",
        status: statusLabel(row.stage),
        total: cash(n(row.merchandise_total)),
        amount: n(row.merchandise_total),
      }))
      const items = [...poRows, ...shipRows]
      const rows = items.map((row) => ({
        when: row.when,
        number: row.number,
        supplier: row.supplier,
        status: row.status,
        total: row.total,
      }))
      return table(
        columns,
        rows,
        items.map((row) => [row.when, row.number, row.supplier, row.status, String(row.amount)]),
        "No purchase orders in this period.",
        [
          { label: "Orders", value: String(items.length) },
          { label: "Total", value: cash(items.reduce((sum, row) => sum + row.amount, 0)) },
        ],
      )
    }
    case "product-pricing":
    case "order-products":
    case "cashier-performance":
    case "server-performance":
    case "restaurant-voids":
    case "payments-received":
      return table([], [], [], "Download this report from the drawer.", [])
    default:
      return table([], [], [], "This report is not available.", [])
  }
}
