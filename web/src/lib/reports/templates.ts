import { asNumber, fetchAll } from "@/lib/reports/query"
import { todayInZone, zonedBounds } from "@/lib/reports/range"
import type { PdfColumn, PdfSection } from "@/lib/reports/pdf"
import type { ReportContext } from "@/lib/reports/load"
import { dayInZone, formatInZone, resolveTimeZone } from "@/lib/zoned-time"
import { createClient } from "@/lib/supabase/server"
import type { Database } from "@/lib/supabase/database.types"

type Client = Awaited<ReturnType<typeof createClient>>
type OrderRow = Database["public"]["Tables"]["orders"]["Row"]
type LineRow = Database["public"]["Tables"]["order_lines"]["Row"]
type BillRow = Database["public"]["Tables"]["bills"]["Row"]
type PayRow = Database["public"]["Tables"]["payments"]["Row"]
type ProductRow = Pick<
  Database["public"]["Tables"]["products"]["Row"],
  | "id"
  | "sku"
  | "name"
  | "barcode"
  | "cost"
  | "price"
  | "unit"
  | "pack_size"
  | "reorder_level"
  | "company_reorder_level"
  | "category_id"
  | "brand_id"
  | "status"
  | "track_inventory"
>
type MoveRow = Database["public"]["Tables"]["inventory_movements"]["Row"]
type BatchRow = Database["public"]["Tables"]["batches"]["Row"]
type BalanceRow = Database["public"]["Tables"]["inventory_balances"]["Row"]
type SessionRow = Database["public"]["Tables"]["register_sessions"]["Row"]
type ShipmentRow = Database["public"]["Tables"]["shipments"]["Row"]
type ShipmentLineRow = Database["public"]["Tables"]["shipment_lines"]["Row"]
type PurchaseRow = Database["public"]["Tables"]["purchase_orders"]["Row"]
type ReturnRow = Database["public"]["Tables"]["sale_returns"]["Row"]

export type TemplateFile = {
  csv: string[][]
  title: string
  meta: string[]
  landscape?: boolean
  sections: PdfSection[]
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const AGE_MONTHS = ["DEC", "NOV", "OCT", "SEP", "AUG", "JUL", "JUN", "MAY", "APR", "MAR", "FEB", "JAN"]

function n(value: unknown) {
  return asNumber(value)
}

function money2(value: number) {
  return n(value).toFixed(2)
}

function moneyComma(value: number) {
  return n(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function qtyPlain(value: number) {
  const amount = n(value)
  return Number.isInteger(amount) ? String(amount) : String(amount)
}

function qty3(value: number) {
  return n(value).toFixed(3)
}

function ewityDay(day: string) {
  const [year, month, date] = day.split("-")
  return `${date}-${MONTHS[Number(month) - 1]}-${year}`
}

function isoStamp(value: string, timeZone: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ""
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: resolveTimeZone(timeZone),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date)
  const read = (type: string) => parts.find((part) => part.type === type)?.value ?? ""
  return `${read("year")}-${read("month")}-${read("day")} ${read("hour")}:${read("minute")}:${read("second")}`
}

function ewityStamp(value: string, timeZone: string) {
  const stamp = isoStamp(value, timeZone)
  if (!stamp) return ""
  return `${ewityDay(stamp.slice(0, 10))} ${stamp.slice(11)}`
}

function generatedAt(timeZone: string) {
  return ewityStamp(new Date().toISOString(), timeZone).replace(/:\d{2}$/, "")
}

function cols(labels: string[], widths?: number[], rightFrom?: number): PdfColumn[] {
  return labels.map((label, index) => ({
    label,
    width: widths?.[index] ?? 1,
    align: rightFrom != null && index >= rightFrom ? "right" : "left",
  }))
}

function periodOf(context: ReportContext) {
  const dayOnly = context.report.filter === "day" || context.report.filter === "expired-from"
  return {
    from: dayOnly ? context.range.day : context.range.from,
    to: dayOnly ? context.range.day : context.range.to,
  }
}

function locationLine(context: ReportContext) {
  if (context.range.location) {
    return `For ${context.places.find((place) => place.id === context.range.location)?.name ?? "Location"}`
  }
  return `For ${[...new Set(context.places.map((place) => place.name))].join(", ") || "All Locations"}`
}

async function lookups(supabase: Client, businessId: string) {
  const [products, locations, customers, suppliers, registers, categories, brands, members] = await Promise.all([
    fetchAll<ProductRow>((from, to) =>
      supabase
        .from("products")
        .select(
          "id, sku, name, barcode, cost, price, unit, pack_size, reorder_level, company_reorder_level, category_id, brand_id, status, track_inventory",
        )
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
    fetchAll<{ id: string; name: string }>((from, to) =>
      supabase.from("categories").select("id, name").eq("business_id", businessId).range(from, to),
    ),
    fetchAll<{ id: string; name: string }>((from, to) =>
      supabase.from("brands").select("id, name").eq("business_id", businessId).range(from, to),
    ),
    fetchAll<{ user_id: string }>((from, to) =>
      supabase.from("business_members").select("user_id").eq("business_id", businessId).range(from, to),
    ),
  ])
  const userIds = [...new Set(members.map((row) => row.user_id))]
  const profiles =
    userIds.length > 0
      ? await supabase.from("profiles_directory").select("id, display_name, email").in("id", userIds)
      : { data: [] as { id: string; display_name: string; email: string | null }[] }
  return {
    products: new Map(products.map((row) => [row.id, row])),
    productList: products,
    locations: new Map(locations.map((row) => [row.id, row.name])),
    customers: new Map(customers.map((row) => [row.id, row])),
    suppliers: new Map(suppliers.map((row) => [row.id, row.name])),
    registers: new Map(registers.map((row) => [row.id, row])),
    categories: new Map(categories.map((row) => [row.id, row.name])),
    brands: new Map(brands.map((row) => [row.id, row.name])),
    users: new Map((profiles.data ?? []).map((row) => [row.id, row.display_name || row.email || "User"])),
  }
}

type Lookup = Awaited<ReturnType<typeof lookups>>

function place(lookup: Lookup, id: string | null | undefined) {
  return id ? (lookup.locations.get(id) ?? "Location") : ""
}

function userName(lookup: Lookup, id: string | null | undefined) {
  return id ? (lookup.users.get(id) ?? "") : ""
}

function customerName(lookup: Lookup, id: string | null | undefined) {
  return id ? (lookup.customers.get(id)?.name ?? "Customer") : ""
}

function customerPhone(lookup: Lookup, id: string | null | undefined) {
  return id ? (lookup.customers.get(id)?.phone ?? "") : ""
}

function productOf(lookup: Lookup, id: string | null | undefined) {
  return id ? lookup.products.get(id) : undefined
}

function categoryName(lookup: Lookup, product: ProductRow | undefined) {
  return product?.category_id ? (lookup.categories.get(product.category_id) ?? "") : ""
}

function brandName(lookup: Lookup, product: ProductRow | undefined) {
  return product?.brand_id ? (lookup.brands.get(product.brand_id) ?? "") : ""
}

function productAllowed(context: ReportContext, lookup: Lookup, id: string | null | undefined) {
  if (!id) return !context.range.category && !context.range.brand
  const product = lookup.products.get(id)
  if (!product) return false
  if (!context.range.deleted && product.status === "archived") return false
  if (context.range.category && product.category_id !== context.range.category) return false
  if (context.range.brand && product.brand_id !== context.range.brand) return false
  return true
}

async function ordersIn(
  supabase: Client,
  context: ReportContext,
  status: string | null,
  from: string,
  to: string,
) {
  const bounds = zonedBounds(from, to, context.timezone)
  return fetchAll<OrderRow>((start, end) => {
    let query = supabase
      .from("orders")
      .select("*")
      .eq("business_id", context.businessId)
      .gte("created_at", bounds.start)
      .lt("created_at", bounds.end)
      .order("created_at")
      .range(start, end)
    if (status) query = query.eq("status", status)
    if (context.range.location) query = query.eq("location_id", context.range.location)
    if (context.range.customer) query = query.eq("customer_id", context.range.customer)
    if (context.range.user) query = query.eq("created_by", context.range.user)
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

async function billsForOrders(supabase: Client, businessId: string, orderIds: string[]) {
  if (orderIds.length === 0) return [] as BillRow[]
  const rows: BillRow[] = []
  for (let index = 0; index < orderIds.length; index += 100) {
    const chunk = orderIds.slice(index, index + 100)
    rows.push(
      ...(await fetchAll<BillRow>((from, to) =>
        supabase.from("bills").select("*").eq("business_id", businessId).in("order_id", chunk).range(from, to),
      )),
    )
  }
  return rows
}

async function paymentsIn(supabase: Client, context: ReportContext, from: string, to: string) {
  const bounds = zonedBounds(from, to, context.timezone)
  return fetchAll<PayRow>((start, end) =>
    supabase
      .from("payments")
      .select("*")
      .eq("business_id", context.businessId)
      .eq("status", "succeeded")
      .gte("created_at", bounds.start)
      .lt("created_at", bounds.end)
      .range(start, end),
  )
}

function paymentStatus(bill: BillRow | undefined, order: OrderRow) {
  if (bill?.status === "open") return "payment-pending"
  if (n(order.total) === 0) return "paid"
  return bill?.status === "paid" || !bill ? "paid" : "payment-pending"
}

function outstandingOf(bill: BillRow | undefined) {
  if (bill?.status === "open") return n(bill.total)
  return 0
}

function lineCost(lines: LineRow[], orderId: string) {
  return lines.filter((line) => line.order_id === orderId).reduce((sum, line) => sum + n(line.unit_cost) * n(line.quantity), 0)
}

function changeLabel(reason: string) {
  const map: Record<string, string> = {
    sale: "Sale",
    receive: "Receive Stock",
    purchase: "Receive Stock",
    stock_in: "Receive Stock",
    transfer_out: "Transfer Issue",
    transfer_in: "Transfer Receive",
    recipe: "Consumed for Recipe",
    recipe_consumed: "Consumed for Recipe",
    consume: "Consumed for Recipe",
    recipe_prepared: "Recipe Prepared",
    production: "Recipe Prepared",
    adjustment: "Adjustment",
    void: "Void",
    refund: "Refund",
    stock_count: "Stock Count",
  }
  return map[reason] ?? reason.replaceAll("_", " ")
}

function saleCsvRow(
  context: ReportContext,
  lookup: Lookup,
  order: OrderRow,
  bill: BillRow | undefined,
  lines: LineRow[],
  sessionNumber: string,
) {
  const cost = lineCost(lines, order.id)
  const sales = n(order.subtotal)
  const tax = n(order.tax)
  const total = n(order.total)
  const outstanding = outstandingOf(bill)
  return [
    place(lookup, order.location_id),
    order.register_id ? (lookup.registers.get(order.register_id)?.name ?? "") : "",
    sessionNumber,
    order.number,
    "",
    "sale",
    order.status === "completed" ? "settled" : order.status,
    paymentStatus(bill, order),
    customerName(lookup, order.customer_id),
    money2(cost),
    money2(sales),
    money2(n(order.discount)),
    money2(tax),
    "0",
    money2(total),
    money2(outstanding),
    dayInZone(order.created_at, context.timezone),
    isoStamp(order.updated_at || order.created_at, context.timezone),
    userName(lookup, order.created_by),
  ]
}

async function sessionNumbers(supabase: Client, businessId: string) {
  const sessions = await fetchAll<SessionRow>((start, end) =>
    supabase.from("register_sessions").select("*").eq("business_id", businessId).range(start, end),
  )
  return new Map(sessions.map((row) => [row.id, row.session_number != null ? String(row.session_number) : row.id.slice(0, 8)]))
}

async function daySummaryTemplate(context: ReportContext, formatId: string): Promise<TemplateFile> {
  const supabase = await createClient()
  const lookup = await lookups(supabase, context.businessId)
  const { from, to } = periodOf(context)
  const bounds = zonedBounds(from, to, context.timezone)
  const orders = await ordersIn(supabase, context, "completed", from, to)
  const voids = await ordersIn(supabase, context, "void", from, to)
  const lines = await linesFor(supabase, context.businessId, orders.map((row) => row.id))
  const bills = await billsForOrders(supabase, context.businessId, orders.map((row) => row.id))
  const billByOrder = new Map(bills.filter((row) => row.order_id).map((row) => [row.order_id as string, row]))
  const sessions = await sessionNumbers(supabase, context.businessId)
  const payments = (await paymentsIn(supabase, context, from, to)).filter((row) => {
    if (!context.range.location) return true
    const order = orders.find((item) => item.id === row.order_id)
    return !row.order_id || order?.location_id === context.range.location
  })
  const refunds = await fetchAll<ReturnRow>((start, end) =>
    supabase
      .from("sale_returns")
      .select("*")
      .eq("business_id", context.businessId)
      .gte("created_at", bounds.start)
      .lt("created_at", bounds.end)
      .range(start, end),
  )
  const daySessions = (
    await fetchAll<SessionRow>((start, end) =>
      supabase
        .from("register_sessions")
        .select("*")
        .eq("business_id", context.businessId)
        .gte("opened_at", bounds.start)
        .lt("opened_at", bounds.end)
        .range(start, end),
    )
  ).filter((row) => {
    const register = lookup.registers.get(row.register_id)
    return !context.range.location || register?.location_id === context.range.location
  })

  const salesHeader = [
    "location",
    "register",
    "register_session",
    "number",
    "parent_bill",
    "type",
    "status",
    "payment_status",
    "customer",
    "total_cost",
    "total_sales_price",
    "total_discount",
    "tax_gst-at-8",
    "tax_plastic-bag-fee",
    "total",
    "total_outstanding",
    "date",
    "settled_at",
    "created_by",
  ]
  const salesRows = orders.map((order) =>
    saleCsvRow(
      context,
      lookup,
      order,
      billByOrder.get(order.id),
      lines,
      order.register_session_id ? (sessions.get(order.register_session_id) ?? "") : "",
    ),
  )

  if (formatId === "sales" || formatId === "sales-detailed") {
    if (formatId === "sales-detailed") {
      const orderMap = new Map(orders.map((row) => [row.id, row]))
      const detail = [
        ["Bill", "Date", "Location", "Customer", "Product", "Quantity", "Sales Price", "Line Total", "Bill Total"],
        ...lines.map((line) => {
          const order = orderMap.get(line.order_id)
          return [
            order?.number ?? "",
            order ? dayInZone(order.created_at, context.timezone) : "",
            place(lookup, order?.location_id),
            customerName(lookup, order?.customer_id),
            line.description,
            qtyPlain(n(line.quantity)),
            money2(n(line.unit_price)),
            money2(n(line.line_total)),
            money2(n(order?.total)),
          ]
        }),
      ]
      return {
        csv: detail,
        title: "Day Summary Report",
        meta: [`For ${ewityDay(from)}`, locationLine(context)],
        landscape: true,
        sections: [{ columns: cols(detail[0], undefined, 5), rows: detail.slice(1) }],
      }
    }
    return {
      csv: [salesHeader, ...salesRows],
      title: "Day Summary Report",
      meta: [`For ${ewityDay(from)}`, locationLine(context)],
      landscape: true,
      sections: [
        {
          columns: cols(["Number", "Location", "Customer", "Total", "Outstanding", "Created By"], [1.2, 1.4, 2, 1, 1, 1.2], 3),
          rows: orders.map((order) => [
            order.number,
            place(lookup, order.location_id),
            customerName(lookup, order.customer_id) || "Walk-in",
            moneyComma(n(order.total)),
            moneyComma(outstandingOf(billByOrder.get(order.id))),
            userName(lookup, order.created_by),
          ]),
        },
      ],
    }
  }

  if (formatId === "register-sessions") {
    const csv = [
      ["Register", "Session", "Status", "Opened", "Closed", "Opening cash", "Expected cash", "Closing cash"],
      ...daySessions.map((row) => [
        lookup.registers.get(row.register_id)?.name ?? "Register",
        row.session_number != null ? String(row.session_number) : "",
        row.status,
        isoStamp(row.opened_at, context.timezone),
        row.closed_at ? isoStamp(row.closed_at, context.timezone) : "",
        money2(n(row.opening_cash)),
        money2(n(row.expected_cash)),
        money2(n(row.closing_cash)),
      ]),
    ]
    return {
      csv,
      title: "Day Summary Report",
      meta: [`For ${ewityDay(from)}`, locationLine(context)],
      sections: [{ columns: cols(csv[0], undefined, 5), rows: csv.slice(1) }],
    }
  }

  if (formatId === "session-payments" || formatId === "payments") {
    const csv =
      formatId === "payments"
        ? [
            ["Date", "Payment Number", "Bill Number", "Location", "Type", "Amount", "Reference", "Note"],
            ...payments.map((row) => {
              const order = orders.find((item) => item.id === row.order_id)
              return [
                dayInZone(row.created_at, context.timezone),
                row.id.slice(0, 8),
                order?.number ?? "",
                place(lookup, order?.location_id),
                row.method,
                money2(n(row.amount)),
                row.external_ref ?? "",
                "",
              ]
            }),
          ]
        : [
            ["Session", "Register", "Method", "Amount"],
            ...daySessions.flatMap((session) => {
              const methods = new Map<string, number>()
              for (const pay of payments.filter((row) => row.register_session_id === session.id)) {
                methods.set(pay.method, (methods.get(pay.method) ?? 0) + n(pay.amount))
              }
              if (methods.size === 0) {
                return [[session.session_number != null ? String(session.session_number) : session.id.slice(0, 8), lookup.registers.get(session.register_id)?.name ?? "", "", "0.00"]]
              }
              return [...methods.entries()].map(([method, amount]) => [
                session.session_number != null ? String(session.session_number) : session.id.slice(0, 8),
                lookup.registers.get(session.register_id)?.name ?? "",
                method,
                money2(amount),
              ])
            }),
          ]
    return {
      csv,
      title: "Day Summary Report",
      meta: [`For ${ewityDay(from)}`, locationLine(context)],
      sections: [{ columns: cols(csv[0], undefined, csv[0].length - 2), rows: csv.slice(1) }],
    }
  }

  if (formatId === "products") {
    const grouped = new Map<string, { name: string; qty: number; sales: number }>()
    for (const line of lines) {
      const key = line.product_id ?? line.description
      const current = grouped.get(key) ?? { name: line.description, qty: 0, sales: 0 }
      current.qty += n(line.quantity)
      current.sales += n(line.line_total)
      grouped.set(key, current)
    }
    const csv = [
      ["product", "sold", "total_sales_price"],
      ...[...grouped.values()].map((row) => [row.name, qtyPlain(row.qty), money2(row.sales)]),
    ]
    return {
      csv,
      title: "Day Summary Report",
      meta: [`For ${ewityDay(from)}`, locationLine(context)],
      sections: [{ columns: cols(["Product", "Sold", "Sales"], [3, 1, 1], 1), rows: csv.slice(1) }],
    }
  }

  const places = context.range.location
    ? context.places.filter((item) => item.id === context.range.location)
    : context.places
  const sections: PdfSection[] = []
  for (const outlet of places) {
    const outletOrders = orders.filter((row) => row.location_id === outlet.id)
    const outletVoids = voids.filter((row) => row.location_id === outlet.id)
    const outletIds = new Set(outletOrders.map((row) => row.id))
    const outletPays = payments.filter((row) => row.order_id && outletIds.has(row.order_id))
    const outletRefunds = refunds.filter((row) => outletIds.has(row.order_id))
    const outletSessions = daySessions.filter((row) => lookup.registers.get(row.register_id)?.location_id === outlet.id)
    const credit = outletOrders.filter((row) => billByOrder.get(row.id)?.status === "open")
    const foc = outletOrders.filter((row) => n(row.total) === 0)
    const methods = new Map<string, number>()
    for (const pay of outletPays) methods.set(pay.method, (methods.get(pay.method) ?? 0) + n(pay.amount))
    const payTotal = [...methods.values()].reduce((sum, amount) => sum + amount, 0)

    if (formatId !== "summary-without-sessions") {
      sections.push({
        title: `${outlet.name} - Register Sessions`,
        meta:
          outletSessions.length === 0
            ? ["No register sessions for this day."]
            : outletSessions.flatMap((session) => {
                const register = lookup.registers.get(session.register_id)?.name ?? "Register"
                const opened = isoStamp(session.opened_at, context.timezone)
                return [
                  `Session #${session.session_number ?? ""}: Register ${register} / Session ${opened.slice(11, 16)} - ${session.status === "open" ? "Open" : "Closed"}`,
                  `Opened: ${userName(lookup, session.opened_by) || "User"} at ${opened}`,
                  session.closed_at ? `Closed: ${isoStamp(session.closed_at, context.timezone)}` : "Closed: Register Still Open",
                  `Cash In/Out: ${money2(n(session.cash_difference))}`,
                  "Remarks:",
                ]
              }),
        columns: cols(["Type", "Opening", "Reversal", "Received", "Expected", "Closing", "Difference"], undefined, 1),
        rows: [
          ...[...methods.entries()].map(([method, amount]) => [
            method,
            "0.00",
            "0.00",
            money2(amount),
            money2(amount),
            "0.00",
            "0.00",
          ]),
          ["Totals", "0.00", "0.00", money2(payTotal), money2(payTotal), "0.00", "0.00"],
        ],
      })
    }

    sections.push({
      title: `${outlet.name} - Day Totals`,
      columns: cols(["Field", "Amount", "Type", "Count"], [2, 1, 1.4, 1], 1),
      rows: [
        ["Credit Sales", moneyComma(credit.reduce((sum, row) => sum + n(row.total), 0)), "Sales Bills", String(outletOrders.length)],
        ["FOC Total", moneyComma(foc.reduce((sum, row) => sum + n(row.total), 0)), "FOC", String(foc.length)],
        ["Refunds Given", moneyComma(outletRefunds.reduce((sum, row) => sum + n(row.amount), 0)), "Refund Bills", String(outletRefunds.length)],
        ["Total Discounts", moneyComma(outletOrders.reduce((sum, row) => sum + n(row.discount), 0)), "Void Bills", String(outletVoids.length)],
        ["Sub Total", moneyComma(outletOrders.reduce((sum, row) => sum + n(row.subtotal), 0)), "", ""],
        ["Tax", moneyComma(outletOrders.reduce((sum, row) => sum + n(row.tax), 0)), "", ""],
        ["Total", moneyComma(outletOrders.reduce((sum, row) => sum + n(row.total), 0)), "", ""],
        ["Payments Received", moneyComma(payTotal), "", ""],
        ["Credit Payments Received", "0.00", "", ""],
        ["Total Payments Received", moneyComma(payTotal), "", ""],
      ],
    })
  }

  return {
    csv: [salesHeader, ...salesRows],
    title: "Day Summary Report",
    meta: [`For ${ewityDay(from)}`, locationLine(context)],
    sections,
  }
}

async function productSalesTemplate(context: ReportContext): Promise<TemplateFile> {
  const supabase = await createClient()
  const lookup = await lookups(supabase, context.businessId)
  const { from, to } = periodOf(context)
  const orders = await ordersIn(supabase, context, "completed", from, to)
  const lines = await linesFor(supabase, context.businessId, orders.map((row) => row.id))
  const grouped = new Map<
    string,
    { product: ProductRow | undefined; name: string; sold: number; sales: number; discount: number; cost: number }
  >()
  const orderDiscount = new Map(orders.map((row) => [row.id, n(row.discount)]))
  const orderSales = new Map(orders.map((row) => [row.id, n(row.subtotal) || 1]))
  for (const line of lines) {
    if (!productAllowed(context, lookup, line.product_id) && line.product_id) continue
    const key = line.product_id ?? line.description
    const product = productOf(lookup, line.product_id)
    const current = grouped.get(key) ?? {
      product,
      name: product?.name ?? line.description,
      sold: 0,
      sales: 0,
      discount: 0,
      cost: 0,
    }
    const share = n(line.line_total) / (orderSales.get(line.order_id) || 1)
    current.sold += n(line.quantity)
    current.sales += n(line.line_total)
    current.discount += (orderDiscount.get(line.order_id) ?? 0) * share
    current.cost += n(line.unit_cost) * n(line.quantity)
    grouped.set(key, current)
  }
  const items = [...grouped.values()].sort((a, b) => b.sales - a.sales)
  const csv = [
    ["product", "brand", "category", "code", "unit", "sold", "total_sales_price", "discount", "net_sales", "total_cost_price", "profit"],
    ...items.map((row) => {
      const net = row.sales - row.discount
      return [
        row.name,
        brandName(lookup, row.product),
        categoryName(lookup, row.product),
        row.product?.sku ?? "",
        row.product?.unit ?? "pcs",
        qtyPlain(row.sold),
        money2(row.sales),
        money2(row.discount),
        money2(net),
        money2(row.cost),
        money2(net - row.cost),
      ]
    }),
  ]
  const pdfRows: string[][] = []
  let index = 1
  const byCategory = new Map<string, typeof items>()
  for (const item of items) {
    const category = categoryName(lookup, item.product) || "No category"
    const list = byCategory.get(category) ?? []
    list.push(item)
    byCategory.set(category, list)
  }
  for (const [category, list] of byCategory) {
    const sold = list.reduce((sum, row) => sum + row.sold, 0)
    const sales = list.reduce((sum, row) => sum + row.sales, 0)
    const discount = list.reduce((sum, row) => sum + row.discount, 0)
    const cost = list.reduce((sum, row) => sum + row.cost, 0)
    const net = sales - discount
    const profit = net - cost
    pdfRows.push([
      "",
      `Category: ${category}`,
      "",
      "",
      qty3(sold),
      moneyComma(sales),
      moneyComma(discount),
      moneyComma(net),
      moneyComma(cost),
      moneyComma(profit),
      `${net ? ((profit / net) * 100).toFixed(2) : "0.00"}%`,
    ])
    for (const row of list) {
      const netSales = row.sales - row.discount
      const profitRow = netSales - row.cost
      pdfRows.push([
        String(index),
        row.name,
        row.product?.sku ?? "",
        row.product?.unit ?? "pcs",
        qty3(row.sold),
        moneyComma(row.sales),
        moneyComma(row.discount),
        moneyComma(netSales),
        moneyComma(row.cost),
        moneyComma(profitRow),
        `${netSales ? ((profitRow / netSales) * 100).toFixed(2) : "0.00"}%`,
      ])
      index += 1
    }
  }
  const totalSales = items.reduce((sum, row) => sum + row.sales, 0)
  const totalDiscount = items.reduce((sum, row) => sum + row.discount, 0)
  const totalCost = items.reduce((sum, row) => sum + row.cost, 0)
  const totalNet = totalSales - totalDiscount
  const totalProfit = totalNet - totalCost
  return {
    csv,
    title: "Product Sales Report",
    meta: [`From ${ewityDay(from)} to ${ewityDay(to)}`, locationLine(context), "Types: sale", "Sub Types: n/a"],
    landscape: true,
    sections: [
      {
        columns: cols(
          ["No.", "Product", "Code", "Unit", "Sold", "Gross Sales", "Discounts", "Net Sales", "Total Cost", "Profit", "Margin"],
          [0.45, 2.1, 1.5, 0.55, 0.7, 1, 0.85, 1, 1, 0.85, 0.75],
          4,
        ),
        rows: pdfRows,
        note: `Total ${moneyComma(totalSales)} ${moneyComma(totalDiscount)} ${moneyComma(totalNet)} ${moneyComma(totalCost)} ${moneyComma(totalProfit)} ${totalNet ? ((totalProfit / totalNet) * 100).toFixed(2) : "0.00"}%. Discounts include each product's share of bill discounts. Net Sales exclude tax and fees. All Amounts are in ${context.currency}`,
      },
    ],
  }
}

async function periodSalesTemplate(context: ReportContext, formatId: string): Promise<TemplateFile> {
  const supabase = await createClient()
  const lookup = await lookups(supabase, context.businessId)
  const { from, to } = periodOf(context)
  const orders = await ordersIn(supabase, context, "completed", from, to)
  const voids = await ordersIn(supabase, context, "void", from, to)
  const lines = await linesFor(supabase, context.businessId, orders.map((row) => row.id))
  const bills = await billsForOrders(supabase, context.businessId, orders.map((row) => row.id))
  const billByOrder = new Map(bills.filter((row) => row.order_id).map((row) => [row.order_id as string, row]))
  const sessions = await sessionNumbers(supabase, context.businessId)
  const bounds = zonedBounds(from, to, context.timezone)
  const refunds = await fetchAll<ReturnRow>((start, end) =>
    supabase
      .from("sale_returns")
      .select("*")
      .eq("business_id", context.businessId)
      .gte("created_at", bounds.start)
      .lt("created_at", bounds.end)
      .range(start, end),
  )
  const header = [
    "Number",
    "Date",
    "Location",
    "Parent Bill",
    "Type",
    "Status",
    "Payment Status",
    "PO Number",
    "Customer",
    "Customer Mobile",
    "Register Session",
    "Total",
    "Total Sales Price",
    "Tax_GST @ 8%",
    "Tax_Plastic Bag Fee",
    "Total Tax",
    "Total Cost Price",
    "Profit",
    "Total Outstanding",
    "Due Date",
    "Due Status",
    "Days Overdue",
    "Bill Discount",
    "Line Discount",
    "Settled At",
    "Created By",
    "Employee",
    "Tags",
    "Total Fee",
  ]
  const csvRows = orders.map((order) => {
    const bill = billByOrder.get(order.id)
    const cost = lineCost(lines, order.id)
    const sales = n(order.subtotal)
    const outstanding = outstandingOf(bill)
    return [
      order.number,
      dayInZone(order.created_at, context.timezone),
      place(lookup, order.location_id),
      "",
      "sale",
      "settled",
      paymentStatus(bill, order),
      "",
      customerName(lookup, order.customer_id),
      customerPhone(lookup, order.customer_id),
      order.register_session_id ? (sessions.get(order.register_session_id) ?? "") : "",
      money2(n(order.total)),
      money2(sales),
      money2(n(order.tax)),
      "0",
      money2(n(order.tax)),
      money2(cost),
      money2(sales - cost),
      money2(outstanding),
      "",
      "",
      "",
      money2(n(order.discount)),
      "0.00",
      isoStamp(order.updated_at || order.created_at, context.timezone),
      userName(lookup, order.created_by),
      "",
      "",
      "0.00",
    ]
  })

  if (formatId === "sales") {
    return {
      csv: [header, ...csvRows],
      title: "Period Sales Detailed Summary",
      meta: [`For From ${ewityDay(from)} to ${ewityDay(to)}`, locationLine(context)],
      landscape: true,
      sections: [
        {
          columns: cols(["Number", "Date", "Location", "Customer", "Total", "Tax", "Outstanding"], undefined, 4),
          rows: orders.map((order) => [
            order.number,
            ewityDay(dayInZone(order.created_at, context.timezone)),
            place(lookup, order.location_id),
            customerName(lookup, order.customer_id),
            moneyComma(n(order.total)),
            moneyComma(n(order.tax)),
            moneyComma(outstandingOf(billByOrder.get(order.id))),
          ]),
        },
      ],
    }
  }

  if (formatId === "bills") {
    return {
      csv: [header, ...csvRows],
      title: "Period Sales Detailed Summary",
      meta: [`For From ${ewityDay(from)} to ${ewityDay(to)}`, locationLine(context)],
      landscape: true,
      sections: [
        {
          columns: cols(["Number", "Date", "Location", "Customer", "Total"], undefined, 4),
          rows: orders.map((order) => [
            order.number,
            ewityDay(dayInZone(order.created_at, context.timezone)),
            place(lookup, order.location_id),
            customerName(lookup, order.customer_id) || "Walk-in",
            moneyComma(n(order.total)),
          ]),
        },
      ],
    }
  }

  if (formatId === "bill-details") {
    const orderMap = new Map(orders.map((row) => [row.id, row]))
    const csv = [
      ["Number", "Product", "Code", "Quantity", "Sales Price", "Total"],
      ...lines.map((line) => [
        orderMap.get(line.order_id)?.number ?? "",
        line.description,
        productOf(lookup, line.product_id)?.sku ?? "",
        qtyPlain(n(line.quantity)),
        money2(n(line.unit_price)),
        money2(n(line.line_total)),
      ]),
    ]
    return {
      csv,
      title: "Period Sales Detailed Summary",
      meta: [`For From ${ewityDay(from)} to ${ewityDay(to)}`, locationLine(context)],
      landscape: true,
      sections: [{ columns: cols(csv[0], undefined, 3), rows: csv.slice(1) }],
    }
  }

  if (formatId === "hourly-sales") {
    const hours = new Map<string, { bills: number; sales: number }>()
    for (const order of orders) {
      const hour = isoStamp(order.created_at, context.timezone).slice(0, 13)
      const current = hours.get(hour) ?? { bills: 0, sales: 0 }
      current.bills += 1
      current.sales += n(order.total)
      hours.set(hour, current)
    }
    const csv = [
      ["Hour", "Bills", "Sales"],
      ...[...hours.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([hour, row]) => [hour, String(row.bills), money2(row.sales)]),
    ]
    return {
      csv,
      title: "Period Sales Detailed Summary",
      meta: [`For From ${ewityDay(from)} to ${ewityDay(to)}`, locationLine(context)],
      sections: [{ columns: cols(csv[0], undefined, 1), rows: csv.slice(1) }],
    }
  }

  const credit = orders.filter((row) => billByOrder.get(row.id)?.status === "open")
  const foc = orders.filter((row) => n(row.total) === 0)
  const gross = orders.reduce((sum, row) => sum + n(row.subtotal), 0)
  const discount = orders.reduce((sum, row) => sum + n(row.discount), 0)
  const tax = orders.reduce((sum, row) => sum + n(row.tax), 0)
  const total = orders.reduce((sum, row) => sum + n(row.total), 0)
  const byLocation = new Map<string, { bills: number; gross: number; discount: number; net: number }>()
  for (const order of orders) {
    const key = place(lookup, order.location_id) || "Location"
    const current = byLocation.get(key) ?? { bills: 0, gross: 0, discount: 0, net: 0 }
    current.bills += 1
    current.gross += n(order.subtotal)
    current.discount += n(order.discount)
    current.net += n(order.subtotal) - n(order.discount)
    byLocation.set(key, current)
  }
  const byCategory = new Map<string, { qty: number; gross: number }>()
  for (const line of lines) {
    const category = categoryName(lookup, productOf(lookup, line.product_id)) || "(N/A)"
    const current = byCategory.get(category) ?? { qty: 0, gross: 0 }
    current.qty += n(line.quantity)
    current.gross += n(line.line_total)
    byCategory.set(category, current)
  }
  return {
    csv: [header, ...csvRows],
    title: "Period Sales Detailed Summary",
    meta: [`For From ${ewityDay(from)} to ${ewityDay(to)}`, locationLine(context)],
    sections: [
      {
        title: "Summary",
        columns: cols(["Field", "Amount", "Type", "Count"], [2, 1, 1.4, 1], 1),
        rows: [
          ["Credit Sales Total", moneyComma(credit.reduce((sum, row) => sum + n(row.total), 0)), "Sales Bills", String(orders.length)],
          ["FOC Total", moneyComma(0), "FOC Bills", String(foc.length)],
          ["Refunds Total", moneyComma(refunds.reduce((sum, row) => sum + n(row.amount), 0)), "Refund Bills", String(refunds.length)],
          ["", "", "Void Bills", String(voids.length)],
          ["Gross Sales", moneyComma(gross), "", ""],
          ["Total Bills", String(orders.length), "", ""],
          ["Total Discounts", moneyComma(discount), "", ""],
          ["Net Sales", moneyComma(gross - discount), "Total Covers", "0"],
          ["Total Fees", "0.00", "Sales per Cover", "0.00"],
          ["Total Tax", moneyComma(tax), "", ""],
          ["Total Sales", moneyComma(total), "", ""],
        ],
      },
      {
        title: "Sales Breakdown by Locations",
        columns: cols(["Location", "Bills", "Gross Sales", "Discounts", "Net Sales", "% of All"], undefined, 1),
        rows: [
          ...[...byLocation.entries()].map(([location, row]) => [
            location,
            String(row.bills),
            moneyComma(row.gross),
            moneyComma(row.discount),
            moneyComma(row.net),
            `${gross ? ((row.gross / gross) * 100).toFixed(2) : "0.00"} %`,
          ]),
          ["", String(orders.length), moneyComma(gross), moneyComma(discount), moneyComma(gross - discount), "100.00%"],
        ],
      },
      {
        title: "Sales Breakdown by Root Categories",
        columns: cols(["Category", "Unit Quantity", "Gross Sales", "Discounts", "Net Sales", "% of All"], undefined, 1),
        rows: [...byCategory.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([category, row]) => [
            category,
            qtyPlain(row.qty),
            moneyComma(row.gross),
            "0.00",
            moneyComma(row.gross),
            `${gross ? ((row.gross / gross) * 100).toFixed(2) : "0.00"} %`,
          ]),
      },
    ],
  }
}

async function customerSalesTemplate(context: ReportContext): Promise<TemplateFile> {
  const supabase = await createClient()
  const lookup = await lookups(supabase, context.businessId)
  const { from, to } = periodOf(context)
  const orders = (await ordersIn(supabase, context, "completed", from, to)).filter((row) => row.customer_id)
  const grouped = new Map<string, { name: string; last: string; bills: number; total: number }>()
  for (const order of orders) {
    const key = order.customer_id as string
    const current = grouped.get(key) ?? { name: customerName(lookup, key), last: order.created_at, bills: 0, total: 0 }
    current.bills += 1
    current.total += n(order.total)
    if (order.created_at > current.last) current.last = order.created_at
    grouped.set(key, current)
  }
  const items = [...grouped.entries()]
  const csv = [
    ["Id", "Name", "Birthday", "Last Bill", "Loyalty Program", "Loyalty Points", "Number of Bills", "Bill Total"],
    ...items.map(([id, row]) => [id, row.name, "", dayInZone(row.last, context.timezone), "", "", String(row.bills), money2(row.total)]),
  ]
  return {
    csv,
    title: "Period Customer Summary",
    meta: [locationLine(context), `From ${ewityDay(from)} to ${ewityDay(to)}`, "For Types sale", "For Sub Types n/a"],
    sections: [
      {
        columns: cols(["Customer", "Birthday", "Last Bill", "Loyalty Program", "Loyalty Points", "Number of Bills", "Total"], [2.2, 1, 1, 1.2, 1, 1, 1], 5),
        rows: items.map(([, row]) => [
          row.name,
          "",
          ewityDay(dayInZone(row.last, context.timezone)),
          "",
          "",
          String(row.bills),
          moneyComma(row.total),
        ]),
        note: `Totals ${items.reduce((sum, [, row]) => sum + row.bills, 0)} ${moneyComma(items.reduce((sum, [, row]) => sum + row.total, 0))}. All Amounts are in ${context.currency}`,
      },
    ],
  }
}

async function outstandingTemplate(context: ReportContext, formatId: string): Promise<TemplateFile> {
  const supabase = await createClient()
  const lookup = await lookups(supabase, context.businessId)
  const bills = await fetchAll<BillRow>((start, end) =>
    supabase.from("bills").select("*").eq("business_id", context.businessId).eq("status", "open").order("created_at").range(start, end),
  )
  const orders = await fetchAll<Pick<OrderRow, "id" | "location_id" | "number" | "created_at" | "tax" | "total">>((start, end) =>
    supabase.from("orders").select("id, location_id, number, created_at, tax, total").eq("business_id", context.businessId).range(start, end),
  )
  const orderMap = new Map(orders.map((row) => [row.id, row]))
  const payments = await fetchAll<PayRow>((start, end) =>
    supabase.from("payments").select("*").eq("business_id", context.businessId).eq("status", "succeeded").range(start, end),
  )
  const items = bills.filter((bill) => {
    if (context.range.customer && bill.customer_id !== context.range.customer) return false
    if (!context.range.location) return true
    const order = bill.order_id ? orderMap.get(bill.order_id) : null
    return order?.location_id === context.range.location
  })
  const paidOf = (bill: BillRow) =>
    payments.filter((row) => row.bill_id === bill.id || (bill.order_id && row.order_id === bill.order_id)).reduce((sum, row) => sum + n(row.amount), 0)
  const header = [
    "Number",
    "Date",
    "Location",
    "Type",
    "Status",
    "Payment Status",
    "Customer",
    "Customer Mobile",
    "Total Tax",
    "Total",
    "Paid",
    "Total Outstanding",
    "Due Date",
    "Due Status",
    "Days Overdue",
  ]
  const csvRows = items.map((bill) => {
    const order = bill.order_id ? orderMap.get(bill.order_id) : null
    const paid = paidOf(bill)
    return [
      bill.number,
      dayInZone(bill.issued_at ?? bill.created_at, context.timezone),
      place(lookup, order?.location_id),
      "sale",
      "settled",
      "payment-pending",
      customerName(lookup, bill.customer_id),
      customerPhone(lookup, bill.customer_id),
      money2(n(bill.tax)),
      money2(n(bill.total)),
      money2(paid),
      money2(n(bill.total) - paid),
      "",
      "",
      "",
    ]
  })
  if (formatId.includes("customer")) {
    const grouped = new Map<string, { bills: number; total: number }>()
    for (const bill of items) {
      const name = customerName(lookup, bill.customer_id) || "Walk-in"
      const current = grouped.get(name) ?? { bills: 0, total: 0 }
      current.bills += 1
      current.total += n(bill.total) - paidOf(bill)
      grouped.set(name, current)
    }
    const csv = [
      ["Customer", "Bills", "Outstanding"],
      ...[...grouped.entries()].map(([name, row]) => [name, String(row.bills), money2(row.total)]),
    ]
    return {
      csv,
      title: "Outstanding Bills",
      meta: [`Upto ${ewityDay(context.range.to || todayInZone(context.timezone))}`, locationLine(context)],
      sections: [{ columns: cols(csv[0], undefined, 1), rows: csv.slice(1) }],
    }
  }
  return {
    csv: [header, ...csvRows],
    title: "Outstanding Bills",
    meta: [`Upto ${ewityDay(todayInZone(context.timezone))}`, locationLine(context)],
    landscape: true,
    sections: [
      {
        columns: cols(["Number", "Location", "Date", "Type", "Customer", "Bill Total", "Paid", "Outstanding"], [1.1, 1.4, 1, 0.7, 2, 1, 0.8, 1], 5),
        rows: items.map((bill) => {
          const order = bill.order_id ? orderMap.get(bill.order_id) : null
          const paid = paidOf(bill)
          return [
            bill.number,
            place(lookup, order?.location_id),
            ewityDay(dayInZone(bill.issued_at ?? bill.created_at, context.timezone)),
            "Sale",
            customerName(lookup, bill.customer_id),
            moneyComma(n(bill.total)),
            moneyComma(paid),
            moneyComma(n(bill.total) - paid),
          ]
        }),
        note: `Totals ${moneyComma(items.reduce((sum, row) => sum + n(row.total), 0))} ${moneyComma(items.reduce((sum, row) => sum + paidOf(row), 0))} ${moneyComma(items.reduce((sum, row) => sum + n(row.total) - paidOf(row), 0))}. All Amounts are in ${context.currency}`,
      },
    ],
  }
}

async function focTemplate(context: ReportContext, formatId: string): Promise<TemplateFile> {
  const supabase = await createClient()
  const lookup = await lookups(supabase, context.businessId)
  const { from, to } = periodOf(context)
  const orders = (await ordersIn(supabase, context, "completed", from, to)).filter((row) => n(row.total) === 0)
  const lines = await linesFor(supabase, context.businessId, orders.map((row) => row.id))
  const header = ["Number", "Bill Date", "Location", "Customer", "Total Cost", "Total"]
  const rows = orders.map((order) => [
    order.number,
    ewityDay(dayInZone(order.created_at, context.timezone)),
    place(lookup, order.location_id),
    customerName(lookup, order.customer_id),
    money2(lineCost(lines, order.id)),
    money2(n(order.total)),
  ])
  if (formatId.includes("customer")) {
    const grouped = new Map<string, { bills: number; cost: number }>()
    for (const order of orders) {
      const name = customerName(lookup, order.customer_id) || "Walk-in"
      const current = grouped.get(name) ?? { bills: 0, cost: 0 }
      current.bills += 1
      current.cost += lineCost(lines, order.id)
      grouped.set(name, current)
    }
    const csv = [
      ["Customer", "Bills", "Total Cost"],
      ...[...grouped.entries()].map(([name, row]) => [name, String(row.bills), money2(row.cost)]),
    ]
    return {
      csv: formatId === "foc-bills" ? [header, ...rows] : csv,
      title: "FOC Bills",
      meta: [locationLine(context), `From ${ewityDay(from)} to ${ewityDay(to)}`],
      sections: [{ columns: cols(csv[0], undefined, 1), rows: csv.slice(1) }],
    }
  }
  return {
    csv: formatId === "foc-bill-details"
      ? [
          ["Number", "Product", "Quantity", "Cost", "Total"],
          ...lines.map((line) => {
            const order = orders.find((row) => row.id === line.order_id)
            return [order?.number ?? "", line.description, qtyPlain(n(line.quantity)), money2(n(line.unit_cost) * n(line.quantity)), money2(n(line.line_total))]
          }),
        ]
      : [header, ...rows],
    title: "FOC Bills",
    meta: [locationLine(context), `From ${ewityDay(from)} to ${ewityDay(to)}`],
    sections: [
      {
        columns: cols(header, undefined, 4),
        rows,
        note: `Count: ${orders.length} ${money2(orders.reduce((sum, row) => sum + lineCost(lines, row.id), 0))} ${money2(0)}`,
      },
    ],
  }
}

async function salesVoidTemplate(context: ReportContext): Promise<TemplateFile> {
  const supabase = await createClient()
  const lookup = await lookups(supabase, context.businessId)
  const { from, to } = periodOf(context)
  const orders = await ordersIn(supabase, context, "void", from, to)
  const rows = orders.map((order) => [
    order.number,
    ewityDay(dayInZone(order.created_at, context.timezone)),
    place(lookup, order.location_id),
    ewityStamp(order.updated_at || order.created_at, context.timezone),
    userName(lookup, order.created_by),
    money2(n(order.total)),
  ])
  return {
    csv: [["Number", "Bill Date", "Location", "Voided On", "Voided By", "Bill Total"], ...rows],
    title: "Voided Sales Report",
    meta: [locationLine(context), `From ${ewityDay(from)} to ${ewityDay(to)}`],
    sections: [
      {
        columns: cols(["Number", "Bill Date", "Location", "Voided On", "Voided By", "Bill Total"], undefined, 5),
        rows,
        note: `Count: ${orders.length} ${money2(orders.reduce((sum, row) => sum + n(row.total), 0))}`,
      },
    ],
  }
}

async function taxFeesTemplate(context: ReportContext): Promise<TemplateFile> {
  const supabase = await createClient()
  const lookup = await lookups(supabase, context.businessId)
  const { from, to } = periodOf(context)
  const orders = await ordersIn(supabase, context, "completed", from, to)
  const bounds = zonedBounds(from, to, context.timezone)
  const refunds = await fetchAll<ReturnRow>((start, end) =>
    supabase
      .from("sale_returns")
      .select("*")
      .eq("business_id", context.businessId)
      .gte("created_at", bounds.start)
      .lt("created_at", bounds.end)
      .range(start, end),
  )
  const byOutlet = new Map<string, { net: number; tax: number }>()
  for (const order of orders) {
    const key = place(lookup, order.location_id) || "Location"
    const current = byOutlet.get(key) ?? { net: 0, tax: 0 }
    current.net += n(order.subtotal) - n(order.discount)
    current.tax += n(order.tax)
    byOutlet.set(key, current)
  }
  const rows = [...byOutlet.entries()].map(([outlet, row]) => [outlet, moneyComma(row.net), moneyComma(row.tax), "-"])
  const net = [...byOutlet.values()].reduce((sum, row) => sum + row.net, 0)
  const tax = [...byOutlet.values()].reduce((sum, row) => sum + row.tax, 0)
  return {
    csv: [["Outlet", "Net Sales", "GST @ 8%", "Plastic Bag Fee"], ...rows, ["Totals", money2(net), money2(tax), "0.00"]],
    title: "Tax and Fees Report",
    meta: [`From ${ewityDay(from)} to ${ewityDay(to)}`],
    sections: [
      {
        columns: cols(["Outlet", "*Net Sales", "GST @ 8%", "Plastic Bag Fee"], undefined, 1),
        rows: [...rows, ["Totals", moneyComma(net), moneyComma(tax), "0.00"]],
        note: `* Net Sales are sales and refunds after all discounts, excluding tax and fees. Refunds in period: ${refunds.length}. All Amounts are in ${context.currency}`,
      },
    ],
  }
}

async function miraTemplate(context: ReportContext, formatId: string): Promise<TemplateFile> {
  const supabase = await createClient()
  const { from, to } = periodOf(context)
  const orders = await ordersIn(supabase, context, "completed", from, to)
  if (formatId === "output-invoices" || formatId === "output-statement") {
    const csv = [
      ["Bill", "Date", "Taxable", "Tax", "Total"],
      ...orders.map((row) => [row.number, dayInZone(row.created_at, context.timezone), money2(n(row.total) - n(row.tax)), money2(n(row.tax)), money2(n(row.total))]),
    ]
    return {
      csv,
      title: "MIRA Tax Report",
      meta: [`From ${ewityDay(from)} to ${ewityDay(to)}`],
      sections: [{ columns: cols(csv[0], undefined, 2), rows: csv.slice(1) }],
    }
  }
  const taxed = orders.filter((order) => n(order.tax) > 0)
  const output = taxed.reduce((sum, order) => sum + n(order.tax), 0)
  const taxable = taxed.reduce((sum, order) => sum + n(order.total) - n(order.tax), 0)
  const csv = [
    ["Line", "Detail", "Amount"],
    ["Standard-rated supplies", `${taxed.length} bills`, money2(taxable)],
    ["Output tax", "GST collected on sales", money2(output)],
    ["Input tax", "Purchases have no claimable or unclaimable input-tax flag.", "0.00"],
  ]
  return {
    csv,
    title: "MIRA Tax Report",
    meta: [`From ${ewityDay(from)} to ${ewityDay(to)}`],
    sections: [{ columns: cols(csv[0], undefined, 2), rows: csv.slice(1) }],
  }
}

async function inventoryOverviewTemplate(context: ReportContext): Promise<TemplateFile> {
  const supabase = await createClient()
  const lookup = await lookups(supabase, context.businessId)
  const balances = await fetchAll<BalanceRow>((start, end) =>
    supabase.from("inventory_balances").select("*").eq("business_id", context.businessId).range(start, end),
  )
  const onHand = new Map<string, number>()
  for (const row of balances) {
    if (context.range.location && row.location_id !== context.range.location) continue
    onHand.set(row.product_id, (onHand.get(row.product_id) ?? 0) + n(row.quantity))
  }
  const items = lookup.productList
    .filter((product) => productAllowed(context, lookup, product.id) && product.track_inventory)
    .filter((product) => {
      const count = onHand.get(product.id) ?? 0
      if (context.range.stock === "in") return count > 0
      if (context.range.stock === "out") return count <= 0
      return true
    })
    .sort((a, b) => a.name.localeCompare(b.name))
  const csv = [
    ["Id", "Name", "SKU", "Barcode", "Serialized Inventory", "Brand", "Category", "Unit", "Unit Scale", "Cost Price", "Sales Price", "Count", "Value"],
    ...items.map((product) => {
      const count = onHand.get(product.id) ?? 0
      return [
        `Variant/${product.id}`,
        product.name,
        product.sku,
        product.barcode ?? "",
        "0",
        brandName(lookup, product),
        categoryName(lookup, product),
        product.unit,
        product.pack_size || "1",
        String(n(product.cost)),
        String(n(product.price)),
        qtyPlain(count),
        money2(count * n(product.cost)),
      ]
    }),
  ]
  return {
    csv,
    title: "Inventory Overview",
    meta: [locationLine(context), `On ${formatInZone(new Date().toISOString(), context.timezone)}`],
    sections: [
      {
        columns: cols(["No", "Product", "SKU", "Unit", "Cost Price", "Sales Price", "Count", "Value"], [0.5, 2.4, 0.8, 0.6, 0.9, 0.9, 0.7, 0.9], 4),
        rows: items.map((product, index) => {
          const count = onHand.get(product.id) ?? 0
          return [
            String(index + 1),
            product.name,
            product.sku,
            product.unit,
            money2(n(product.cost)),
            money2(n(product.price)),
            qtyPlain(count),
            money2(count * n(product.cost)),
          ]
        }),
      },
    ],
  }
}

async function inventoryMoves(supabase: Client, context: ReportContext, from: string, to: string) {
  const bounds = zonedBounds(from, to, context.timezone)
  return fetchAll<MoveRow>((start, end) => {
    let query = supabase
      .from("inventory_movements")
      .select("*")
      .eq("business_id", context.businessId)
      .gte("created_at", bounds.start)
      .lt("created_at", bounds.end)
      .order("created_at")
      .range(start, end)
    if (context.range.location) query = query.eq("location_id", context.range.location)
    return query
  })
}

async function inventoryChangesSummaryTemplate(context: ReportContext): Promise<TemplateFile> {
  const supabase = await createClient()
  const lookup = await lookups(supabase, context.businessId)
  const { from, to } = periodOf(context)
  const moves = (await inventoryMoves(supabase, context, from, to)).filter((move) => productAllowed(context, lookup, move.product_id))
  const balances = await fetchAll<BalanceRow>((start, end) =>
    supabase.from("inventory_balances").select("*").eq("business_id", context.businessId).range(start, end),
  )
  const close = balances
    .filter((row) => !context.range.location || row.location_id === context.range.location)
    .filter((row) => productAllowed(context, lookup, row.product_id))
    .reduce((sum, row) => sum + n(row.quantity) * n(productOf(lookup, row.product_id)?.cost), 0)
  const grouped = new Map<string, { count: number; value: number }>()
  for (const move of moves) {
    const label = changeLabel(move.reason)
    const current = grouped.get(label) ?? { count: 0, value: 0 }
    current.count += Math.abs(n(move.quantity))
    current.value += n(move.quantity) * n(productOf(lookup, move.product_id)?.cost)
    grouped.set(label, current)
  }
  const periodValue = moves.reduce((sum, move) => sum + n(move.quantity) * n(productOf(lookup, move.product_id)?.cost), 0)
  const rows = [
    ["Open", "", moneyComma(close - periodValue)],
    ["Receive Stock", String(grouped.get("Receive Stock")?.count ?? 0), moneyComma(grouped.get("Receive Stock")?.value ?? 0)],
    ["Recipe Prepared", String(grouped.get("Recipe Prepared")?.count ?? 0), moneyComma(grouped.get("Recipe Prepared")?.value ?? 0)],
    ["Consumed for Recipe", String(grouped.get("Consumed for Recipe")?.count ?? 0), moneyComma(grouped.get("Consumed for Recipe")?.value ?? 0)],
    ["Sale", String(grouped.get("Sale")?.count ?? 0), moneyComma(grouped.get("Sale")?.value ?? 0)],
    ["Transfer Issue", String(grouped.get("Transfer Issue")?.count ?? 0), moneyComma(grouped.get("Transfer Issue")?.value ?? 0)],
    ["Transfer Receive", String(grouped.get("Transfer Receive")?.count ?? 0), moneyComma(grouped.get("Transfer Receive")?.value ?? 0)],
    ["Cost Price Changes", "", "0.00"],
    ["Close", "", moneyComma(close)],
  ]
  return {
    csv: [["Change Type", "Count", "Value"], ...rows],
    title: "Inventory Changes Summary",
    meta: [`From ${ewityDay(from)} to ${ewityDay(to)}`, locationLine(context)],
    sections: [{ columns: cols(["Change Type", "Count", "Value"], undefined, 1), rows }],
  }
}

async function inventoryChangesTemplate(context: ReportContext, formatId: string): Promise<TemplateFile> {
  const supabase = await createClient()
  const lookup = await lookups(supabase, context.businessId)
  const { from, to } = periodOf(context)
  if (formatId === "adjustments") {
    const moves = (await inventoryMoves(supabase, context, from, to)).filter(
      (move) => move.reason === "adjustment" && productAllowed(context, lookup, move.product_id),
    )
    const csv = [
      ["Date", "Location", "Created By", "Product", "SKU", "Count", "Value"],
      ...moves.map((move) => {
        const product = productOf(lookup, move.product_id)
        return [
          ewityStamp(move.created_at, context.timezone),
          place(lookup, move.location_id),
          userName(lookup, move.created_by),
          product?.name ?? "",
          product?.sku ?? "",
          qtyPlain(n(move.quantity)),
          money2(n(move.quantity) * n(product?.cost)),
        ]
      }),
    ]
    return {
      csv,
      title: "Inventory Changes Report",
      meta: [`From ${ewityDay(from)} to ${ewityDay(to)}`, locationLine(context)],
      landscape: true,
      sections: [{ columns: cols(csv[0], undefined, 5), rows: csv.slice(1) }],
    }
  }
  const moves = (await inventoryMoves(supabase, context, from, to)).filter((move) => productAllowed(context, lookup, move.product_id))
  const balances = await fetchAll<BalanceRow>((start, end) =>
    supabase.from("inventory_balances").select("*").eq("business_id", context.businessId).range(start, end),
  )
  const closeCount = new Map<string, number>()
  for (const row of balances) {
    if (context.range.location && row.location_id !== context.range.location) continue
    closeCount.set(row.product_id, (closeCount.get(row.product_id) ?? 0) + n(row.quantity))
  }
  const grouped = new Map<string, Record<string, number>>()
  for (const move of moves) {
    const current = grouped.get(move.product_id) ?? {}
    const label = changeLabel(move.reason)
    current[`${label}_count`] = (current[`${label}_count`] ?? 0) + n(move.quantity)
    current[`${label}_value`] = (current[`${label}_value`] ?? 0) + n(move.quantity) * n(productOf(lookup, move.product_id)?.cost)
    current.net = (current.net ?? 0) + n(move.quantity)
    grouped.set(move.product_id, current)
  }
  const header = [
    "variant_id",
    "product",
    "category",
    "code",
    "unit",
    "Open_count",
    "Open_value",
    "Sale_count",
    "Sale_value",
    "Receive Stock_count",
    "Receive Stock_value",
    "Transfer Issue_count",
    "Transfer Issue_value",
    "Transfer Receive_count",
    "Transfer Receive_value",
    "Consumed for Recipe_count",
    "Consumed for Recipe_value",
    "Recipe Prepared_count",
    "Recipe Prepared_value",
    "Cost Price Changes_value",
    "Close_count",
    "Close_value",
  ]
  const productIds = new Set([...grouped.keys(), ...closeCount.keys()])
  const rows = [...productIds]
    .filter((id) => productAllowed(context, lookup, id))
    .map((id) => {
      const product = productOf(lookup, id)
      const stats = grouped.get(id) ?? {}
      const close = closeCount.get(id) ?? 0
      const open = close - (stats.net ?? 0)
      const cost = n(product?.cost)
      return [
        id,
        product?.name ?? "",
        categoryName(lookup, product),
        product?.sku ?? "",
        product?.unit ?? "pcs",
        qtyPlain(open),
        money2(open * cost),
        qtyPlain(stats.Sale_count ?? 0),
        money2(stats.Sale_value ?? 0),
        qtyPlain(stats["Receive Stock_count"] ?? 0),
        money2(stats["Receive Stock_value"] ?? 0),
        qtyPlain(stats["Transfer Issue_count"] ?? 0),
        money2(stats["Transfer Issue_value"] ?? 0),
        qtyPlain(stats["Transfer Receive_count"] ?? 0),
        money2(stats["Transfer Receive_value"] ?? 0),
        qtyPlain(stats["Consumed for Recipe_count"] ?? 0),
        money2(stats["Consumed for Recipe_value"] ?? 0),
        qtyPlain(stats["Recipe Prepared_count"] ?? 0),
        money2(stats["Recipe Prepared_value"] ?? 0),
        "0",
        qtyPlain(close),
        money2(close * cost),
      ]
    })
    .sort((a, b) => a[1].localeCompare(b[1]))
  return {
    csv: [header, ...rows],
    title: "Inventory Changes Report",
    meta: [`From ${ewityDay(from)} to ${ewityDay(to)}`, locationLine(context)],
    landscape: true,
    sections: [
      {
        columns: cols(["Item", "Unit", "Open", "Sale", "Receive Stock", "Transfer Issue", "Transfer Receive", "Close"], undefined, 2),
        rows: rows.map((row) => [row[1], row[4], row[5], row[7], row[9], row[11], row[13], row[20]]),
      },
    ],
  }
}

async function detailedInventoryTemplate(context: ReportContext): Promise<TemplateFile> {
  const supabase = await createClient()
  const lookup = await lookups(supabase, context.businessId)
  const { from, to } = periodOf(context)
  const moves = (await inventoryMoves(supabase, context, from, to)).filter(
    (move) => productAllowed(context, lookup, move.product_id) && (!context.range.change || move.reason === context.range.change),
  )
  const csv = [
    ["Date", "Location", "Created By", "Product", "Category", "SKU", "Type", "Unit", "Unit Cost Price", "Count", "Value"],
    ...moves.map((move) => {
      const product = productOf(lookup, move.product_id)
      return [
        ewityStamp(move.created_at, context.timezone),
        place(lookup, move.location_id),
        userName(lookup, move.created_by),
        product?.name ?? "",
        categoryName(lookup, product),
        product?.sku ?? "",
        changeLabel(move.reason),
        product?.unit ?? "pcs",
        String(n(product?.cost)),
        qtyPlain(n(move.quantity)),
        money2(n(move.quantity) * n(product?.cost)),
      ]
    }),
  ]
  return {
    csv,
    title: "Stock Change Details",
    meta: [
      `From ${ewityDay(from)} to ${ewityDay(to)}`,
      locationLine(context),
      "Types adjustment, receive, receive-void, sale, void, refund, transfer, transfer-receive, recipe, recipe-consumed, stock-count",
    ],
    landscape: true,
    sections: [
      {
        columns: cols(["Date", "Location", "User", "Product", "Type", "Count", "Value"], [1.6, 1.3, 1, 2, 1, 1, 0.8], 5),
        rows: moves.map((move) => {
          const product = productOf(lookup, move.product_id)
          return [
            isoStamp(move.created_at, context.timezone),
            place(lookup, move.location_id),
            userName(lookup, move.created_by),
            product?.name ?? "",
            changeLabel(move.reason),
            `${qty3(n(move.quantity))} ${product?.unit ?? "pcs"}`,
            money2(n(move.quantity) * n(product?.cost)),
          ]
        }),
      },
    ],
  }
}

async function inventoryAgingTemplate(context: ReportContext): Promise<TemplateFile> {
  const supabase = await createClient()
  const lookup = await lookups(supabase, context.businessId)
  const balances = await fetchAll<BalanceRow>((start, end) =>
    supabase.from("inventory_balances").select("*").eq("business_id", context.businessId).range(start, end),
  )
  const moves = await fetchAll<MoveRow>((start, end) =>
    supabase.from("inventory_movements").select("*").eq("business_id", context.businessId).gt("quantity", 0).order("created_at").range(start, end),
  )
  const firstIn = new Map<string, string>()
  for (const move of moves) {
    if (!firstIn.has(move.product_id)) firstIn.set(move.product_id, move.created_at)
  }
  const onHand = new Map<string, number>()
  for (const row of balances) {
    if (context.range.location && row.location_id !== context.range.location) continue
    if (!productAllowed(context, lookup, row.product_id)) continue
    onHand.set(row.product_id, (onHand.get(row.product_id) ?? 0) + n(row.quantity))
  }
  const today = todayInZone(context.timezone)
  const todayMs = Date.parse(`${today}T12:00:00Z`)
  const header = ["Variant ID", "Name", "Unit", "Opening Value", "Opening Count", ...AGE_MONTHS.flatMap((month) => [`${month} Value`, `${month} Count`])]
  const rows = [...onHand.entries()]
    .filter(([, count]) => count !== 0)
    .map(([id, count]) => {
      const product = productOf(lookup, id)
      const cost = n(product?.cost)
      const arrived = firstIn.get(id)
      const age = arrived ? Math.max(0, Math.round((todayMs - Date.parse(`${dayInZone(arrived, context.timezone)}T12:00:00Z`)) / 86400000)) : 0
      const buckets = AGE_MONTHS.map((_, index) => (age >= index * 30 ? count : 0))
      return [
        id,
        product?.name ?? "",
        product?.unit ?? "pcs",
        String(count * cost),
        qtyPlain(count),
        ...buckets.flatMap((qty) => [String(qty * cost), qtyPlain(qty)]),
      ]
    })
  return {
    csv: [header, ...rows],
    title: "Inventory Aging Report",
    meta: ["Type - Cumulative Aging", context.range.location ? locationLine(context) : "For All Locations", "All Categories"],
    landscape: true,
    sections: [
      {
        columns: cols(["Item", "Unit", "Opening", ...AGE_MONTHS], [2, 0.6, 0.8, ...AGE_MONTHS.map(() => 0.6)], 2),
        rows: rows.map((row) => [row[1], row[2], row[4], ...AGE_MONTHS.map((_, index) => row[5 + index * 2 + 1])]),
      },
    ],
  }
}

async function lowStockTemplate(context: ReportContext, company: boolean): Promise<TemplateFile> {
  const supabase = await createClient()
  const lookup = await lookups(supabase, context.businessId)
  const balances = await fetchAll<BalanceRow>((start, end) =>
    supabase.from("inventory_balances").select("*").eq("business_id", context.businessId).range(start, end),
  )
  const onHand = new Map<string, number>()
  for (const row of balances) {
    if (!company && context.range.location && row.location_id !== context.range.location) continue
    onHand.set(row.product_id, (onHand.get(row.product_id) ?? 0) + n(row.quantity))
  }
  const items = lookup.productList
    .filter((product) => productAllowed(context, lookup, product.id) && product.track_inventory)
    .map((product) => ({
      product,
      count: onHand.get(product.id) ?? 0,
      reorder: company ? n(product.company_reorder_level || product.reorder_level) : n(product.reorder_level),
    }))
    .filter((row) => row.count <= row.reorder)
    .sort((a, b) => a.count - b.count || a.product.name.localeCompare(b.product.name))
  const csv = [
    ["product_name", "sku", "barcode", "unit", "count", "reorder_limit"],
    ...items.map((row) => [row.product.name, row.product.sku, row.product.barcode ?? "", row.product.unit, qtyPlain(row.count), qtyPlain(row.reorder)]),
  ]
  return {
    csv,
    title: company ? "Company Low Stock" : "Location Low Stock",
    meta: company
      ? [`On ${formatInZone(new Date().toISOString(), context.timezone)}`]
      : [locationLine(context), `On ${formatInZone(new Date().toISOString(), context.timezone)}`],
    sections: [
      {
        columns: cols(["No", "Product", "SKU", "Unit", "Count", company ? "Company Reorder Limit" : "Reorder Limit"], [0.5, 2.6, 0.8, 0.6, 0.7, 1], 4),
        rows: items.map((row, index) => [
          String(index + 1),
          row.product.name,
          row.product.sku,
          row.product.unit,
          qtyPlain(row.count),
          qtyPlain(row.reorder),
        ]),
      },
    ],
  }
}

async function batchTemplate(context: ReportContext, kind: "expiry" | "expired" | "in-stock"): Promise<TemplateFile> {
  const supabase = await createClient()
  const lookup = await lookups(supabase, context.businessId)
  const today = todayInZone(context.timezone)
  const { from, to } = periodOf(context)
  const batches = (
    await fetchAll<BatchRow>((start, end) =>
      supabase.from("batches").select("*").eq("business_id", context.businessId).range(start, end),
    )
  ).filter((row) => {
    if (context.range.location && row.location_id !== context.range.location) return false
    if (!productAllowed(context, lookup, row.product_id)) return false
    if (kind === "in-stock") return n(row.quantity) > 0
    if (kind === "expired") return Boolean(row.expires_on && row.expires_on < from && n(row.quantity) > 0)
    return Boolean(row.expires_on && row.expires_on >= from && row.expires_on <= to)
  })
  if (kind === "expiry") {
    const csv = [
      ["Product", "Code", "Batch Number", "Expiry Date", "Quantity Left"],
      ...batches.map((row) => {
        const product = productOf(lookup, row.product_id)
        return [product?.name ?? "", product?.sku ?? "", row.lot_code, row.expires_on ? ewityDay(row.expires_on) : "", qtyPlain(n(row.quantity))]
      }),
    ]
    return {
      csv,
      title: "Batch Expiry Report",
      meta: [locationLine(context), `Between ${from} to ${to}`],
      sections: [
        {
          columns: cols(csv[0], undefined, 4),
          rows: csv.slice(1),
          note: `Count: ${batches.length} ${qtyPlain(batches.reduce((sum, row) => sum + n(row.quantity), 0))}`,
        },
      ],
    }
  }
  if (kind === "expired") {
    const csv = [
      ["Product", "Sku", "Batch Number", "Expiry Date", "Unit", "Unit Quantity"],
      ...batches.map((row) => {
        const product = productOf(lookup, row.product_id)
        return [
          product?.name ?? "",
          product?.sku ?? "",
          row.lot_code,
          row.expires_on ? ewityDay(row.expires_on) : "",
          product?.unit ?? "pcs",
          qtyPlain(n(row.quantity)),
        ]
      }),
    ]
    return {
      csv,
      title: "Batch Expired Stock Report",
      meta: [locationLine(context), `Expired After ${from}`],
      sections: [
        {
          columns: cols(["Product", "Code", "Batch Number", "Expiry Date", "Unit", "Unit Quantity"], undefined, 5),
          rows: csv.slice(1),
          note: `Count: ${batches.length} ${qtyPlain(batches.reduce((sum, row) => sum + n(row.quantity), 0))}`,
        },
      ],
    }
  }
  const csv = [
    ["Product", "Sku", "Batch Number", "Expiry Date", "Unit", "Quantity Left"],
    ...batches.map((row) => {
      const product = productOf(lookup, row.product_id)
      return [
        product?.name ?? "",
        product?.sku ?? "",
        row.lot_code,
        row.expires_on ? ewityDay(row.expires_on) : "",
        product?.unit ?? "pcs",
        qtyPlain(n(row.quantity)),
      ]
    }),
  ]
  return {
    csv,
    title: "In Stock Batch Report",
    meta: [locationLine(context), `On ${ewityDay(today)}`],
    sections: [{ columns: cols(["Product", "Code", "Batch Number", "Expiry Date", "Unit", "Quantity"], undefined, 5), rows: csv.slice(1) }],
  }
}

async function transferItems(context: ReportContext) {
  const supabase = await createClient()
  const lookup = await lookups(supabase, context.businessId)
  const { from, to } = periodOf(context)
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
      const product = productOf(lookup, out.product_id)
      const qty = Math.abs(n(out.quantity))
      const cost = n(product?.cost)
      return {
        issue: out.reference || out.id.slice(0, 8),
        when: out.created_at,
        product,
        fromId: out.location_id,
        toId: match?.location_id ?? null,
        qty,
        cost,
        createdBy: out.created_by,
      }
    })
    .filter((row) => !context.range.goodsFrom || row.fromId === context.range.goodsFrom)
    .filter((row) => !context.range.goodsTo || row.toId === context.range.goodsTo)
    .filter((row) => productAllowed(context, lookup, row.product?.id))
  return { lookup, from, to, items }
}

async function transferRequestsTemplate(context: ReportContext): Promise<TemplateFile> {
  const { lookup, from, to, items } = await transferItems(context)
  const grouped = new Map<string, { from: string; to: string; when: string; cost: number; by: string }>()
  for (const item of items) {
    const current = grouped.get(item.issue) ?? {
      from: place(lookup, item.fromId),
      to: place(lookup, item.toId),
      when: item.when,
      cost: 0,
      by: userName(lookup, item.createdBy),
    }
    current.cost += item.qty * item.cost
    grouped.set(item.issue, current)
  }
  const rows = [...grouped.entries()].map(([number, row]) => [
    number,
    "Closed",
    row.by,
    row.from,
    ewityStamp(row.when, context.timezone),
    ewityStamp(row.when, context.timezone),
    moneyComma(row.cost),
    moneyComma(row.cost),
  ])
  return {
    csv: [["Number", "Status", "Requested By", "Requested From", "Requested", "Received", "Requested Cost", "Received Cost"], ...rows],
    title: "Transfer Requests",
    meta: [
      `From ${ewityDay(from)} to ${ewityDay(to)}`,
      `Requests From: ${context.places.map((place) => place.name).join(", ")}`,
      `Requests To: ${context.places.map((place) => place.name).join(", ")}`,
      "In Statuses: issued",
    ],
    landscape: true,
    sections: [
      {
        columns: cols(["Number", "Status", "Requested By", "Requested From", "Requested", "Received", "Requested Cost", "Received Cost"], undefined, 6),
        rows,
        note: `Total Count: ${rows.length} ${moneyComma([...grouped.values()].reduce((sum, row) => sum + row.cost, 0))} ${moneyComma([...grouped.values()].reduce((sum, row) => sum + row.cost, 0))}`,
      },
    ],
  }
}

async function transferIssuesTemplate(context: ReportContext, formatId: string): Promise<TemplateFile> {
  const { lookup, from, to, items } = await transferItems(context)
  const issueTotal = new Map<string, number>()
  for (const item of items) issueTotal.set(item.issue, (issueTotal.get(item.issue) ?? 0) + item.qty * item.cost)
  if (formatId === "product-summary") {
    const grouped = new Map<string, { name: string; code: string; qty: number; cost: number }>()
    for (const item of items) {
      const key = item.product?.id ?? item.product?.name ?? ""
      const current = grouped.get(key) ?? { name: item.product?.name ?? "", code: item.product?.sku ?? "", qty: 0, cost: 0 }
      current.qty += item.qty
      current.cost += item.qty * item.cost
      grouped.set(key, current)
    }
    const csv = [
      ["Product", "Code", "Unit Quantity", "Total Line Cost"],
      ...[...grouped.values()].map((row) => [row.name, row.code, qtyPlain(row.qty), money2(row.cost)]),
    ]
    return {
      csv,
      title: "Period Transfer Issues Detailed",
      meta: [`From ${ewityDay(from)} to ${ewityDay(to)}`],
      sections: [{ columns: cols(csv[0], undefined, 2), rows: csv.slice(1) }],
    }
  }
  const csv = [
    [
      "Issue",
      "Transfer Request",
      "Goods From",
      "Goods To",
      "Remarks",
      "Total Received Cost",
      "Product",
      "Code",
      "Category",
      "Unit",
      "Unit Quantity",
      "Cost Price",
      "Total Line Cost",
      "Issued At",
      "Issued By",
    ],
    ...items.map((item) => [
      item.issue,
      "",
      place(lookup, item.fromId),
      place(lookup, item.toId),
      "",
      money2(issueTotal.get(item.issue) ?? 0),
      item.product?.name ?? "",
      item.product?.sku ?? "",
      categoryName(lookup, item.product),
      item.product?.unit ?? "pcs",
      qtyPlain(item.qty),
      String(item.cost),
      money2(item.qty * item.cost),
      ewityStamp(item.when, context.timezone),
      userName(lookup, item.createdBy),
    ]),
  ]
  const sections: PdfSection[] = []
  const byIssue = new Map<string, typeof items>()
  for (const item of items) {
    const list = byIssue.get(item.issue) ?? []
    list.push(item)
    byIssue.set(item.issue, list)
  }
  for (const [issue, list] of byIssue) {
    sections.push({
      title: `${issue} - From ${place(lookup, list[0].fromId)} To ${place(lookup, list[0].toId)} - ${ewityStamp(list[0].when, context.timezone)} ${moneyComma(issueTotal.get(issue) ?? 0)}`,
      columns: cols(["Product", "Code", "Unit", "Quantity", "Cost Price", "Total Cost"], undefined, 3),
      rows: list.map((item) => [
        item.product?.name ?? "",
        item.product?.sku ?? "",
        item.product?.unit ?? "pcs",
        qtyPlain(item.qty),
        money2(item.cost),
        moneyComma(item.qty * item.cost),
      ]),
    })
  }
  sections.push({
    rows: [],
    note: `Total Issues: ${byIssue.size} ${moneyComma([...issueTotal.values()].reduce((sum, value) => sum + value, 0))}`,
  })
  return {
    csv,
    title: "Period Transfer Issues Detailed",
    meta: [
      `From ${ewityDay(from)} to ${ewityDay(to)}`,
      `Goods From: ${context.places.map((place) => place.name).join(", ")}`,
      `Goods To: ${context.places.map((place) => place.name).join(", ")}`,
    ],
    sections,
  }
}

async function receivedShipments(context: ReportContext) {
  const supabase = await createClient()
  const lookup = await lookups(supabase, context.businessId)
  const { from, to } = periodOf(context)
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
  ).filter(
    (row) =>
      ["received", "stock_added"].includes(row.stage) &&
      (!context.range.location || row.location_id === context.range.location) &&
      (!context.range.supplier || row.supplier_id === context.range.supplier),
  )
  const orders = await fetchAll<PurchaseRow>((start, end) =>
    supabase.from("purchase_orders").select("*").eq("business_id", context.businessId).range(start, end),
  )
  return { supabase, lookup, from, to, shipments, orders: new Map(orders.map((row) => [row.id, row])) }
}

async function purchaseOverviewTemplate(context: ReportContext): Promise<TemplateFile> {
  const { supabase, lookup, from, to, shipments } = await receivedShipments(context)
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
  const grouped = new Map<string, { product: ProductRow | undefined; name: string; qty: number; cost: number }>()
  for (const line of lines) {
    if (!productAllowed(context, lookup, line.product_id)) continue
    const product = productOf(lookup, line.product_id)
    const current = grouped.get(line.product_id) ?? { product, name: product?.name ?? line.name, qty: 0, cost: 0 }
    const received = n(line.quantity_received || line.quantity)
    current.qty += received
    current.cost += received * n(line.unit_landing_cost || line.unit_cost)
    grouped.set(line.product_id, current)
  }
  const items = [...grouped.entries()]
  const csv = [
    ["Id", "Product Name", "Category", "Unit", "Unit Quantity", "Unit Cost", "Total Cost"],
    ...items.map(([id, row]) => [
      `Variant/${id}`,
      row.name,
      categoryName(lookup, row.product),
      row.product?.unit ?? "pcs",
      qtyPlain(row.qty),
      money2(row.qty ? row.cost / row.qty : 0),
      money2(row.cost),
    ]),
  ]
  const pdfRows: string[][] = []
  const byCategory = new Map<string, typeof items>()
  for (const item of items) {
    const category = categoryName(lookup, item[1].product) || "(No Category)"
    const list = byCategory.get(category) ?? []
    list.push(item)
    byCategory.set(category, list)
  }
  for (const [category, list] of byCategory) {
    pdfRows.push([category, "", "", "", moneyComma(list.reduce((sum, [, row]) => sum + row.cost, 0))])
    for (const [, row] of list) {
      pdfRows.push([
        row.name,
        row.product?.unit ?? "pcs",
        money2(row.qty),
        money2(row.qty ? row.cost / row.qty : 0),
        moneyComma(row.cost),
      ])
    }
  }
  return {
    csv,
    title: "Purchases Overview",
    meta: [`From ${ewityDay(from)} to ${ewityDay(to)}`, locationLine(context)],
    sections: [{ columns: cols(["Product", "Unit", "Quantity", "Unit Cost", "Total Cost"], [2.4, 0.7, 1, 1, 1], 2), rows: pdfRows }],
  }
}

async function purchaseReceivesTemplate(context: ReportContext): Promise<TemplateFile> {
  const { lookup, from, to, shipments, orders } = await receivedShipments(context)
  const csv = [
    [
      "supplier",
      "supplier_invoice",
      "supplier_invoice_date",
      "approved_by",
      "approved_at",
      "date_due",
      "date",
      "number",
      "po_number",
      "po_status",
      "location",
      "received_by",
      "cost",
      "tax",
      "total",
    ],
    ...shipments.map((row) => {
      const po = row.purchase_order_id ? orders.get(row.purchase_order_id) : undefined
      const cost = n(row.merchandise_total)
      const total = n(row.landing_total || row.merchandise_total)
      return [
        row.supplier_id ? (lookup.suppliers.get(row.supplier_id) ?? "") : "",
        row.reference ?? "",
        "",
        "",
        "",
        "",
        ewityStamp(row.updated_at, context.timezone),
        row.name || row.reference || row.id.slice(0, 8),
        po?.number ?? "",
        po?.status ?? row.stage,
        place(lookup, row.location_id),
        "",
        money2(cost),
        money2(Math.max(0, total - cost)),
        money2(total),
      ]
    }),
  ]
  const sections: PdfSection[] = []
  const bySupplier = new Map<string, ShipmentRow[]>()
  for (const row of shipments) {
    const name = row.supplier_id ? (lookup.suppliers.get(row.supplier_id) ?? "Supplier") : "Supplier"
    const list = bySupplier.get(name) ?? []
    list.push(row)
    bySupplier.set(name, list)
  }
  for (const [supplier, list] of bySupplier) {
    const cost = list.reduce((sum, row) => sum + n(row.merchandise_total), 0)
    const total = list.reduce((sum, row) => sum + n(row.landing_total || row.merchandise_total), 0)
    sections.push({
      title: `${supplier} ${moneyComma(cost)} ${moneyComma(Math.max(0, total - cost))} ${moneyComma(total)}`,
      columns: cols(["Date", "Number", "PO", "Invoice Number", "Location", "Received By", "Cost", "Tax", "Total"], undefined, 6),
      rows: list.map((row) => {
        const po = row.purchase_order_id ? orders.get(row.purchase_order_id) : undefined
        const lineCost = n(row.merchandise_total)
        const lineTotal = n(row.landing_total || row.merchandise_total)
        return [
          ewityDay(dayInZone(row.updated_at, context.timezone)),
          row.name || row.reference || row.id.slice(0, 8),
          po?.number ?? "",
          row.reference ?? "",
          place(lookup, row.location_id),
          "",
          moneyComma(lineCost),
          moneyComma(Math.max(0, lineTotal - lineCost)),
          moneyComma(lineTotal),
        ]
      }),
    })
  }
  return {
    csv,
    title: "Purchase Receives Report",
    meta: [`From ${ewityDay(from)} to ${ewityDay(to)}`],
    landscape: true,
    sections,
  }
}

async function purchaseOrdersTemplate(context: ReportContext): Promise<TemplateFile> {
  const supabase = await createClient()
  const lookup = await lookups(supabase, context.businessId)
  const { from, to } = periodOf(context)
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
  const shipments = await fetchAll<ShipmentRow>((start, end) =>
    supabase.from("shipments").select("*").eq("business_id", context.businessId).range(start, end),
  )
  const locationOf = (order: PurchaseRow) => {
    const shipment = shipments.find((row) => row.purchase_order_id === order.id)
    return place(lookup, shipment?.location_id)
  }
  const rows = orders
    .filter((row) => !context.range.location || shipments.some((shipment) => shipment.purchase_order_id === row.id && shipment.location_id === context.range.location))
    .map((row) => [
      row.number,
      ewityStamp(row.created_at, context.timezone),
      locationOf(row),
      lookup.suppliers.get(row.supplier_id) ?? "",
      row.status,
      moneyComma(n(row.total)),
    ])
  return {
    csv: [["Number", "Created At", "Location", "Supplier", "Status", "Total"], ...rows],
    title: "Purchase Orders",
    meta: [`From ${ewityDay(from)} to ${ewityDay(to)}`, locationLine(context), "In Statuses cancelled, draft, partially-received, closed, approved"],
    sections: [
      {
        columns: cols(["Number", "Created At", "Location", "Supplier", "Status", "Total"], undefined, 5),
        rows,
        note: `Total Count: ${rows.length} ${moneyComma(orders.reduce((sum, row) => sum + n(row.total), 0))}`,
      },
    ],
  }
}

async function productPricingTemplate(context: ReportContext): Promise<TemplateFile> {
  const supabase = await createClient()
  const lookup = await lookups(supabase, context.businessId)
  const items = lookup.productList.filter((product) => productAllowed(context, lookup, product.id)).sort((a, b) => a.name.localeCompare(b.name))
  const csv = [
    ["Sku", "Name", "Brand", "Category", "Unit", "Unit Scale", "Price Level", "Cost Price", "Sales Price", "Margin"],
    ...items.map((product) => {
      const cost = n(product.cost)
      const price = n(product.price)
      const margin = cost ? (((price - cost) / cost) * 100).toFixed(1) : ""
      return [product.sku, product.name, brandName(lookup, product), categoryName(lookup, product), product.unit, product.pack_size || "1", "", money2(cost), String(price), margin]
    }),
  ]
  return {
    csv,
    title: "Product Pricing Report",
    meta: [],
    landscape: true,
    sections: [
      {
        columns: cols(["#", "SKU", "Name", "Category", "Brand", "Unit", "Unit Scale", "Price Level", "Cost Price", "Sales Price", "Margin"], undefined, 8),
        rows: items.map((product, index) => {
          const cost = n(product.cost)
          const price = n(product.price)
          return [
            String(index + 1),
            product.sku,
            product.name,
            categoryName(lookup, product),
            brandName(lookup, product),
            product.unit,
            product.pack_size || "1",
            "",
            money2(cost),
            money2(price),
            cost ? `${(((price - cost) / cost) * 100).toFixed(1)}%` : "",
          ]
        }),
      },
    ],
  }
}

async function orderProductsTemplate(context: ReportContext): Promise<TemplateFile> {
  const supabase = await createClient()
  const lookup = await lookups(supabase, context.businessId)
  const { from, to } = periodOf(context)
  const orders = (await ordersIn(supabase, context, null, from, to)).filter((row) =>
    ["online", "web", "storefront", "delivery"].includes(row.source),
  )
  const lines = await linesFor(supabase, context.businessId, orders.map((row) => row.id))
  const grouped = new Map<string, { name: string; code: string; unit: string; qty: number; sales: number; tax: number; total: number }>()
  const orderMap = new Map(orders.map((row) => [row.id, row]))
  for (const line of lines) {
    const product = productOf(lookup, line.product_id)
    const key = line.product_id ?? line.description
    const current = grouped.get(key) ?? {
      name: product?.name ?? line.description,
      code: product?.sku ?? "",
      unit: product?.unit ?? "pcs",
      qty: 0,
      sales: 0,
      tax: 0,
      total: 0,
    }
    const order = orderMap.get(line.order_id)
    const share = order && n(order.subtotal) ? n(line.line_total) / n(order.subtotal) : 0
    current.qty += n(line.quantity)
    current.sales += n(line.line_total)
    current.tax += n(order?.tax) * share
    current.total += n(line.line_total) + n(order?.tax) * share
    grouped.set(key, current)
  }
  const items = [...grouped.values()]
  const csv = [
    ["#", "Product", "Code", "Unit", "Quantity", "Sales Price", "Tax", "Total"],
    ...items.map((row, index) => [String(index + 1), row.name, row.code, row.unit, qtyPlain(row.qty), money2(row.sales), money2(row.tax), money2(row.total)]),
  ]
  return {
    csv,
    title: "Order Products Report",
    meta: [
      `From ${ewityDay(from)} to ${ewityDay(to)}`,
      "Statuses: cancelled, pending, acknowledged, review-requested, accepted, on-delivery, ready-for-pickup, completed",
    ],
    sections: [
      {
        columns: cols(csv[0], undefined, 4),
        rows: csv.slice(1),
        note: `Count: ${items.length} ${money2(items.reduce((sum, row) => sum + row.sales, 0))} ${money2(items.reduce((sum, row) => sum + row.tax, 0))} ${money2(items.reduce((sum, row) => sum + row.total, 0))}`,
      },
    ],
  }
}

async function cashierTemplate(context: ReportContext): Promise<TemplateFile> {
  const supabase = await createClient()
  const lookup = await lookups(supabase, context.businessId)
  const { from, to } = periodOf(context)
  const orders = await ordersIn(supabase, context, "completed", from, to)
  const bills = await billsForOrders(supabase, context.businessId, orders.map((row) => row.id))
  const billByOrder = new Map(bills.filter((row) => row.order_id).map((row) => [row.order_id as string, row]))
  const grouped = new Map<string, { created: number; createdTotal: number; createdFoc: number; settled: number; settledTotal: number; settledFoc: number }>()
  for (const order of orders) {
    const name = userName(lookup, order.created_by) || "User"
    const current = grouped.get(name) ?? { created: 0, createdTotal: 0, createdFoc: 0, settled: 0, settledTotal: 0, settledFoc: 0 }
    const foc = n(order.total) === 0
    current.created += 1
    if (foc) current.createdFoc += n(order.total)
    else current.createdTotal += n(order.total)
    if (billByOrder.get(order.id)?.status !== "open") {
      current.settled += 1
      if (foc) current.settledFoc += n(order.total)
      else current.settledTotal += n(order.total)
    }
    grouped.set(name, current)
  }
  const rows = [...grouped.entries()].map(([name, row]) => [
    name,
    String(row.created),
    moneyComma(row.createdTotal),
    moneyComma(row.createdFoc),
    String(row.settled),
    moneyComma(row.settledTotal),
    moneyComma(row.settledFoc),
  ])
  return {
    csv: [["Cashier", "Created Bills", "Created Bills Total", "Created FOC", "Settled Bills", "Settled Bills Total", "Settled FOC"], ...rows],
    title: "Cashier Performance Report",
    meta: [`From ${ewityDay(from)} to ${ewityDay(to)}`, locationLine(context), "For Bill Types sale, void, refund"],
    landscape: true,
    sections: [
      {
        columns: cols(["Cashier", "Created Bills", "Created Bills Total", "Created FOC", "Settled Bills", "Settled Bills Total", "Settled FOC"], undefined, 1),
        rows: [
          ...rows,
          [
            `Cashiers: ${rows.length}`,
            String([...grouped.values()].reduce((sum, row) => sum + row.created, 0)),
            moneyComma([...grouped.values()].reduce((sum, row) => sum + row.createdTotal, 0)),
            moneyComma([...grouped.values()].reduce((sum, row) => sum + row.createdFoc, 0)),
            String([...grouped.values()].reduce((sum, row) => sum + row.settled, 0)),
            moneyComma([...grouped.values()].reduce((sum, row) => sum + row.settledTotal, 0)),
            moneyComma([...grouped.values()].reduce((sum, row) => sum + row.settledFoc, 0)),
          ],
        ],
        note: "Bills counts include free of charge (FOC) bills. Bills Totals include tax and fees and leave FOC bills out; their value is in the FOC columns.",
      },
    ],
  }
}

async function serverTemplate(context: ReportContext): Promise<TemplateFile> {
  const csv = [["Employee", "Bills", "Covers", "Total"]]
  const { from, to } = periodOf(context)
  return {
    csv,
    title: "Employee Performance Report",
    meta: [`From ${ewityDay(from)} to ${ewityDay(to)}`, locationLine(context)],
    sections: [
      {
        columns: cols(csv[0], undefined, 1),
        rows: [],
        note: "Count: 0 0 0 0.00",
      },
    ],
  }
}

async function restaurantVoidsTemplate(context: ReportContext): Promise<TemplateFile> {
  const { from, to } = periodOf(context)
  return {
    csv: [["Date", "Location", "User", "Variant", "Quantity", "Remarks"]],
    title: "Void Items Report",
    meta: [locationLine(context), `From ${ewityDay(from)} to ${ewityDay(to)}`],
    sections: [
      {
        columns: cols(["Date", "Location", "User", "Variant", "Quantity", "Remarks"]),
        rows: [],
        note: "Count: 0",
      },
    ],
  }
}

async function paymentsReceivedTemplate(context: ReportContext, formatId: string): Promise<TemplateFile> {
  const supabase = await createClient()
  const lookup = await lookups(supabase, context.businessId)
  const { from, to } = periodOf(context)
  const payments = await paymentsIn(supabase, context, from, to)
  const orders = await fetchAll<Pick<OrderRow, "id" | "number" | "location_id">>((start, end) =>
    supabase.from("orders").select("id, number, location_id").eq("business_id", context.businessId).range(start, end),
  )
  const orderMap = new Map(orders.map((row) => [row.id, row]))
  const filtered = payments.filter((row) => {
    if (!context.range.location) return true
    const order = row.order_id ? orderMap.get(row.order_id) : null
    return order?.location_id === context.range.location
  })
  const csv = [
    ["Date", "Payment Number", "Bill Number", "Location", "Type", "Amount", "Reference", "Note"],
    ...filtered.map((row) => {
      const order = row.order_id ? orderMap.get(row.order_id) : null
      return [
        dayInZone(row.created_at, context.timezone),
        row.id.slice(0, 8),
        order?.number ?? "",
        place(lookup, order?.location_id),
        row.method,
        money2(n(row.amount)),
        row.external_ref ?? "",
        "",
      ]
    }),
  ]
  const grouped = new Map<string, { count: number; amount: number }>()
  for (const row of filtered) {
    const current = grouped.get(row.method) ?? { count: 0, amount: 0 }
    current.count += 1
    current.amount += n(row.amount)
    grouped.set(row.method, current)
  }
  const summary = [...grouped.entries()].map(([method, row]) => [
    method,
    String(row.count),
    moneyComma(row.amount),
    "0",
    "0.00",
    String(row.count),
    moneyComma(row.amount),
  ])
  return {
    csv: formatId === "payments-received" || formatId === "received" ? csv : csv,
    title: "Period Payments Summary",
    meta: [locationLine(context), `From ${ewityDay(from)} to ${ewityDay(to)}`],
    sections: [
      {
        columns: cols(["Payment Type", "Count", "Amount", "Reversal Count", "Reversal Amount", "Total Count", "Total Amount"], undefined, 1),
        rows: [
          ...summary,
          [
            "",
            String(filtered.length),
            moneyComma(filtered.reduce((sum, row) => sum + n(row.amount), 0)),
            "0",
            "0.00",
            String(filtered.length),
            moneyComma(filtered.reduce((sum, row) => sum + n(row.amount), 0)),
          ],
        ],
      },
    ],
  }
}

export async function buildTemplate(context: ReportContext, formatId: string): Promise<TemplateFile> {
  switch (context.report.slug) {
    case "day-summary":
      return daySummaryTemplate(context, formatId)
    case "product-sales":
      return productSalesTemplate(context)
    case "period-sales":
      return periodSalesTemplate(context, formatId)
    case "customer-sales":
      return customerSalesTemplate(context)
    case "outstanding-bills":
      return outstandingTemplate(context, formatId)
    case "foc-bills":
      return focTemplate(context, formatId)
    case "sales-void":
      return salesVoidTemplate(context)
    case "tax-fees":
      return taxFeesTemplate(context)
    case "mira-tax":
      return miraTemplate(context, formatId)
    case "inventory-overview":
      return inventoryOverviewTemplate(context)
    case "inventory-changes-summary":
      return inventoryChangesSummaryTemplate(context)
    case "inventory-changes":
      return inventoryChangesTemplate(context, formatId)
    case "detailed-inventory-changes":
      return detailedInventoryTemplate(context)
    case "inventory-aging":
      return inventoryAgingTemplate(context)
    case "location-low-stock":
      return lowStockTemplate(context, false)
    case "company-low-stock":
      return lowStockTemplate(context, true)
    case "batch-expiry":
      return batchTemplate(context, "expiry")
    case "batch-expired":
      return batchTemplate(context, "expired")
    case "in-stock-batch":
      return batchTemplate(context, "in-stock")
    case "period-transfer-requests":
      return transferRequestsTemplate(context)
    case "period-transfer-issues":
      return transferIssuesTemplate(context, formatId)
    case "purchase-overview":
      return purchaseOverviewTemplate(context)
    case "period-purchase-receive":
      return purchaseReceivesTemplate(context)
    case "purchase-order":
      return purchaseOrdersTemplate(context)
    case "product-pricing":
      return productPricingTemplate(context)
    case "order-products":
      return orderProductsTemplate(context)
    case "cashier-performance":
      return cashierTemplate(context)
    case "server-performance":
      return serverTemplate(context)
    case "restaurant-voids":
      return restaurantVoidsTemplate(context)
    case "payments-received":
      return paymentsReceivedTemplate(context, formatId)
    default:
      return {
        csv: [["Note"], ["This report is not available."]],
        title: context.report.title,
        meta: [],
        sections: [{ rows: [], note: "This report is not available." }],
      }
  }
}

export { generatedAt }
